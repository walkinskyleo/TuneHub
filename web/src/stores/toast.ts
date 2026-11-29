import { ref } from 'vue';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}

/** 全局提示队列：右上角浮动，自动消失；由 components/ToastHost.vue 渲染 */
export const toasts = ref<ToastItem[]>([]);

let seq = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function pushToast(text: string, kind: ToastKind = 'info', duration = kind === 'error' ? 6000 : 3200) {
  const id = ++seq;
  toasts.value = [...toasts.value, { id, text, kind }];
  timers.set(
    id,
    setTimeout(() => dismissToast(id), duration)
  );
  return id;
}

export function dismissToast(id: number) {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
  toasts.value = toasts.value.filter((x) => x.id !== id);
}
