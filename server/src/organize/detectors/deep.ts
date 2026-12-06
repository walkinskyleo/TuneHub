import type { Detector } from '../types.js';

/** 嵌套过深：相对资料库根的层数超过规范里的 maxDepth，只提醒不自动修 */
export const deepDetector: Detector = {
  id: 'deep',
  name: '目录套太深',
  layer: 1,
  detect({ sweep, profile }) {
    return sweep.dirs
      .filter((d) => d.depth > profile.maxDepth)
      .map((d) => ({
        detector: 'deep' as const,
        path: d.path,
        level: 'info' as const,
        reason: `在第 ${d.depth} 层，超过设定的 ${profile.maxDepth} 层`,
        steps: [],
      }));
  },
};
