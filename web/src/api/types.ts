export type { AudioQuery, AssetQuery, WorkQuery } from './query';

export type TagTone = 'default' | 'accent' | 'info' | 'success' | 'warn' | 'danger';

export interface TagCategory {
  id: number;
  name: string;
  kind: 'work' | 'file' | 'category';
  tone: TagTone;
  sort: number;
  count: number;
}

export interface TagGroup {
  id: number;
  categoryId: number;
  name: string;
  tone: TagTone;
  sort: number;
  count: number;
}

export interface TagRef {
  id: number;
  name: string;
  categoryId: number;
  groupId: number | null;
}

export interface Tag extends TagRef {
  sort: number;
  /** 使用该标签的作品数量 */
  count: number;
  /** 使用该标签的资产数量 */
  assetCount: number;
}

export interface TagsData {
  categories: TagCategory[];
  groups: TagGroup[];
  tags: Tag[];
}

export interface RestoreTagsResult extends TagsData {
  ok: true;
  categoriesAdded: number;
  groupsAdded: number;
  tagsAdded: number;
}

export type SavedViewScope = 'works' | 'assets' | 'audio' | 'text';

export interface SavedView {
  id: number;
  scope: SavedViewScope;
  name: string;
  config: string;
  isDefault: boolean;
  sort: number;
  createdAt: string;
  updatedAt: string;
}

export type ScanRuleKind = 'exclude_ext' | 'ignore_glob';

export interface ScanRule {
  id: number;
  kind: ScanRuleKind;
  pattern: string;
  enabled: boolean;
  createdAt: string;
}

export interface CategorySummary {
  category: TagCategory;
  directories: { path: string; name: string; count: number }[];
  total: number;
}

export interface WorkRow {
  id: number;
  artist: string | null;
  title: string;
  work_key: string;
  folder_path: string | null;
  asset_count: number;
  cover_asset_id: number | null;
  total_duration: number | null;
  updated_at: string;
  tags: TagRef[];
}

/** 作品上允许用户手改的字段 */
export type WorkPatch = Partial<Record<'title' | 'artist', string | null>>;

/** 批量增删标签的结果：added/removed 是实际变化的作品-标签对数 */
export interface BatchTagsResult {
  ok: true;
  updated: number;
  added: number;
  removed: number;
}

export interface WorkOptions {
  artists: string[];
}

/** 艺人筛选项：作品数与音频文件数分开统计。 */
export interface ArtistCount {
  id: number;
  name: string;
  workCount: number;
  audioCount: number;
}

export interface Artist {
  id: number;
  name: string;
  created_at?: string | null;
}

export interface AssetRow {
  id: number;
  work_id: number | null;
  path: string;
  rel_path: string;
  ext: string;
  role: string;
  stem: number;
  master: number;
  version_tag: string | null;
  base_title: string;
  size: number;
  mtime: number;
  sample_rate: number | null;
  bit_depth: number | null;
  bitrate: number | null;
  duration: number | null;
  codec: string | null;
  channels: number | null;
  text_content: string | null;
  tags?: TagRef[];
  inheritedTags?: TagRef[];
}

export type WorkDetail = WorkRow & { assets: AssetRow[] };

/** 单作品重扫的返回：同步等待队列排空，work 为扫描后的最新数据（目录消失时为 null）。 */
export interface WorkScanResult {
  ok: true;
  work: WorkDetail | null;
  removed: boolean;
  errors: number;
  durationMs: number;
  scannedAt: string;
}

export type TextAsset = AssetRow & { work_title: string | null };

/** 列表项：没有正文（列表接口按需瘦身），正文走 api.text(id)。 */
export type TextListItem = Omit<AssetRow, 'text_content' | 'stem' | 'master' | 'version_tag' | 'sample_rate' | 'bit_depth' | 'bitrate' | 'duration' | 'codec' | 'channels'> & {
  text_len: number;
  work_title: string | null;
};

