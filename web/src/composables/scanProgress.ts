import { api } from '../api';
import { useBlockingStore } from '../stores/blocking';

/**
 * 扫描期间轮询 `/api/scan/progress`，把阶段与进度写进全屏遮罩。
 *
 * 为什么是轮询：扫描入口只有两处（文件夹页、设置页），250ms 一次足够；
 * 服务端单线程，写库阶段本来就是同步的，即使推得再快也会被挡。轮询是最简单也不会更糟的选择。
 *
 * 用法：
 * ```ts
 * const stop = trackScanProgress();
 * try {
 *   await blocking.run({ label: '正在重建索引…' }, () => api.scan('full'));
 * } finally {
 *   stop();
 * }
 * ```
 * 返回的 stop 必须调用，否则定时器会一直打到服务端。
 */
export function trackScanProgress(intervalMs = 250): () => void {
  const blocking = useBlockingStore();
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const phaseText = (phase: string, done: number, total: number): string => {
    switch (phase) {
      case 'walk':
        return `正在遍历目录…（已 ${done} 个）`;
      case 'meta':
        return total > 0 ? `正在读取音频元数据 ${done}/${total}` : '正在读取音频元数据';
      case 'text':
        return '正在整理文本…';
      case 'write':
        return '正在写入索引…';
      default:
        return '';
    }
  };

  const tick = async () => {
    try {
      const p = await api.scanProgress();
      if (stopped || !p.running) return;
      const text = phaseText(p.phase, p.done, p.total);
      if (text) blocking.setDetail(text);
      if (p.phase === 'meta') blocking.setProgress(p.done, p.total);
      else blocking.setProgress(0, 0);
    } catch {
      /* 轮询失败不打断扫描本身 */
    }
  };

  void tick();
  timer = setInterval(() => void tick(), intervalMs);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = undefined;
  };
}
