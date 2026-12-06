/**
 * 整理子系统的公开面：外界只用这几个入口，不直接碰 sweep / detectors / fsops。
 *
 * - scan：体检（只读）；
 * - makePlan / applyPlan：把勾选的问题变成步骤并执行；
 * - undoBatch：整批撤销；
 * - readProfile / writeProfile：作品目录规范。
 */
export { getScan, scan } from './engine.js';
export type { CachedScan, ScanInput } from './engine.js';
export { issueKey, makePlan } from './plan.js';
export { applyPlan } from './apply.js';
export { undoBatch } from './journal.js';
export { emptyTrash, listTrash, restoreItems } from './trash.js';
export { defaultProfile, readProfile, writeProfile } from './profile.js';
export { DETECTORS, DETECTOR_IDS, DETECTOR_META } from './detectors/index.js';
export type {
  ApplyResult,
  Detector,
  DetectorId,
  EmptyResult,
  IssueGroup,
  IssueLevel,
  OrganizeIssue,
  OrganizeProfile,
  OrganizeStep,
  PlanResult,
  PlanStep,
  ScanResult,
  ScanStats,
  TrashBatch,
  TrashItem,
  TrashList,
  TrashResult,
  UndoResult,
} from './types.js';