export interface TextHit {
  id: number;
  path: string;
  work_title: string | null;
  artist: string | null;
  role: string;
  snippet: string;
}

/** 音频库列表项：音频字段 + 所属作品上下文 + 作品标签。 */
export interface AssetListItem {
  id: number;
  work_id: number | null;
  asset_root: string | null;
  source: 'work' | 'asset';
  path: string;
  rel_path: string | null;
  ext: string | null;
  role: string | null;
  stem: number;
  master: number;
  version_tag: string | null;
  base_title: string | null;
  size: number | null;
  mtime: number | null;
  duration: number | null;
  work_title: string | null;
  artist: string | null;
  cover_asset_id: number | null;
  tags: TagRef[];
  inheritedTags: TagRef[];
}

export interface AssetLibraryResult {
  total: number;
  items: AssetListItem[];
  roots: { path: string; count: number }[];
}

export interface AudioListItem {
  id: number;
  work_id: number | null;
  asset_root: string | null;
  path: string;
  rel_path: string | null;
  ext: string | null;
  role: string | null;
  stem: number;
  master: number;
  version_tag: string | null;
  base_title: string | null;
  size: number | null;
  mtime: number | null;
  sample_rate: number | null;
  bit_depth: number | null;
  bitrate: number | null;
  duration: number | null;
  codec: string | null;
  channels: number | null;
  work_title: string | null;
  artist: string | null;
  cover_asset_id: number | null;
  tags: TagRef[];
  assetTags: TagRef[];
}

export interface AudioStats {
  count: number;
  duration: number;
  size: number;
  missing: number;
  artists: number;
}

/** 播放器队列重解析：按 path/id 找回当前资产并带作品上下文。 */
export interface ResolvedAsset {
  id: number;
  path: string;
  rel_path: string | null;
  base_title: string | null;
  duration: number | null;
  work_id: number | null;
  work_title: string | null;
  artist: string | null;
  cover_asset_id: number | null;
}

/** 插件清单项：由服务端扫描 plugins/* / plugin.json 得到。 */
export interface PluginInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string | null;
  navLabel: string | null;
  uiUrl: string | null;
  enabled: boolean;
  error: string | null;
  dataDir: string;
}

export interface Stats {
  works: number;
  assets: number;
  artists: number;
  textAssets: number;
  lastScan: string | null;
}

export interface ScanResult {
  rootsScanned: string[];
  files: number;
  works: number;
  audioWithMeta: number;
  textIndexed: number;
  errors: number;
  durationMs: number;
  scannedAt: string;
  suggestions?: HierarchySuggestion[];
  mode?: 'full' | 'incremental';
  changed?: number;
  reused?: number;
  removed?: number;
  /** 复用库里已有元数据的音频数（没有打开文件） */
  audioReused?: number;
  /** 真正打开读了元数据的音频数 */
  audioParsed?: number;
}

/** 扫描阶段：界面用它显示「卡在哪一步」 */
export type ScanPhase = 'idle' | 'walk' | 'meta' | 'text' | 'write' | 'done';

export interface ScanProgress {
  phase: ScanPhase;
  done: number;
  total: number;
  elapsedMs: number;
  running: boolean;
}

export type FolderLevel = 'root' | 'work' | 'category' | 'unmarked';

export interface FolderMark {
  path: string;
  level: FolderLevel;
  label: string | null;
  parentPath: string | null;
  ord: number;
  categoryId: number | null;
  ignored: boolean;
}

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  mtime: number;
  ext: string;
  /** 文件角色（音频 / 视频 / 图片 / 文本…），目录为 null；由服务端按类型字典判定 */
  role: AssetRole | null;
  level: FolderLevel | null;
  /** 目录标为分类时所属的自定义分类 id */
  categoryId: number | null;
  workId: number | null;
  ignored: boolean;
}

