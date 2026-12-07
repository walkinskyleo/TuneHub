import { shallowRef } from 'vue';
import type { OverlayImage, TextView, VideoView } from '../types/media';

/**
 * 应用级媒体浮层（挂在 App 上，和播放条同级）：
 * 任何页面都能要求「放这个视频 / 看这组图 / 读这段文本」，不用自己挂弹窗。
 * 用 shallowRef：里面是 DOM 地址和回调，不做深层响应式。
 */
export const videoView = shallowRef<VideoView | null>(null);
export const imageView = shallowRef<{ items: OverlayImage[]; index: number } | null>(null);
export const textView = shallowRef<TextView | null>(null);

export function closeVideo() {
  videoView.value = null;
}

export function closeImages() {
  imageView.value = null;
}

export function closeText() {
  textView.value = null;
}
