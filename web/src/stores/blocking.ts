import { computed, ref } from 'vue';
import { defineStore } from 'pinia';

/**
 * 全屏等待（`components/ui/UiBlocking.vue` 的数据源）。
 *
 * 为什么需要：服务端是**单进程单线程**，全量扫描、启动检测这类操作在 `better-sqlite3`
 * 的同步调用里跑，期间事件循环被占住——不只是「这个请求慢」，而是**所有请求一起排队**。
 * 界面如果不给明确反馈，用户会以为卡死并乱点，反而叠加更多请求。
 *
 * 用法（任何地方都能调，计数式，可嵌套）：
 * ```ts
 * const blocking = useBlockingStore();
 * await blocking.run({ label: '正在扫描…', detail: '会刷新作品列表' }, () => api.scan('full'));
 * ```
 */

export interface BlockingTask {
  /** 主标题，一句话说清在干什么 */
  label: string;
  /** 副标题，可选：补充「为什么慢 / 完成后会怎样」 */
  detail?: string;
  /** 最短展示时长（毫秒），避免快操作闪一下。默认 240 */
  minMs?: number;
}

export const useBlockingStore = defineStore('blocking', () => {
  /** 嵌套计数：并发的多个耗时操作共用一个遮罩，全部结束才收起 */
  const depth = ref(0);
  const label = ref('');
  const detail = ref('');
  const startedAt = ref(0);
  /** 有明确总数的阶段（如「读取元数据 320/565」）：给遮罩画进度条，null 表示进度未知 */
  const progress = ref<{ done: number; total: number } | null>(null);

  const active = computed(() => depth.value > 0);

  function begin(task: BlockingTask) {
    if (depth.value === 0) {
      label.value = task.label;
      detail.value = task.detail ?? '';
      startedAt.value = Date.now();
      progress.value = null;
    }
    depth.value += 1;
  }

  function end() {
    depth.value = Math.max(0, depth.value - 1);
    if (depth.value === 0) {
      label.value = '';
      detail.value = '';
      startedAt.value = 0;
      progress.value = null;
    }
  }

  /** 扫描时外部轮询到新阶段：改副标题（不重新计时、不重复计数） */
  function setDetail(text: string) {
    if (depth.value > 0) detail.value = text;
  }

  /** 扫描时外部轮询到阶段进度：画进度条 */
  function setProgress(done: number, total: number) {
    if (depth.value > 0) progress.value = total > 0 ? { done, total } : null;
  }

  /** 包住一段耗时操作：开始显示遮罩，结束（或抛错）后收起 */
  async function run<T>(task: BlockingTask, fn: () => Promise<T>): Promise<T> {
    begin(task);
    const t0 = Date.now();
    try {
      return await fn();
    } finally {
      const rest = (task.minMs ?? 240) - (Date.now() - t0);
      if (rest > 0) await new Promise((r) => setTimeout(r, rest));
      end();
    }
  }

  return { depth, label, detail, startedAt, progress, active, begin, end, setDetail, setProgress, run };
});
