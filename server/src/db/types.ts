import { type TagTone } from '../core/tags.js';
/** 标签引用：字典里的标签 + 它所属的分组/分类。 */
export interface TagRef {
  id: number;
  name: string;
  categoryId: number;
  groupId: number | null;
}

export interface ArtistRow {
  id: number;
  name: string;
  created_at: string | null;
}

/** 作品行：对外的 `title/folder_path` 是派生值与用户覆盖值的合并结果。 */
export interface WorkRow {
  id: number;
  artist: string | null;
  title: string;
  work_key: string;
  folder_path: string;
  asset_count: number;
  cover_asset_id: number | null;
  total_duration: number | null;
  updated_at: string | null;
  created_at: string | null;
  tags: TagRef[];
}

export type WorksSort = 'updated' | 'name' | 'created' | 'assets';
export type SortDir = 'asc' | 'desc';

export interface TagCategory {
  id: number;
  name: string;
  kind: 'work' | 'file' | 'category';
  tone: TagTone;
  sort: number;
  /** 该分类下的标签数量 */
  count: number;
}

export interface TagGroup {
  id: number;
  categoryId: number;
  name: string;
  tone: TagTone;
  sort: number;
  /** 该分组下的标签数量 */
  count: number;
}

export interface Tag {
  id: number;
  name: string;
  categoryId: number;
  groupId: number | null;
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

export interface ScanRuleSet {
  excludeExts: Set<string>;
  ignoreGlobs: string[];
}

export interface CategorySummary {
  category: TagCategory;
  directories: { path: string; name: string; count: number }[];
  total: number;
}

/** PATCH /api/works/:id 允许改的字段。 */
export const EDITABLE_WORK_FIELDS = ['title', 'artist'] as const;
export type EditableWorkField = (typeof EDITABLE_WORK_FIELDS)[number];
export type WorkPatch = Partial<Record<EditableWorkField, string | null>>;

export interface AssetRow {
  id: number;
  work_id: number;
  asset_root: string | null;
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
  /** 仅有资产标签时由读取层补齐 */
  tags?: TagRef[];
  /** 继承自作品/分类的标签，由读取层补齐 */
  inheritedTags?: TagRef[];
}

/** 播放器队列重解析结果：当前 asset + 作品上下文。 */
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

export interface TextHit {
  id: number;
  path: string;
  work_title: string | null;
  artist: string | null;
  role: string;
  snippet: string;
}
/** 文本列表项：正文不含在列表里（见 listTextAssets 注释），只给长度。 */
export interface TextListItem {
  id: number;
  path: string;
  rel_path: string;
  base_title: string;
  ext: string;
  role: string;
  size: number;
  mtime: number;
  work_id: number | null;
  asset_root: string | null;
  text_len: number;
  work_title: string | null;
  tags?: TagRef[];
  inheritedTags?: TagRef[];
}

export type AudioSort = 'updated' | 'name' | 'duration' | 'size';

/** 资产库列表项：独立资产与作品内资产共用同一条读取路径。 */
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

export interface AssetFilter {
  q?: string;
  role?: string;
  /** category：分类目录里的资产（不属于作品，但归属于某个自定义分类） */
  source?: 'all' | 'work' | 'asset' | 'category' | 'loose';
  root?: string;
  /** 只列某个自定义分类的目录资产 */
  categoryId?: number;
  tagIds?: number[];
  limit?: number;
  offset?: number;
}

export interface AudioFilter {
  q?: string;
  artist?: string;
  artistMissing?: boolean;
  tag?: number;
  tags?: number[];
  sort?: AudioSort;
  dir?: SortDir;
  limit?: number;
  offset?: number;
}

/** 音频库列表项：音频字段 + 所属作品上下文 + 作品标签 / 资产标签。 */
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

/* ---- 整理操作日志 ---- */

export type OperationKind = 'mkdir' | 'rename' | 'move' | 'trash' | 'tag';
/** emptied = 回收站被清空、文件已交给系统回收站，不可再还原 */
export type OperationStatus = 'success' | 'failed' | 'undone' | 'emptied';

export interface OperationRow {
  id: number;
  batchId: string;
  kind: OperationKind;
  fromPath: string | null;
  toPath: string | null;
  status: OperationStatus;
  error: string | null;
  createdAt: string;
  undoneAt: string | null;
}

export interface BatchSummary {
  batchId: string;
  /** 成功执行的操作数 */
  done: number;
  failed: number;
  /** 整批都撤销过了 */
  undone: boolean;
  createdAt: string;
}

