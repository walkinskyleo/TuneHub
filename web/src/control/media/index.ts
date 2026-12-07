import type { PlayContext, PlaySource } from '../../stores/player';
import { usePlayerStore } from '../../stores/player';
import { pushToast } from '../../stores/toast';
import { api } from '../../api';
import { appBus } from '../../core/events';
import { imageView, videoView } from '../../stores/mediaOverlay';
import type { OverlayImage } from '../../types/media';
import { fileName } from '../../utils';

/** Pinia 只能在应用装好之后取，所以每次都现取一次，不在模块顶层持有 */
function player() {
  return usePlayerStore();
}

/** 播放上下文：作品名 / 艺人 / 封面；没有作品信息时退回资产自身的字段 */
export function buildContext(src: PlaySource): PlayContext {
  const s = src as PlaySource & {
    work_title?: string | null;
    base_title?: string | null;
    artist?: string | null;
    cover_asset_id?: number | null;
  };
  return {
    title: s.work_title || s.base_title || fileName(s),
    artist: s.artist ?? null,
    coverAssetId: s.cover_asset_id ?? null,
  };
}

/** 这条资产是不是正在播的那条 */
export function isPlaying(id: number): boolean {
  const p = player();
  return p.current?.id === id && p.playing;
}

/** 播放一条；作品页可以传自己的上下文覆盖默认拼装 */
export function playAsset(src: PlaySource, ctx?: PlayContext): void {
  player().playTrack(src, ctx ?? buildContext(src));
}

/** 行内播放键：当前这条在播就暂停，否则播它 */
export function toggleAsset(src: PlaySource, ctx?: PlayContext): void {
  if (isPlaying(src.id)) player().requestPause();
  else playAsset(src, ctx);
}

/** 整个列表接着播（播放全部） */
export function playList(list: PlaySource[], ctx?: PlayContext): void {
  if (!list.length) return;
  player().playTracks(list, ctx ?? buildContext(list[0]));
}

/** 只加入播放列表，不打断当前播放 */
export function addToQueue(src: PlaySource, ctx?: PlayContext): void {
  const name = fileName(src) || String(src.base_title ?? '') || '这条音频';
  const added = player().addTrack(src, ctx ?? buildContext(src));
  pushToast(added ? `已加入播放列表：${name}` : `「${name}」已在播放列表中`, added ? 'success' : 'info');
}

/* ---------- 应用级媒体浮层：视频 / 图片 ---------- */

export interface VideoSource {
  id: number;
  path?: string | null;
  rel_path?: string | null;
  base_title?: string | null;
}

/**
 * 在应用内播视频（App 上的浮层）。
 * 先广播 video:open，让底部播放条暂停音频，避免两路声音叠在一起。
 */
export function openVideo(asset: VideoSource, subtitle = ''): void {
  appBus.emit('video:open', {});
  videoView.value = {
    src: api.mediaUrl(asset.id),
    title: fileName(asset),
    subtitle,
    assetId: asset.id,
  };
}

/** 在应用内看一组图片；items 里可以带页面自己的动作按钮 */
export function openImages(items: OverlayImage[], index = 0): void {
  if (!items.length) return;
  imageView.value = { items, index: index < 0 ? 0 : index };
}

export { closeImages, closeText, closeVideo } from '../../stores/mediaOverlay';
