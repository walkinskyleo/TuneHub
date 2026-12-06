import type { Detector } from '../types.js';

/** 空文件：0 字节。可能是占位，默认只当「可自动修」列出来，修不修由用户勾 */
export const emptyFileDetector: Detector = {
  id: 'empty-file',
  name: '空文件',
  layer: 1,
  detect({ sweep }) {
    return sweep.files
      .filter((f) => f.size === 0)
      .map((f) => ({
        detector: 'empty-file' as const,
        path: f.path,
        level: 'auto' as const,
        reason: '空文件（0 字节）',
        steps: [{ kind: 'trash' as const, from: f.path, reason: '空文件' }],
      }));
  },
};
