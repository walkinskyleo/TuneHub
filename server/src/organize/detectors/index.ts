import { badNameDetector } from './bad-name.js';
import { deepDetector } from './deep.js';
import { duplicateDetector } from './duplicate.js';
import { emptyDirDetector } from './empty-dir.js';
import { emptyFileDetector } from './empty-file.js';
import type { Detector, DetectorId } from '../types.js';

/**
 * 检测器注册表：新增一类问题 = 加一个文件 + 在这里登记一行。
 * 顺序就是界面上的默认顺序。
 */
export const DETECTORS: Detector[] = [
  emptyDirDetector,
  emptyFileDetector,
  badNameDetector,
  duplicateDetector,
  deepDetector,
];

export const DETECTOR_META = DETECTORS.map(({ id, name, layer }) => ({ id, name, layer }));

export const DETECTOR_IDS = new Set<DetectorId>(DETECTORS.map((d) => d.id));
