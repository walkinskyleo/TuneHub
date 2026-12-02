import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp3OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
} from 'mediabunny';

/**
 * 把裁剪后的 WAV 转成 MP3。
 * mediabunny 的 MP3 编码器是 WASM 扩展，按需加载，避免拖慢首屏。
 */
export async function encodeMp3(wav: Blob, bitrateKbps = 192): Promise<Blob> {
  if (!(await canEncodeAudio('mp3'))) {
    const { registerMp3Encoder } = await import('@mediabunny/mp3-encoder');
    registerMp3Encoder();
  }
  if (!(await canEncodeAudio('mp3'))) {
    throw new Error('当前环境不支持 MP3 编码');
  }

  const input = new Input({ source: new BlobSource(wav), formats: ALL_FORMATS });
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  try {
    const conversion = await Conversion.init({
      input,
      output,
      video: { discard: true },
      audio: {
        codec: 'mp3',
        quality: new Quality({ bitrate: bitrateKbps * 1000 }),
        forceTranscode: true,
      },
    });
    if (!conversion.isValid) {
      throw new Error('这段音频无法编码为 MP3');
    }
    await conversion.execute();
    const data = output.target.buffer;
    if (!data) throw new Error('MP3 编码没有产生数据');
    return new Blob([data], { type: 'audio/mpeg' });
  } finally {
    input.dispose();
  }
}
