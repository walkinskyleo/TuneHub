import type { AssetRole } from './types.js';

/** ext_types 表的一行：文件扩展名的「类型字典」 */
export interface ExtType {
  ext: string;
  role: AssetRole;
  label: string | null;
  mime: string | null;
  enabled: number;
  playable: number;
  editable: number;
  icon: string | null;
  source: string;
}

type Seed = Omit<ExtType, 'source'>;

function t(
  ext: string,
  role: AssetRole,
  label: string,
  mime: string | null,
  extra: Partial<Pick<ExtType, 'enabled' | 'playable' | 'editable' | 'icon'>> = {},
): Seed {
  return {
    ext,
    role,
    label,
    mime,
    enabled: extra.enabled ?? 1,
    playable: extra.playable ?? 0,
    editable: extra.editable ?? 0,
    icon: extra.icon ?? null,
  };
}

/**
 * 内置扩展名字典（单一种子来源）。
 * 与旧的 classify.ts 硬编码集合 + scanner.ts 的 SKIP_EXT 等价，保证接入后扫描结果不变。
 */
export const DEFAULT_EXT_TYPES: Seed[] = [
  // —— 音频 ——
  t('.wav', 'audio', '波形音频', 'audio/wav', { playable: 1, icon: 'file-audio' }),
  t('.mp3', 'audio', 'MP3 音频', 'audio/mpeg', { playable: 1, icon: 'file-audio' }),
  t('.m4a', 'audio', 'M4A 音频', 'audio/mp4', { playable: 1, icon: 'file-audio' }),
  t('.flac', 'audio', 'FLAC 无损', 'audio/flac', { playable: 1, icon: 'file-audio' }),
  t('.aac', 'audio', 'AAC 音频', 'audio/aac', { playable: 1, icon: 'file-audio' }),
  t('.ogg', 'audio', 'OGG 音频', 'audio/ogg', { playable: 1, icon: 'file-audio' }),
  t('.wma', 'audio', 'WMA 音频', 'audio/x-ms-wma', { playable: 1, icon: 'file-audio' }),
  // —— 歌词 / 文本 ——
  t('.lrc', 'lyric', 'LRC 歌词', 'text/plain', { editable: 1, icon: 'file-text' }),
  t('.txt', 'note', '文本笔记', 'text/plain', { editable: 1, icon: 'file-text' }),
  t('.md', 'note', 'Markdown', 'text/markdown', { editable: 1, icon: 'file-text' }),
  t('.markdown', 'note', 'Markdown', 'text/markdown', { editable: 1, icon: 'file-text' }),
  // —— 图片 ——
  t('.jpg', 'image', 'JPEG 图片', 'image/jpeg', { icon: 'image' }),
  t('.jpeg', 'image', 'JPEG 图片', 'image/jpeg', { icon: 'image' }),
  t('.png', 'image', 'PNG 图片', 'image/png', { icon: 'image' }),
  t('.webp', 'image', 'WebP 图片', 'image/webp', { icon: 'image' }),
  t('.gif', 'image', 'GIF 图片', 'image/gif', { icon: 'image' }),
  t('.bmp', 'image', 'BMP 图片', 'image/bmp', { icon: 'image' }),
  // —— 文档 ——
  t('.docx', 'document', 'Word 文档', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', {
    icon: 'file-text',
  }),
  t('.doc', 'document', 'Word 文档（旧）', 'application/msword', { icon: 'file-text' }),
  t('.pdf', 'document', 'PDF 文档', 'application/pdf', { icon: 'file-pdf' }),
  // —— 工程 ——
  t('.svip3', 'project', 'SVIP3 工程', null),
  t('.svip', 'project', 'SVIP 工程', null),
  t('.mid', 'project', 'MIDI 工程', 'audio/midi'),
  t('.midi', 'project', 'MIDI 工程', 'audio/midi'),
  t('.cnp', 'project', 'CNP 工程', null),
  t('.cpr', 'project', 'Cubase 工程', null),
  t('.als', 'project', 'Ableton 工程', null),
  t('.flp', 'project', 'FL Studio 工程', null),
  t('.song', 'project', 'Studio One 工程', null),
  // —— 视频 ——
  t('.mp4', 'video', 'MP4 视频', 'video/mp4', { playable: 1, icon: 'file-video' }),
  t('.mov', 'video', 'MOV 视频', 'video/quicktime', { icon: 'file-video' }),
  t('.mkv', 'video', 'MKV 视频', 'video/x-matroska', { icon: 'file-video' }),
  t('.avi', 'video', 'AVI 视频', 'video/x-msvideo', { icon: 'file-video' }),
  t('.webm', 'video', 'WebM 视频', 'video/webm', { playable: 1, icon: 'file-video' }),
  // —— 压缩包 ——
  t('.zip', 'archive', 'ZIP 压缩包', 'application/zip', { icon: 'file-zip' }),
  t('.rar', 'archive', 'RAR 压缩包', 'application/vnd.rar', { icon: 'file-zip' }),
  t('.7z', 'archive', '7Z 压缩包', 'application/x-7z-compressed', { icon: 'file-zip' }),
  // —— 默认忽略（缓存 / DAW 预设，不进库） ——
  t('.peak', 'other', '波形缓存', null, { enabled: 0 }),
  t('.pkf', 'other', '峰值缓存', null, { enabled: 0 }),
  t('.reapeaks', 'other', '峰值缓存（REAPER）', null, { enabled: 0 }),
  t('.asd', 'other', 'Ableton 分析文件', null, { enabled: 0 }),
  t('.pk', 'other', '缓存文件', null, { enabled: 0 }),
  t('.studioonemacro', 'other', 'Studio One 宏', null, { enabled: 0 }),
  t('.studioonepackage', 'other', 'Studio One 包', null, { enabled: 0 }),
  t('.preset', 'other', '预设文件', null, { enabled: 0 }),
];

/** 内置字典的快速索引（重置 / 判断是否 builtin 用） */
export const DEFAULT_EXT_MAP: Map<string, Seed> = new Map(DEFAULT_EXT_TYPES.map((d) => [d.ext, d]));

/** 归一化扩展名：小写、去空白、补前导点，允许传 "* .WAV" / "wav" / ".wav" */
export function normalizeExt(input: string): string {
  let e = String(input ?? '').trim().toLowerCase();
  if (!e) return '';
  if (e.startsWith('*')) e = e.slice(1);
  e = e.replace(/\s+/g, '');
  if (!e) return '';
  if (!e.startsWith('.')) e = '.' + e;
  return e;
}
