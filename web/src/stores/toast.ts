import { ref } from 'vue';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
  /** 展示时长（ms），0 表示常驻；计时由 reka 的 ToastRoot 负责 */
  duration: number;
  /** reka 的受控开关：置 false 后播放退场动画，再移出队列 */
  open: boolean;
}

const MAX_TOASTS = 5;
/** 退场动画时长，结束后再从队列移除 */
const EXIT_DURATION = 180;

/** 全局提示队列：右下角浮动，自动消失；由 components/ui/UiToast/UiToaster.vue 渲染 */
export const toasts = ref<ToastItem[]>([]);

let seq = 0;

export function pushToast(text: string, kind: ToastKind = 'info', duration = kind === 'error' ? 6000 : 3200) {
  const id = ++seq;
  toasts.value = [...toasts.value, { id, text, kind, duration, open: true }];
  if (toasts.value.length > MAX_TOASTS) {
    toasts.value = toasts.value.slice(-MAX_TOASTS);
  }
  return id;
}

export function dismissToast(id: number) {
  const toast = toasts.value.find((x) => x.id === id);
  if (!toast || !toast.open) return;
  toast.open = false;
  setTimeout(() => {
    toasts.value = toasts.value.filter((x) => x.id !== id);
  }, EXIT_DURATION);
}