export interface FsList {
  path: string;
  parent: string | null;
  roots: string[];
  /** 一个资料库都还没标记时的引导浏览（服务端放开路径限制） */
  bootstrap: boolean;
  /** 当前目录就是一部作品（song 标记）时的作品 id，否则 null */
  workId: number | null;
  entries: FsEntry[];
}

/** 选目录对话框的起点 */
export interface FsDrives {
  drives: { path: string; label: string }[];
  home: string | null;
  roots: string[];
}

export interface HierarchySuggestion {
  path: string;
  name: string;
  depth: number;
  kind: 'work' | 'category';
  reason: string;
}

export interface HierarchyCategory {
  path: string;
  name: string;
  works: number;
  songCandidates: number;
}

export interface HierarchyOrphan {
  path: string;
  name: string;
  level: FolderLevel;
}

export interface HierarchyPolicyMarkOption {
  level: 'work' | 'category';
  categoryId: number | null;
  label: string;
  description: string;
}

export interface HierarchyPolicy {
  levels: FolderLevel[];
  markOptions: HierarchyPolicyMarkOption[];
}

export interface HierarchyInfo {
  roots: { path: string; level: FolderLevel }[];
  marks: FolderMark[];
  /** 路径已不存在的标记 */
  invalid?: HierarchyOrphan[];
  suggestions: HierarchySuggestion[];
  /** 标在资料库之外的标记：不会被扫描，界面要提示 */
  orphans?: HierarchyOrphan[];
  /** 每个分类目录的进度（已有作品 / 还差多少疑似歌曲） */
  categories?: HierarchyCategory[];
  /** 服务端下发的层级与可标注清单 */
  policy?: HierarchyPolicy;
}

export interface StartupConfig {
  autoScan: boolean;
  /** 启动后在后台预热缩略图（128/384 两档） */
  prewarm?: boolean;
  disabledTasks: string[];
}

export type TaskSeverity = 'ok' | 'info' | 'warn' | 'error';

export interface TaskResult {
  id: string;
  name: string;
  ok: boolean;
  severity: TaskSeverity;
  summary: string;
  details: Record<string, unknown>;
  durationMs: number;
  ranAt: string;
}

export interface TaskDefInfo {
  id: string;
  name: string;
  description: string;
  phase: 'startup' | 'manual';
}

export interface StartupReport {
  ranAt: string;
  results: TaskResult[];
  scan?: {
    mode?: string;
    works: number;
    changed?: number;
    reused?: number;
    removed?: number;
    durationMs: number;
  };
}

export interface TasksInfo {
  tasks: TaskDefInfo[];
  last: Record<string, TaskResult>;
  startup: StartupReport | null;
}

/** 缩略图预热任务的状态（后台任务，不进 TASKS 表） */
export interface PrewarmStatus {
  state: 'idle' | 'running' | 'done' | 'stopped';
  running: boolean;
  /** 正在等用户空闲：最近 600ms 内有人在要图 */
  waiting: boolean;
  total: number;
  done: number;
  generated: number;
  existed: number;
  failed: number;
  elapsedMs: number;
}

export interface AppConfig {
  port: number;
  dbPath: string;
  startup: StartupConfig;
}

export type AssetRole = 'audio' | 'lyric' | 'note' | 'cover' | 'auth' | 'document' | 'project' | 'video' | 'image' | 'archive' | 'other';

export interface ExtType {
  ext: string;
  role: AssetRole;
  label: string | null;
  mime: string | null;
  enabled: number;
  playable: number;
  editable: number;
  icon: string | null;
  source: string;
  /** 是否内置（由种子表判定，编辑后仍为 true） */
  builtin?: boolean;
  fileCount: number;
  bytes: number;
}

export interface ExtUnknown {
  ext: string;
  fileCount: number;
  bytes: number;
}

export interface ExtTypeList {
  items: ExtType[];
  unknown: ExtUnknown[];
}

