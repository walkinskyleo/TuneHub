import type { AssetRole } from '../core/types.js';

/**
 * 整理的类型定义。检测器只读：给目录清单和索引数据，返回问题，不写任何东西。
 * 真正动磁盘在 S2 的 apply.ts，这里先把数据结构定下来。
 */

/** 检测器 id。S1 只实现前五个，后五个留给后续阶段。 */
export type DetectorId =
  | 'empty-dir'
  | 'empty-file'
  | 'bad-name'
  | 'duplicate'
  | 'deep'
  | 'structure'
  | 'unmarked'
  | 'misplaced'
  | 'missing-kind'
  | 'tag-suggest';

/** auto=可以直接修；check=要人确认；info=只提醒 */
export type IssueLevel = 'auto' | 'check' | 'info';

export interface OrganizeStep {
  kind: 'trash' | 'rename' | 'move' | 'mkdir' | 'tag';
  from?: string;
  to?: string;
  reason: string;
}

export interface OrganizeIssue {
  detector: DetectorId;
  /** 主对象路径（文件或目录） */
  path: string;
  level: IssueLevel;
  reason: string;
  steps: OrganizeStep[];
  /** 同一组问题（重复文件用），界面按 id 归成一条显示 */
  group?: IssueGroup;
}

/** 一组互相关联的问题：目前只有重复文件用 */
export interface IssueGroup {
  id: string;
  /** 组内一共几份 */
  total: number;
  /** 默认建议保留的那份（用户可以改） */
  keeper: string;
  /** 单份大小（字节） */
  size: number;
  /** 组内所有副本的路径，做计划时据此换算「保留哪份」 */
  members: string[];
}

/** 一次遍历得到的磁盘事实，所有检测器共用，避免各扫一遍。 */
export interface SweepDir {
  path: string;
  /** 相对资料库根的层数，根目录是 0 */
  depth: number;
  /** 有效子项数量（跳过 desktop.ini 这类系统垃圾） */
  childCount: number;
}

export interface SweepFile {
  path: string;
  size: number;
  mtime: number;
}

export interface Sweep {
  dirs: SweepDir[];
  files: SweepFile[];
  errors: { path: string; message: string }[];
  /** 条目超过上限被截断 */
  truncated: boolean;
}

export interface DetectorContext {
  roots: string[];
  profile: OrganizeProfile;
  sweep: Sweep;
}

export interface Detector {
  id: DetectorId;
  name: string;
  /** 1=收拾文件；2=贴标签 */
  layer: 1 | 2;
  detect(ctx: DetectorContext): OrganizeIssue[] | Promise<OrganizeIssue[]>;
}

/** 作品目录下的一个子目录规范 */
export interface ProfileSlot {
  name: string;
  roles: AssetRole[];
  required: boolean;
}

export interface NamingRules {
  maxLength: number;
  collapseSpaces: boolean;
  trimEdges: boolean;
  junkNames: string[];
}

export interface OrganizeProfile {
  subdirs: ProfileSlot[];
  /** 允许直接放在作品根目录的角色 */
  rootRoles: AssetRole[];
  /** 目录深度上限（相对资料库根） */
  maxDepth: number;
  naming: NamingRules;
}

export interface ScanResult {
  issues: OrganizeIssue[];
  stats: ScanStats;
  /** 本次体检的编号：做计划时带上它，服务端用的还是这次的结果，不信前端传的步骤 */
  scanId: string;
}

/** 计划里的一步：已经复核过磁盘现状，可以直接执行 */
export interface PlanStep {
  id: string;
  kind: OrganizeStep['kind'];
  from?: string;
  to?: string;
  reason: string;
  detector: DetectorId;
  level: IssueLevel;
  /** 有值表示这一步执行不了，放在 conflicts 里给用户看原因 */
  conflict?: string;
}

export interface PlanResult {
  planId: string;
  steps: PlanStep[];
  conflicts: PlanStep[];
  /** 勾选的问题换算出的总步数（含冲突） */
  total: number;
}

export interface ApplyResult {
  batchId: string;
  done: number;
  failed: number;
  /** 其中有多少个是「移进回收站」的 */
  trashed: number;
  errors: { path: string; message: string }[];
}

export interface UndoResult {
  batchId: string;
  done: number;
  failed: number;
  errors: { path: string; message: string }[];
}

/* ---- 回收站 ---- */

export interface TrashItem {
  id: number;
  batchId: string;
  /** 原来在哪 */
  fromPath: string;
  /** 现在在回收站哪 */
  toPath: string;
  /** 文件还在不在（用户可能去资源管理器手动删了） */
  exists: boolean;
  /** 文件大小；目录记 0 */
  size: number;
  createdAt: string;
}

export interface TrashBatch {
  batchId: string;
  createdAt: string;
  size: number;
  items: TrashItem[];
}

export interface TrashList {
  batches: TrashBatch[];
  total: number;
  size: number;
}

export interface TrashResult {
  done: number;
  failed: number;
  errors: { path: string; message: string }[];
}

export interface EmptyResult {
  /** 交给系统回收站的文件数 */
  removed: number;
  /** 没送进去的（被占用、路径失效等），仍留在应用内回收站 */
  failed: number;
  errors: { path: string; message: string }[];
  batches: number;
}

export interface ScanStats {
  roots: string[];
  dirs: number;
  files: number;
  issues: number;
  /** 实际返回的条数（超过上限只回一部分） */
  shown: number;
  truncated: number;
  durationMs: number;
  byDetector: Record<string, number>;
  byLevel: Record<IssueLevel, number>;
  errors: { path: string; message: string }[];
}

/** 运行时可校验的角色清单，顺序和 core/types.ts 的 AssetRole 一致 */
export const ALL_ROLES = [
  'audio',
  'lyric',
  'note',
  'cover',
  'auth',
  'document',
  'project',
  'video',
  'image',
  'archive',
  'other',
] as const satisfies readonly AssetRole[];
