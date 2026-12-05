import { shallowRef } from 'vue';
import type { ImagePreviewItem } from '../components/ui/image-preview';

/** 预览底部条上的页面自有动作（例如作品详情里的「设为封面」） */
export interface OverlayAction {
  label: string;
  disabled?: boolean;
  run: () => void;
}

/** 预览项：基础图元 + 可选动作 */
export interface OverlayImage extends ImagePreviewItem {
  actions?: OverlayAction[];
}

export interface VideoView {
  src: string;
  title: string;
  subtitle?: string;
  /** 有 assetId 才能「用系统默认程序打开」 */
  assetId?: number;
}

/**
 * 应用级媒体浮层（挂在 App 上，和播放条同级）：
 * 任何页面都能要求「放这个视频 / 看这组图」，不用自己挂弹窗。
 * 用 shallowRef：里面是 DOM 地址和回调，不做深层响应式。
 */
export const videoView = shallowRef<VideoView | null>(null);
export const imageView = shallowRef<{ items: OverlayImage[]; index: number } | null>(null);

export function closeVideo() {
  videoView.value = null;
}

export function closeImages() {
  imageView.value = null;
}
