
import type { ExtType } from './filetypes.js';
import type { AssetRole } from './types.js';
const AUDIO_EXT = new Set(['.wav', '.mp3', '.m4a', '.flac', '.aac', '.ogg', '.wma']);
const TEXT_EXT = new Set(['.txt', '.lrc', '.md', '.markdown']);
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);
const DOC_EXT = new Set(['.docx', '.doc', '.pdf']);
const PROJECT_EXT = new Set(['.svip3', '.svip', '.mid', '.midi', '.cnp', '.cpr', '.als', '.flp', '.song']);
const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.avi', '.webm']);
const ARCHIVE_EXT = new Set(['.zip', '.rar', '.7z']);

const STEM_WORDS = [
  '人声', '干声', '伴奏', '鼓组', '鼓', '吉他', '贝斯', '弦乐', '键盘', '钢琴', '合成器',
  'vocals', 'vocal', 'bgm', 'backing', 'drums', 'guitar', 'bass', 'strings', 'keys', 'piano',
  'fx', 'percussion', 'brass', 'woodwinds', 'synth', '其他',
];
const MASTER_WORDS = ['96khz', '48khz', '24bit', '32bit', 'mastered', 'master', '母带', 'ai母带', 'hi-res', 'hires'];
const COVER_WORDS = ['封面', '专辑封面', 'cover', 'artwork'];
const AUTH_WORDS = ['授权', '证明', '创作证明', '合同', 'license', 'copyright'];

export function getExt(path: string): string {
  const i = path.lastIndexOf('.');
  if (i < 0) return '';
  return path.slice(i).toLowerCase();
}

/**
 * 扩展名 → 资产角色。
 * 传入 types（ext_types 表的映射）时以表里的 role 为准；只有「图片 / 文本」再按文件名细化
 * （封面 vs 授权、歌词 vs 笔记），保持与旧行为完全一致。未传 types 时退回硬编码集合。
 */
export function classifyRole(ext: string, name: string, types?: Map<string, ExtType>): AssetRole {
  const n = name.toLowerCase();
  const fromTable = types?.get(ext)?.role;

  if (fromTable) {
    if (fromTable === 'lyric') return 'lyric';
    if (fromTable === 'note') return /歌词/.test(name) ? 'lyric' : 'note';
    if (fromTable === 'image') {
      if (COVER_WORDS.some((w) => n.includes(w))) return 'cover';
      if (AUTH_WORDS.some((w) => n.includes(w))) return 'auth';
      return 'image';
    }
    return fromTable;
  }

  // —— 回退：旧硬编码规则（未接入 ext_types 时） ——
  if (ext === '.lrc') return 'lyric';
  if (TEXT_EXT.has(ext)) {
    return /歌词/.test(name) ? 'lyric' : 'note';
  }
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (IMAGE_EXT.has(ext)) {
    if (COVER_WORDS.some((w) => n.includes(w))) return 'cover';
    if (AUTH_WORDS.some((w) => n.includes(w))) return 'auth';
    return 'image';
  }
  if (DOC_EXT.has(ext)) return 'document';
  if (PROJECT_EXT.has(ext)) return 'project';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (ARCHIVE_EXT.has(ext)) return 'archive';
  return 'other';
}

export function isStem(name: string): boolean {
  return STEM_WORDS.some((w) => name.includes(w));
}
export function isMaster(name: string): boolean {
  const n = name.toLowerCase();
  return MASTER_WORDS.some((w) => n.includes(w));
}
export function isAuthAsset(name: string): boolean {
  return AUTH_WORDS.some((w) => name.includes(w));
}
export function isCoverAsset(name: string): boolean {
  const n = name.toLowerCase();
  return COVER_WORDS.some((w) => n.includes(w));
}
