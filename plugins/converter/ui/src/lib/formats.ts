export type FormatId = 'mp3' | 'm4a' | 'ogg' | 'flac' | 'wav';
export type WavDepth = 16 | 24;

export interface FormatDef {
  id: FormatId;
  label: string;
  sublabel: string;
  ext: string;
  mime: string;
  /** 目标编码器；WAV 的 PCM 位深由 codecFor 覆盖。 */
  codec: 'mp3' | 'aac' | 'opus' | 'flac' | 'pcm-s16' | 'pcm-s24';
  lossy: boolean;
  /** 可选码率（kbps），无损格式为空。 */
  bitrates: number[];
  /** 可选采样率，0 表示保持原样。 */
  sampleRates: number[];
  note: string;
}

export interface ConvertSettings {
  format: FormatId;
  bitrateKbps: number;
  sampleRate: number;
  channels: 0 | 1 | 2;
  wavDepth: WavDepth;
}

export const FORMATS: FormatDef[] = [
  {
    id: 'mp3',
    label: 'MP3',
    sublabel: '兼容性最好',
    ext: 'mp3',
    mime: 'audio/mpeg',
    codec: 'mp3',
    lossy: true,
    bitrates: [128, 192, 256, 320],
    sampleRates: [0, 44100, 48000],
    note: 'LAME 编码，适合分享和车载播放。',
  },
  {
    id: 'm4a',
    label: 'M4A',
    sublabel: 'AAC 高压缩',
    ext: 'm4a',
    mime: 'audio/mp4',
    codec: 'aac',
    lossy: true,
    bitrates: [96, 128, 192, 256, 320],
    sampleRates: [0, 44100, 48000],
    note: 'AAC 编码，同码率下通常优于 MP3。',
  },
  {
    id: 'ogg',
    label: 'OGG',
    sublabel: 'Opus 开源',
    ext: 'ogg',
    mime: 'audio/ogg',
    codec: 'opus',
    lossy: true,
    bitrates: [64, 96, 128, 160, 192, 256],
    sampleRates: [48000],
    note: 'Opus 编码，低码率下表现很好。',
  },
  {
    id: 'flac',
    label: 'FLAC',
    sublabel: '无损压缩',
    ext: 'flac',
    mime: 'audio/flac',
    codec: 'flac',
    lossy: false,
    bitrates: [],
    sampleRates: [0, 44100, 48000, 96000],
    note: '无损压缩，适合归档，文件通常比 WAV 小。',
  },
  {
    id: 'wav',
    label: 'WAV',
    sublabel: '无损 PCM',
    ext: 'wav',
    mime: 'audio/wav',
    codec: 'pcm-s16',
    lossy: false,
    bitrates: [],
    sampleRates: [0, 44100, 48000, 96000],
    note: '标准 PCM，兼容一切后期软件，体积最大。',
  },
];

export const DEFAULT_SETTINGS: ConvertSettings = {
  format: 'mp3',
  bitrateKbps: 192,
  sampleRate: 0,
  channels: 0,
  wavDepth: 16,
};

export function formatById(id: FormatId): FormatDef {
  return FORMATS.find((item) => item.id === id) ?? FORMATS[0]!;
}

export function codecFor(format: FormatDef, wavDepth: WavDepth): FormatDef['codec'] {
  if (format.id !== 'wav') return format.codec;
  return wavDepth === 24 ? 'pcm-s24' : 'pcm-s16';
}

const CODEC_LABELS: Record<string, string> = {
  aac: 'AAC',
  opus: 'Opus',
  mp3: 'MP3',
  vorbis: 'Vorbis',
  flac: 'FLAC',
  'pcm-s16': 'PCM 16-bit',
  'pcm-s24': 'PCM 24-bit',
  'pcm-f32': 'PCM 32-bit float',
  alac: 'ALAC',
};

export function codecLabel(codec: string | null | undefined): string {
  if (!codec) return '未知编码';
  return CODEC_LABELS[codec] ?? codec.toUpperCase();
}

export function formatHasBitrate(format: FormatDef): boolean {
  return format.lossy && format.bitrates.length > 0;
}

export function clampSettings(settings: ConvertSettings): ConvertSettings {
  const format = formatById(settings.format);
  const bitrateKbps =
    formatHasBitrate(format) && format.bitrates.includes(settings.bitrateKbps)
      ? settings.bitrateKbps
      : (format.bitrates[0] ?? 192);
  const sampleRate = format.sampleRates.includes(settings.sampleRate)
    ? settings.sampleRate
    : (format.sampleRates[0] ?? 0);
  return {
    format: format.id,
    bitrateKbps,
    sampleRate,
    channels: settings.channels === 1 || settings.channels === 2 ? settings.channels : 0,
    wavDepth: settings.wavDepth === 24 ? 24 : 16,
  };
}
