import type { AssetRow } from '../../api';

/**
 * 作品详情里「资产怎么显示」的纯函数。
 *
 * 只做展示判断，不碰状态、请求与播放；详情页与资产列表共用同一份，
 * 避免两处各写一套导致图标、副标题与可打开规则走样。
 */

/** 扩展名的展示形式：.mp3 → MP3 */
export function extLabel(a: AssetRow): string {
  return a.ext.replace('.', '').toUpperCase();
}

// 这些角色有「用默认程序打开」的价值：音频能进 DAW、视频进系统播放器、工程进原宿主
const EXTERNAL_ROLES = new Set(['audio', 'video', 'document', 'project', 'archive', 'other']);
export function canOpenExternally(a: AssetRow): boolean {
  return EXTERNAL_ROLES.has(a.role);
}

/** 文件名本身就是「用默认程序打开」的入口；音频/视频有播放键，不抢这个点击 */
export function nameOpensExternally(a: AssetRow): boolean {
  return a.role !== 'audio' && canOpenExternally(a);
}

/** 歌词 / 笔记在详情页里可预览正文 */
export function isTextAsset(a: AssetRow): boolean {
  return a.role === 'lyric' || a.role === 'note';
}

/** 封面、图片、授权图都走缩略图 / 大图预览 */
export function isImageRole(role: string): boolean {
  return role === 'cover' || role === 'image' || role === 'auth';
}

/** 音频的技术参数：一行的副标题，能快速看出格式和规格。 */
export function audioTech(a: AssetRow): string {
  const bits = [a.codec ? a.codec.toUpperCase() : extLabel(a)];
  if (a.sample_rate) bits.push(`${(a.sample_rate / 1000).toFixed(a.sample_rate % 1000 === 0 ? 0 : 1)} kHz`);
  if (a.bit_depth) bits.push(`${a.bit_depth} bit`);
  if (a.bitrate) bits.push(`${Math.round(a.bitrate / 1000)} kbps`);
  if (a.channels === 1) bits.push('单声道');
  else if (a.channels === 2) bits.push('立体声');
  else if (a.channels) bits.push(`${a.channels} 声道`);
  return bits.join(' · ');
}

/** 歌词 / 笔记的正文预览：只取第一行有内容的，别把整篇搬出来。 */
export function textSnippet(a: AssetRow): string {
  const raw = a.text_content?.trim();
  if (!raw) return '';
  const line = raw.split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? '';
  return line.length > 120 ? `${line.slice(0, 120)}…` : line;
}

/** 资产行的副标题：音频给技术参数，文本给正文首行，其余留空。 */
export function rowSub(a: AssetRow): string {
  if (a.role === 'audio') return audioTech(a);
  if (isTextAsset(a)) return textSnippet(a);
  return '';
}
