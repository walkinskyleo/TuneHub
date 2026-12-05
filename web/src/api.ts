import { trackedFetch } from './composables/netActivity';

export type TagTone = 'default' | 'accent' | 'info' | 'success' | 'warn' | 'danger';

export interface TagClassification {
  id: number;
  name: string;
  kind: 'work' | 'file' | 'custom';
  tone: TagTone;
  sort: number;
  count: number;
}

export interface TagGroup {
  id: number;
  classificationId: number;
  name: string;
  tone: TagTone;
  sort: number;
  count: number;
}

export interface TagRef {
  id: number;
  name: string;
  classificationId: number;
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
  classifications: TagClassification[];
  groups: TagGroup[];
  tags: Tag[];
}

export interface RestoreTagsResult extends TagsData {
  ok: true;
  classificationsAdded: number;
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
  classification: TagClassification;
  containers: { path: string; name: string; count: number }[];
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

export type FolderLevel = 'root' | 'work' | 'container' | 'sub' | 'unmarked';

export interface FolderMark {
  path: string;
  level: FolderLevel;
  label: string | null;
  parentPath: string | null;
  ord: number;
  classificationId: number | null;
  ignored: boolean;
}

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  mtime: number;
  ext: string;
  level: FolderLevel | null;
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
  kind: 'work' | 'container';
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

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    // 服务端的错误体形如 { error: '路径不在已配置的资料库内' }，比 "HTTP 400" 有用得多
    let msg = `HTTP ${res.status}: ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      msg = body.error || body.message || msg;
    } catch {
      /* 非 JSON 错误体，保留 HTTP 状态 */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

/** 本模块所有请求都走计数版 fetch，供顶部进度条统计（见 composables/netActivity.ts） */
const fetch = trackedFetch;

export const api = {
  works(q: Record<string, unknown> = {}) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v));
    return fetch(`/api/works?${p.toString()}`).then((r) => j<{ total: number; items: WorkRow[] }>(r));
  },
  work(id: number) {
    return fetch(`/api/works/${id}`).then((r) => j<WorkDetail>(r));
  },
  assets(q: Record<string, unknown> = {}) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
    return fetch(`/api/assets?${p.toString()}`).then((r) => j<AssetLibraryResult>(r));
  },
  setAssetTags(path: string, tagIds: number[]) {
    return fetch('/api/assets/tags', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, tagIds }),
    }).then((r) => j<{ ok: true; tags: TagRef[] }>(r));
  },
  batchAssetTags(paths: string[], addTagIds: number[], removeTagIds: number[]) {
    return fetch('/api/assets/batch-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths, addTagIds, removeTagIds }),
    }).then((r) => j<{ ok: true; updated: number; added: number; removed: number }>(r));
  },
  containerTags(path: string) {
    return fetch(`/api/containers/tags?path=${encodeURIComponent(path)}`).then((r) =>
      j<{ path: string; tags: TagRef[] }>(r),
    );
  },
  setContainerTags(path: string, tagIds: number[]) {
    return fetch('/api/containers/tags', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, tagIds }),
    }).then((r) => j<{ ok: true; tags: TagRef[] }>(r));
  },
  audio(q: Record<string, unknown> = {}) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v));
    return fetch(`/api/audio?${p.toString()}`).then((r) =>
      j<{ total: number; stats: AudioStats; items: AudioListItem[] }>(r),
    );
  },
  /** 播放器队列重解析：按 path/旧 id 找回当前资产（重扫后 asset id 会变） */
  resolveAssets(body: { paths?: string[]; ids?: number[] }) {
    return fetch('/api/assets/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ items: ResolvedAsset[] }>(r));
  },
  /** 只重扫当前作品目录及所有子目录，更新文件清单与音频属性 */
  rescanWork(id: number) {
    return fetch(`/api/works/${id}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<WorkScanResult>(r));
  },
  /** 改作品：只传要改的字段；空字符串表示清空该字段 */
  updateWork(id: number, patch: WorkPatch) {
    return fetch(`/api/works/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).then((r) => j<{ ok: true; work: WorkRow }>(r));
  },
  /** 手动选封面：assetId 必须是这个作品里的图片；选择会跨重扫保留 */
  setWorkCover(id: number, assetId: number) {
    return fetch(`/api/works/${id}/cover`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId }),
    }).then((r) => j<{ ok: true; work: WorkDetail }>(r));
  },
  /** 全部标签定义（标签分组 + 标签 + 使用计数）。 */
  tags() {
    return fetch('/api/tags').then((r) => j<TagsData>(r));
  },
  /** 分类 CRUD */
  createClassification(body: { name: string; tone?: TagTone }) {
    return fetch('/api/tag-classifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagClassification }>(r));
  },
  updateClassification(id: number, body: { name?: string; tone?: TagTone; sort?: number }) {
    return fetch(`/api/tag-classifications/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagClassification }>(r));
  },
  deleteClassification(id: number) {
    return fetch(`/api/tag-classifications/${id}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: true; groups: number; tags: number }>(r),
    );
  },
  /** 分组 CRUD */
  createTagGroup(body: { classificationId: number; name: string; tone?: TagTone }) {
    return fetch('/api/tag-groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagGroup }>(r));
  },
  updateTagGroup(id: number, body: { name?: string; tone?: TagTone; sort?: number }) {
    return fetch(`/api/tag-groups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagGroup }>(r));
  },
  deleteTagGroup(id: number) {
    return fetch(`/api/tag-groups/${id}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: true; movedTags: number }>(r),
    );
  },
  createTag(body: { classificationId: number; name: string; groupId?: number | null }) {
    return fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: Tag }>(r));
  },
  updateTag(id: number, body: { name?: string; groupId?: number | null }) {
    return fetch(`/api/tags/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: Tag }>(r));
  },
  deleteTag(id: number) {
    return fetch(`/api/tags/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: true }>(r));
  },
  mergeTags(sourceId: number, targetId: number) {
    return fetch(`/api/tags/${sourceId}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId }),
    }).then((r) => j<{ ok: true; item: Tag }>(r));
  },
  moveTag(id: number, dir: -1 | 1) {
    return fetch(`/api/tags/${id}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir }),
    }).then((r) => j<{ ok: true }>(r));
  },
  restoreDefaultTags() {
    return fetch('/api/tags/restore-defaults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<RestoreTagsResult>(r));
  },
  savedViews(scope?: SavedViewScope) {
    const p = scope ? `?scope=${scope}` : '';
    return fetch(`/api/saved-views${p}`).then((r) => j<{ items: SavedView[] }>(r));
  },
  createSavedView(body: { scope: SavedViewScope; name: string; config: string; isDefault?: boolean }) {
    return fetch('/api/saved-views', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: SavedView }>(r));
  },
  updateSavedView(id: number, body: { name?: string; config?: string; isDefault?: boolean }) {
    return fetch(`/api/saved-views/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: SavedView }>(r));
  },
  deleteSavedView(id: number) {
    return fetch(`/api/saved-views/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: true }>(r));
  },
  scanRules() {
    return fetch('/api/scan-rules').then((r) => j<{ items: ScanRule[] }>(r));
  },
  createScanRule(body: { kind: ScanRuleKind; pattern: string; enabled?: boolean }) {
    return fetch('/api/scan-rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: ScanRule }>(r));
  },
  updateScanRule(id: number, body: { pattern?: string; enabled?: boolean }) {
    return fetch(`/api/scan-rules/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: ScanRule }>(r));
  },
  deleteScanRule(id: number) {
    return fetch(`/api/scan-rules/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: true }>(r));
  },
  category(id: number) {
    return fetch(`/api/categories/${id}`).then((r) => j<CategorySummary>(r));
  },
  /** 整体替换作品标签，返回最新标签。 */
  setWorkTags(id: number, tagIds: number[]) {
    return fetch(`/api/works/${id}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tagIds }),
    }).then((r) => j<{ ok: true; tags: TagRef[] }>(r));
  },
  /** 批量设置艺人；artist=null 表示清空，新名字自动登记。 */
  setWorksArtist(workIds: number[], artist: string | null) {
    return fetch('/api/works/batch-artist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workIds, artist }),
    }).then((r) => j<{ ok: true; updated: number; artist: string | null }>(r));
  },
  /** 批量增删标签：保留每个作品原有标签，只动 add/remove 指定的标签。 */
  setWorksTags(workIds: number[], addTagIds: number[], removeTagIds: number[]) {
    return fetch('/api/works/batch-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workIds, addTagIds, removeTagIds }),
    }).then((r) => j<BatchTagsResult>(r));
  },
  workOptions() {
    return fetch('/api/works/options').then((r) => j<WorkOptions>(r));
  },
  artists() {
    return fetch('/api/artists').then((r) => j<ArtistCount[]>(r));
  },
  createArtist(name: string) {
    return fetch('/api/artists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }).then((r) => j<{ ok: true; item: Artist }>(r));
  },
  updateArtist(id: number, name: string) {
    return fetch(`/api/artists/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }).then((r) => j<{ ok: true; item: Artist; updatedWorks: number }>(r));
  },
  deleteArtist(id: number) {
    return fetch(`/api/artists/${id}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: true; item: Artist; clearedWorks: number }>(r),
    );
  },
  stats() {
    return fetch('/api/stats').then((r) => j<Stats>(r));
  },
  /** 已安装插件列表（含启用状态、UI 地址与加载错误）。 */
  plugins() {
    return fetch('/api/plugins').then((r) => j<{ items: PluginInfo[] }>(r));
  },
  setPluginEnabled(id: string, enabled: boolean) {
    return fetch(`/api/plugins/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    }).then((r) => j<{ item: PluginInfo }>(r));
  },
  search(q: string) {
    return fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => j<{ works: WorkRow[]; textHits: TextHit[] }>(r));
  },
  textList(q?: string, limit = 100, offset = 0) {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    p.set('limit', String(limit));
    p.set('offset', String(offset));
    return fetch(`/api/text?${p.toString()}`).then((r) =>
      j<{ total: number; items: TextListItem[] }>(r),
    );
  },
  text(id: number) {
    return fetch(`/api/text/${id}`).then((r) => j<TextAsset>(r));
  },
  compare(ids: number[]) {
    return fetch('/api/text/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).then((r) => j<TextAsset[]>(r));
  },
  config() {
    return fetch('/api/config').then((r) => j<AppConfig>(r));
  },
  saveConfig(body: { port?: number; startup?: Partial<StartupConfig> }) {
    return fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: boolean; restartRequired: boolean; config: AppConfig }>(r));
  },
  /**
   * 触发扫描。
   * `reparseAudio`：强制重读音频元数据；默认 false = 没变的文件复用库里的数字。
   */
  scan(mode: 'incremental' | 'full' = 'incremental', opts: { reparseAudio?: boolean } = {}) {
    return fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, reparseAudio: opts.reparseAudio === true }),
    }).then((r) => j<ScanResult>(r));
  },
  scanProgress() {
    return fetch('/api/scan/progress').then((r) => j<ScanProgress>(r));
  },
  hierarchy() {
    return fetch('/api/hierarchy').then((r) => j<HierarchyInfo>(r));
  },
  /** `anywhere`：选目录对话框用，允许浏览资料库之外的目录（只读列目录） */
  fsList(path: string, opts: { anywhere?: boolean } = {}) {
    const q = new URLSearchParams({ path });
    if (opts.anywhere) q.set('anywhere', '1');
    return fetch(`/api/fs/list?${q}`).then((r) => j<FsList>(r));
  },
  fsDrives() {
    return fetch('/api/fs/drives').then((r) => j<FsDrives>(r));
  },
  /** 在系统资源管理器里打开目录 */
  revealFolder(path: string) {
    return fetch('/api/fs/reveal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }).then((r) => j<{ ok: true; path: string }>(r));
  },
  tag(items: { path: string; level: FolderLevel; label?: string | null; classificationId?: number | null }[]) {
    return fetch('/api/fs/tag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    }).then((r) => j<{ ok: boolean; updated: number; marks: FolderMark[] }>(r));
  },
  untag(path: string) {
    return fetch(`/api/fs/tag?path=${encodeURIComponent(path)}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: boolean; marks: FolderMark[] }>(r),
    );
  },
  ignoreFolder(path: string, ignored: boolean) {
    return fetch('/api/fs/ignore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, ignored }),
    }).then((r) => j<{ ok: true; marks: FolderMark[] }>(r));
  },
  tasks() {
    return fetch('/api/tasks').then((r) => j<TasksInfo>(r));
  },
  runTask(id: string) {
    return fetch(`/api/tasks/${encodeURIComponent(id)}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<TaskResult>(r));
  },
  runStartup() {
    return fetch('/api/tasks/run-startup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<StartupReport>(r));
  },
  prewarmStatus() {
    return fetch('/api/tasks/prewarm').then((r) => j<PrewarmStatus>(r));
  },
  startPrewarm() {
    return fetch('/api/tasks/prewarm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<PrewarmStatus>(r));
  },
  stopPrewarm() {
    return fetch('/api/tasks/prewarm/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<PrewarmStatus>(r));
  },
  extTypes() {
    return fetch('/api/ext-types').then((r) => j<ExtTypeList>(r));
  },
  saveExtType(ext: string, patch: ExtTypePatch) {
    const body = { ...patch } as Record<string, unknown>;
    if (typeof body.enabled === 'boolean') body.enabled = body.enabled ? 1 : 0;
    return fetch(`/api/ext-types/${encodeURIComponent(ext)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: boolean; item: ExtType }>(r));
  },
  adoptExts(exts: string[], role: AssetRole = 'other', label?: string | null) {
    return fetch('/api/ext-types/adopt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exts, role, label: label || null }),
    }).then((r) => j<{ ok: boolean; updated: number }>(r));
  },
  deleteExtType(ext: string) {
    return fetch(`/api/ext-types/${encodeURIComponent(ext)}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: boolean; deleted?: boolean; reset?: boolean; item?: ExtType }>(r),
    );
  },
  mediaUrl(id: number | null | undefined) {
    return id == null ? '' : `/media/${id}`;
  },
  /**
   * 封面缩略图。资料库里的封面原图常常是 3000px / 几 MB，卡片只有一两百像素宽，
   * 直接塞原图会让滚动一直在解码大图（实测首页卡顿的唯一来源）。
   * w 传「显示宽度的 2 倍」就够高清屏用了，服务端会收拢到 128/384/768 三档。
   */
  thumbUrl(id: number | null | undefined, w = 384) {
    return id == null ? '' : `/thumb/${id}?w=${w}`;
  },
  /** 在系统资源管理器里定位这个素材（选中文件） */
  revealAsset(id: number) {
    return fetch(`/api/assets/${id}/reveal`, { method: 'POST' }).then((r) => j<{ ok: true; path: string }>(r));
  },
  /** 用系统默认程序打开这个素材（视频交给系统播放器）；`picker` 表示系统只能弹「打开方式」 */
  openAsset(id: number) {
    return fetch(`/api/assets/${id}/open`, { method: 'POST' }).then((r) =>
      j<{ ok: true; path: string; picker?: boolean }>(r),
    );
  },
};