/** 用户在文件类型页只能改这两项；其余由系统字典维护 */
export interface ExtTypePatch {
  label?: string | null;
  enabled?: boolean;
}

/* ---- 整理 ---- */

/** auto=可以直接修；check=要人确认；info=只提醒 */
export type OrganizeIssueLevel = 'auto' | 'check' | 'info';

export interface OrganizeStep {
  kind: 'trash' | 'rename' | 'move' | 'mkdir' | 'tag';
  from?: string;
  to?: string;
  reason: string;
}

export interface OrganizeIssue {
  detector: string;
  path: string;
  level: OrganizeIssueLevel;
  reason: string;
  steps: OrganizeStep[];
  /** 同一组问题（重复文件用），界面按 id 归成一条显示 */
  group?: OrganizeIssueGroup;
}

export interface OrganizeIssueGroup {
  id: string;
  total: number;
  keeper: string;
  size: number;
  /** 组内所有副本的路径，用来让用户挑保留哪一份 */
  members: string[];
}

export interface OrganizeDetectorMeta {
  id: string;
  name: string;
  layer: 1 | 2;
}

export interface OrganizeProfile {
  subdirs: { name: string; roles: AssetRole[]; required: boolean }[];
  rootRoles: AssetRole[];
  maxDepth: number;
  naming: {
    maxLength: number;
    collapseSpaces: boolean;
    trimEdges: boolean;
    junkNames: string[];
  };
}

export interface OrganizeScanStats {
  roots: string[];
  dirs: number;
  files: number;
  issues: number;
  shown: number;
  truncated: number;
  durationMs: number;
  byDetector: Record<string, number>;
  byLevel: Record<OrganizeIssueLevel, number>;
  errors: { path: string; message: string }[];
}

export interface OrganizeScanResult {
  issues: OrganizeIssue[];
  stats: OrganizeScanStats;
  /** 做计划时带上它，服务端据此取回这次体检结果 */
  scanId: string;
}

export interface OrganizePlanStep {
  id: string;
  kind: 'trash' | 'rename' | 'move' | 'mkdir' | 'tag';
  from?: string;
  to?: string;
  reason: string;
  detector: string;
  level: OrganizeIssueLevel;
  /** 有值表示这一步执行不了 */
  conflict?: string;
}

export interface OrganizePlanResult {
  planId: string;
  steps: OrganizePlanStep[];
  conflicts: OrganizePlanStep[];
  total: number;
}

export interface OrganizeApplyResult {
  batchId: string;
  done: number;
  failed: number;
  /** 其中多少个是「移进回收站」的 */
  trashed: number;
  errors: { path: string; message: string }[];
}

export interface OrganizeUndoResult {
  batchId: string;
  done: number;
  failed: number;
  errors: { path: string; message: string }[];
}

export interface OrganizeBatch {
  batchId: string;
  done: number;
  failed: number;
  undone: boolean;
  createdAt: string;
}

/* ---- 回收站 ---- */

export interface OrganizeTrashItem {
  id: number;
  batchId: string;
  /** 原来在哪 */
  fromPath: string;
  /** 现在在回收站哪 */
  toPath: string;
  exists: boolean;
  /** 目录记 0 */
  size: number;
  createdAt: string;
}

export interface OrganizeTrashBatch {
  batchId: string;
  createdAt: string;
  size: number;
  items: OrganizeTrashItem[];
}

export interface OrganizeTrashList {
  batches: OrganizeTrashBatch[];
  total: number;
  size: number;
}

export interface OrganizeTrashResult {
  done: number;
  failed: number;
  errors: { path: string; message: string }[];
}

export interface OrganizeEmptyResult {
  removed: number;
  /** 没送进系统回收站的（被占用等），仍留在应用内回收站 */
  failed: number;
  errors: { path: string; message: string }[];
  batches: number;
}

export interface OrganizeProfileData {
  profile: OrganizeProfile;
  detectors: OrganizeDetectorMeta[];
}
