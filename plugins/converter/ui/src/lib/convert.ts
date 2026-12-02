import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  FlacOutputFormat,
  Input,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OggOutputFormat,
  Output,
  Quality,
  WavOutputFormat,
  canEncodeAudio,
  type AudioCodec,
  type InputAudioTrack,
  type OutputFormat,
} from 'mediabunny';
import { codecFor, formatById, type ConvertSettings, type FormatId } from './formats';

export interface AudioInfo {
  duration: number;
  sampleRate: number;
  channels: number;
  codec: string | null;
  bitrate: number | null;
  size: number;
}

export interface ConvertResult {
  blob: Blob;
  info: AudioInfo;
}

export type ConvertProgress = (ratio: number, processedTime: number) => void;

type MemoryOutput = Output<OutputFormat, BufferTarget>;

const READ_ERROR = '无法读取这个文件，可能不是受支持的音频格式。';

function makeInput(blob: Blob): Input {
  return new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
}

async function readTrack(track: InputAudioTrack) {
  const [sampleRate, channels, codec, bitrate, decodable] = await Promise.all([
    track.getSampleRate(),
    track.getNumberOfChannels(),
    track.getCodec(),
    track.getBitrate(),
    track.canDecode(),
  ]);
  return { sampleRate, channels, codec, bitrate, decodable };
}

export async function probeAudio(blob: Blob): Promise<AudioInfo> {
  const input = makeInput(blob);
  try {
    if (!(await input.canRead())) throw new Error(READ_ERROR);
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('文件里没有音频轨道。');
    const duration = await input.computeDuration([track]);
    const info = await readTrack(track);
    if (!info.decodable) throw new Error('浏览器无法解码这个音频编码，请换一个文件。');
    return {
      duration,
      sampleRate: info.sampleRate,
      channels: info.channels,
      codec: info.codec,
      bitrate: info.bitrate,
      size: blob.size,
    };
  } catch (error) {
    if (error instanceof Error && (error.message === READ_ERROR || error.message.includes('音频') || error.message.includes('解码'))) {
      throw error;
    }
    throw new Error(READ_ERROR, { cause: error });
  } finally {
    input.dispose();
  }
}

const registered = new Set<FormatId>();

async function registerEncoderFor(formatId: Exclude<FormatId, 'wav'>): Promise<void> {
  switch (formatId) {
    case 'mp3':
      if (!(await canEncodeAudio('mp3'))) {
        const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder');
        registerMp3Encoder();
      }
      break;
    case 'm4a':
      if (!(await canEncodeAudio('aac'))) {
        const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
        registerAacEncoder();
      }
      break;
    case 'flac':
      if (!(await canEncodeAudio('flac'))) {
        const { registerFlacEncoder } = await import('@mediabunny/flac-encoder');
        registerFlacEncoder();
      }
      break;
    case 'ogg':
      // Opus 由浏览器原生编码，无需扩展。
      break;
  }
}

/** 按需加载目标格式的编码器；返回当前环境能否编码。 */
export async function ensureEncoder(formatId: FormatId): Promise<boolean> {
  if (formatId === 'wav' || registered.has(formatId)) return true;
  try {
    await registerEncoderFor(formatId);
  } catch (error) {
    throw new Error('编码器加载失败，请检查网络后刷新页面重试。', { cause: error });
  }
  const format = formatById(formatId);
  const ok = await canEncodeAudio(format.codec as AudioCodec);
  if (ok) registered.add(formatId);
  return ok;
}

function createOutput(formatId: FormatId): MemoryOutput {
  const target = new BufferTarget();
  switch (formatId) {
    case 'mp3':
      return new Output({ format: new Mp3OutputFormat(), target }) as unknown as MemoryOutput;
    case 'm4a':
      return new Output({ format: new Mp4OutputFormat(), target }) as unknown as MemoryOutput;
    case 'ogg':
      return new Output({ format: new OggOutputFormat(), target }) as unknown as MemoryOutput;
    case 'flac':
      return new Output({ format: new FlacOutputFormat(), target }) as unknown as MemoryOutput;
    case 'wav':
      return new Output({ format: new WavOutputFormat(), target }) as unknown as MemoryOutput;
  }
}

const DISCARD_REASONS: Record<string, string> = {
  no_encodable_target_codec: '当前浏览器不支持目标编码',
  undecodable_source_codec: '浏览器无法解码源音频',
  unknown_source_codec: '无法识别源音频编码',
  max_track_count_reached: '轨道数量超出容器限制',
  max_track_count_of_type_reached: '容器不支持该类型的轨道',
  cannot_copy: '无法直接复制音频数据',
  unknown_maximum_packet_count: '无法确定输出分包数量',
};

function describeInvalid(conversion: Conversion): string {
  const reasons = conversion.discardedTracks
    .filter((item) => item.reason !== 'discarded_by_user')
    .map((item) => DISCARD_REASONS[item.reason] ?? item.reason);
  const unique = [...new Set(reasons)];
  return unique.length > 0 ? `无法转换：${unique.join('、')}。` : '当前参数无法生成目标格式。';
}

export async function convertAudio(
  blob: Blob,
  settings: ConvertSettings,
  options: { onProgress?: ConvertProgress; signal?: AbortSignal } = {},
): Promise<ConvertResult> {
  if (options.signal?.aborted) throw new Error('已取消转换。');
  const format = formatById(settings.format);
  const supported = await ensureEncoder(format.id);
  if (!supported) throw new Error(`当前浏览器不支持 ${format.label} 编码，请换一种格式。`);

  const codec = codecFor(format, settings.wavDepth) as AudioCodec;
  const input = makeInput(blob);
  const output = createOutput(format.id);
  const target = output.target;

  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('文件里没有音频轨道。');
    const info = await readTrack(track);
    if (!info.decodable) throw new Error('浏览器无法解码这个音频编码，请换一个文件。');

    const conversion = await Conversion.init({
      input,
      output,
      video: { discard: true },
      audio: {
        codec,
        forceTranscode: true,
        ...(format.lossy ? { quality: new Quality({ bitrate: settings.bitrateKbps * 1000 }) } : {}),
        ...(settings.sampleRate ? { sampleRate: settings.sampleRate } : {}),
        ...(settings.channels ? { numberOfChannels: settings.channels } : {}),
      },
    });
    if (!conversion.isValid) throw new Error(describeInvalid(conversion));

    const onAbort = () => {
      void conversion.cancel();
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });
    conversion.onProgress = (ratio, processedTime) => {
      options.onProgress?.(Math.max(0, Math.min(1, ratio)), processedTime);
    };

    try {
      await conversion.execute();
    } catch (error) {
      if (error instanceof ConversionCanceledError || options.signal?.aborted) {
        throw new Error('已取消转换。', { cause: error });
      }
      throw error;
    } finally {
      options.signal?.removeEventListener('abort', onAbort);
    }

    const buffer = target.buffer;
    if (!buffer) throw new Error('转换没有产生输出数据。');
    const outBlob = new Blob([buffer], { type: format.mime });
    let outInfo: AudioInfo = {
      duration: await input.computeDuration([track]),
      sampleRate: settings.sampleRate || info.sampleRate,
      channels: settings.channels || info.channels,
      codec: codecFor(format, settings.wavDepth),
      bitrate: settings.bitrateKbps ? settings.bitrateKbps * 1000 : null,
      size: outBlob.size,
    };
    try {
      outInfo = await probeAudio(outBlob);
    } catch {
      // 输出探测失败不影响下载；保留源信息作为兜底。
    }

    return { blob: outBlob, info: outInfo };
  } finally {
    input.dispose();
  }
}
