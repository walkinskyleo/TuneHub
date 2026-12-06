import type { Detector } from '../types.js';

/** 空目录：没有有效子项（只剩 desktop.ini 这类系统垃圾也算空） */
export const emptyDirDetector: Detector = {
  id: 'empty-dir',
  name: '空目录',
  layer: 1,
  detect({ sweep }) {
    return sweep.dirs
      .filter((d) => d.depth >= 1 && d.childCount === 0)
      .map((d) => ({
        detector: 'empty-dir' as const,
        path: d.path,
        level: 'auto' as const,
        reason: '空目录',
        steps: [{ kind: 'trash' as const, from: d.path, reason: '空目录' }],
      }));
  },
};
