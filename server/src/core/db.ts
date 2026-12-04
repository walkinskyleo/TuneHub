import Database from 'better-sqlite3';
import { DEFAULT_EXT_MAP, DEFAULT_EXT_TYPES, normalizeExt } from './filetypes.js';
import type { ExtType } from './filetypes.js';
import { ensureSchema } from './schema.js';
import {
  DEFAULT_TAG_CATEGORIES,
  DEFAULT_TAGS,
  TAGS_BACKUP,
  TAGS_BACKUP_META,
  TAGS_SEED_META,
  TAGS_SEED_VERSION,
  isTagTone,
  type TagTone,
  type TagsBackup,
} from './tags.js';
import type { AssetRole, FolderLevel, FolderMark } from './types.js';

export interface WorkTag {
  id: number;
  name: string;
  categoryId: number | null;
}

export interface ArtistRow {
  id: number;
  name: string;
  created_at: string | null;
}

/** 作品行：对外的 `title/status/folder_path` 是派生值与用户覆盖值的合并结果。 */
export interface WorkRow {
  id: number;
  artist: string | null;
  title: string;
  status: string | null;
  work_key: string;
  folder_path: string;
  asset_count: number;
  cover_asset_id: number | null;
  total_duration: number | null;
  updated_at: string | null;
  created_at: string | null;
  tags: WorkTag[];
}

export type WorksSort = 'updated' | 'name' | 'created' | 'assets';
export type SortDir = 'asc' | 'desc';

export interface TagCategory {
  id: number;
  name: string;
  tone: TagTone;
  sort: number;
  /** 该标签分组下的标签数量 */
  count: number;
}

export interface Tag {
  id: number;
  name: string;
  categoryId: number | null;
  /** 使用该标签的作品数量 */
  count: number;
  /** 使用该标签的资产数量（按路径） */
  assetCount: number;
}

export interface TagsData {
  categories: TagCategory[];
  tags: Tag[];
}

/** PATCH /api/works/:id 允许改的字段。 */
export const EDITABLE_WORK_FIELDS = ['title', 'artist', 'status'] as const;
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
  tags?: WorkTag[];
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
  text_len: number;
  work_title: string | null;
  tags?: WorkTag[];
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
  tags: WorkTag[];
}

export interface AssetFilter {
  q?: string;
  role?: string;
  source?: 'all' | 'work' | 'asset';
  root?: string;
  tagIds?: number[];
  limit?: number;
  offset?: number;
}

export interface AudioFilter {
  q?: string;
  artist?: string;
  artistMissing?: boolean;
  status?: string;
  statusMissing?: boolean;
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
  work_status: string | null;
  tags: WorkTag[];
  assetTags: WorkTag[];
}

export interface AudioStats {
  count: number;
  duration: number;
  size: number;
  missing: number;
  artists: number;
}

/** LIKE 模式：把用户输入里的通配符转义掉，再配 ESCAPE '\' 使用。 */
function likeArg(s: string): string {
  return `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** 作品查询的公共 SELECT：派生值 + 用户覆盖值合并成对外字段。 */
const WORK_COLS = `
  id, artist,
  COALESCE(manual_title, title) AS title,
  COALESCE(manual_status, derived_status) AS status,
  work_key,
  work_key AS folder_path,
  asset_count, cover_asset_id, total_duration, updated_at, created_at`;

export class Store {
  readonly db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.migrate();
    this.seedArtists();
    this.seedTags();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS folders (
        path TEXT PRIMARY KEY,
        level TEXT NOT NULL,
        label TEXT,
        parent_path TEXT,
        ord INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS ext_types (
        ext TEXT PRIMARY KEY,
        role TEXT NOT NULL DEFAULT 'other',
        label TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        playable INTEGER NOT NULL DEFAULT 0,
        editable INTEGER NOT NULL DEFAULT 0,
        mime TEXT,
        icon TEXT,
        source TEXT NOT NULL DEFAULT 'user'
      );
    `);
    // 老库补列（CREATE IF NOT EXISTS 不会给已存在的表加列）
    try {
      this.db.exec('ALTER TABLE ext_types ADD COLUMN label TEXT');
    } catch {
      /* 已有该列 */
    }
    // works / assets 的建表与旧库迁移（index_* → works/assets、旧 works.overrides → manual_*）
    ensureSchema(this.db);
    // 老库补创建时间：没有历史值时先用 updated_at 兜底
    try {
      this.db.exec('ALTER TABLE works ADD COLUMN created_at TEXT');
    } catch {
      /* 已有该列 */
    }
    // 老库补「手动封面」：按作品内相对路径保存，重扫后仍能找回同一张图
    try {
      this.db.exec('ALTER TABLE works ADD COLUMN manual_cover_rel_path TEXT');
    } catch {
      /* 已有该列 */
    }
    this.db.exec(
      "UPDATE works SET created_at = COALESCE(created_at, updated_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE created_at IS NULL",
    );
  }

  /** 把作品上的艺人补进注册表，并把大小写/空白归一到同一名称。 */
  private seedArtists(): void {
    const rows = this.db
      .prepare(
        `SELECT TRIM(artist) name FROM works
          WHERE artist IS NOT NULL AND TRIM(artist) <> ''
          GROUP BY TRIM(artist) COLLATE NOCASE`,
      )
      .all() as { name: string }[];
    if (!rows.length) return;
    const tx = this.db.transaction(() => {
      const ins = this.db.prepare(
        "INSERT OR IGNORE INTO artists(name, created_at) VALUES(?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      );
      for (const r of rows) ins.run(r.name);
      this.db
        .prepare(
          `UPDATE works SET artist = (SELECT a.name FROM artists a WHERE a.name = TRIM(works.artist) COLLATE NOCASE)
            WHERE artist IS NOT NULL AND TRIM(artist) <> ''`,
        )
        .run();
    });
    tx();
  }

  // ---- meta ----
  setMeta(key: string, value: string): void {
    this.db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  getMeta(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as { value: string } | undefined;
    return r?.value ?? null;
  }

  // ---- folders（资料库 / 分类 / 作品标记） ----
  listFolders(): FolderMark[] {
    return this.db.prepare('SELECT path, level, label, parent_path AS parentPath, ord FROM folders ORDER BY path').all() as FolderMark[];
  }

  folderMap(): Record<string, FolderMark['level']> {
    const m: Record<string, FolderMark['level']> = {};
    for (const f of this.listFolders()) m[f.path] = f.level;
    return m;
  }

  setFolder(level: FolderLevel, path: string, label: string | null, parentPath: string | null): void {
    this.db
      .prepare(
        `INSERT INTO folders(path, level, label, parent_path) VALUES(?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET level = excluded.level, label = COALESCE(excluded.label, folders.label),
                                        parent_path = COALESCE(excluded.parent_path, folders.parent_path)`,
      )
      .run(path, level, label, parentPath);
  }

  deleteFolder(path: string): void {
    this.db.prepare('DELETE FROM folders WHERE path=?').run(path);
  }

  rootsFromFolders(): string[] {
    return (
      this.db.prepare("SELECT path FROM folders WHERE level='root' ORDER BY ord, path").all() as { path: string }[]
    ).map((r) => r.path);
  }

  // ---- works 读 ----
  listWorks(
    filter: {
      q?: string;
      artist?: string;
      artistMissing?: boolean;
      status?: string;
      statusMissing?: boolean;
      tag?: number;
      tags?: number[];
      sort?: WorksSort;
      dir?: SortDir;
      limit?: number;
      offset?: number;
    } = {},
  ): WorkRow[] {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push("(COALESCE(manual_title, title) LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')");
      args.push(likeArg(filter.q), likeArg(filter.q));
    }
    if (filter.artistMissing) {
      where.push("(artist IS NULL OR artist = '')");
    } else if (filter.artist) {
      where.push('artist = ?');
      args.push(filter.artist);
    }
    if (filter.statusMissing) {
      where.push("(COALESCE(manual_status, derived_status) IS NULL OR COALESCE(manual_status, derived_status) = '')");
    } else if (filter.status) {
      where.push('COALESCE(manual_status, derived_status) = ?');
      args.push(filter.status);
    }
    // 多选标签取交集：作品必须同时带上所有选中标签
    const tagIds = filter.tags?.length ? filter.tags : filter.tag ? [filter.tag] : [];
    for (const tagId of tagIds) {
      where.push('EXISTS (SELECT 1 FROM work_tags wt WHERE wt.work_id = works.id AND wt.tag_id = ?)');
      args.push(tagId);
    }
    const limit = Math.min(Math.max(filter.limit ?? 500, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    // 默认方向：名称升序，其余降序；用户再次选择同一项时显式传 dir 反向。
    const dir = filter.dir === 'asc' ? 'ASC' : filter.dir === 'desc' ? 'DESC' : filter.sort === 'name' ? 'ASC' : 'DESC';
    const orderBy =
      filter.sort === 'name'
        ? `COALESCE(manual_title, title) COLLATE NOCASE ${dir}, id ${dir}`
        : filter.sort === 'created'
          ? `COALESCE(created_at, updated_at) ${dir}, id ${dir}`
          : filter.sort === 'assets'
            ? `asset_count ${dir}, updated_at ${dir}`
            : `updated_at ${dir}, id ${dir}`;
    const sql = `SELECT ${WORK_COLS} FROM works ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    return this.attachTags(this.db.prepare(sql).all(...args, limit, offset) as WorkRow[]);
  }

  countWorks(
    filter: {
      q?: string;
      artist?: string;
      artistMissing?: boolean;
      status?: string;
      statusMissing?: boolean;
      tag?: number;
      tags?: number[];
    } = {},
  ): number {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push("(COALESCE(manual_title, title) LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')");
      args.push(likeArg(filter.q), likeArg(filter.q));
    }
    if (filter.artistMissing) {
      where.push("(artist IS NULL OR artist = '')");
    } else if (filter.artist) {
      where.push('artist = ?');
      args.push(filter.artist);
    }
    if (filter.statusMissing) {
      where.push("(COALESCE(manual_status, derived_status) IS NULL OR COALESCE(manual_status, derived_status) = '')");
    } else if (filter.status) {
      where.push('COALESCE(manual_status, derived_status) = ?');
      args.push(filter.status);
    }
    const tagIds = filter.tags?.length ? filter.tags : filter.tag ? [filter.tag] : [];
    for (const tagId of tagIds) {
      where.push('EXISTS (SELECT 1 FROM work_tags wt WHERE wt.work_id = works.id AND wt.tag_id = ?)');
      args.push(tagId);
    }
    const sql = `SELECT COUNT(*) c FROM works ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
    return (this.db.prepare(sql).get(...args) as { c: number }).c;
  }

  // ---- 音频库读 ----
  private audioWhere(filter: AudioFilter): { where: string[]; args: (string | number)[] } {
    const where = ["a.role = 'audio'"];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push(
        "(a.base_title LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR COALESCE(w.manual_title, w.title) LIKE ? ESCAPE '\\' OR w.artist LIKE ? ESCAPE '\\')",
      );
      const like = likeArg(filter.q);
      args.push(like, like, like, like);
    }
    if (filter.artistMissing) {
      where.push("(w.artist IS NULL OR w.artist = '')");
    } else if (filter.artist) {
      where.push('w.artist = ?');
      args.push(filter.artist);
    }
    if (filter.statusMissing) {
      where.push("(COALESCE(w.manual_status, w.derived_status) IS NULL OR COALESCE(w.manual_status, w.derived_status) = '')");
    } else if (filter.status) {
      where.push('COALESCE(w.manual_status, w.derived_status) = ?');
      args.push(filter.status);
    }
    const tagIds = filter.tags?.length ? filter.tags : filter.tag ? [filter.tag] : [];
    for (const tagId of tagIds) {
      where.push(
        `(EXISTS (SELECT 1 FROM work_tags wt WHERE wt.work_id = a.work_id AND wt.tag_id = ?)
          OR EXISTS (SELECT 1 FROM asset_tags at WHERE at.asset_path = a.path AND at.tag_id = ?))`,
      );
      args.push(tagId, tagId);
    }
    return { where, args };
  }

  listAudio(filter: AudioFilter = {}): AudioListItem[] {
    const { where, args } = this.audioWhere(filter);
    const dir = filter.dir === 'asc' ? 'ASC' : filter.dir === 'desc' ? 'DESC' : filter.sort === 'name' ? 'ASC' : 'DESC';
    const orderBy =
      filter.sort === 'name'
        ? `a.base_title COLLATE NOCASE ${dir}, a.id ${dir}`
        : filter.sort === 'duration'
          ? `a.duration ${dir}, a.id ${dir}`
          : filter.sort === 'size'
            ? `a.size ${dir}, a.id ${dir}`
            : `a.mtime ${dir}, a.id ${dir}`;
    const limit = Math.min(Math.max(filter.limit ?? 2000, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    const rows = this.db
      .prepare(
        `SELECT a.id, a.work_id, a.asset_root, a.path, a.rel_path, a.ext, a.role, a.stem, a.master, a.version_tag,
                a.base_title, a.size, a.mtime, a.sample_rate, a.bit_depth, a.bitrate, a.duration,
                a.codec, a.channels,
                COALESCE(w.manual_title, w.title) AS work_title,
                w.artist, w.cover_asset_id,
                COALESCE(w.manual_status, w.derived_status) AS work_status
           FROM assets a LEFT JOIN works w ON w.id = a.work_id
          WHERE ${where.join(' AND ')}
          ORDER BY ${orderBy}
          LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset) as Omit<AudioListItem, 'tags' | 'assetTags'>[];
    return this.attachAudioTags(rows);
  }

  countAudio(filter: AudioFilter = {}): number {
    const { where, args } = this.audioWhere(filter);
    const r = this.db
      .prepare(`SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id = a.work_id WHERE ${where.join(' AND ')}`)
      .get(...args) as { c: number };
    return r.c;
  }

  audioStats(): AudioStats {
    const r = this.db
      .prepare(
        `SELECT COUNT(*) count, COALESCE(SUM(duration), 0) duration, COALESCE(SUM(size), 0) size,
                COALESCE(SUM(CASE WHEN duration IS NULL THEN 1 ELSE 0 END), 0) missing
           FROM assets WHERE role = 'audio'`,
      )
      .get() as { count: number; duration: number; size: number; missing: number };
    const artists = this.db
      .prepare(
        `SELECT COUNT(DISTINCT w.artist) c
           FROM assets a JOIN works w ON w.id = a.work_id
          WHERE a.role = 'audio' AND w.artist IS NOT NULL AND w.artist <> ''`,
      )
      .get() as { c: number };
    return { ...r, missing: Number(r.missing), artists: artists.c };
  }

  private attachAudioTags(rows: Omit<AudioListItem, 'tags' | 'assetTags'>[]): AudioListItem[] {
    if (!rows.length) return [];
    const workIds = [...new Set(rows.map((r) => r.work_id).filter((id): id is number => id != null))];
    const workMap = new Map<number, WorkTag[]>();
    if (workIds.length) {
      const tagRows = this.db
        .prepare(
          `SELECT wt.work_id, t.id, t.name, t.category_id
             FROM work_tags wt JOIN tags t ON t.id = wt.tag_id
            WHERE wt.work_id IN (${workIds.map(() => '?').join(',')})
            ORDER BY wt.work_id, wt.rowid`,
        )
        .all(...workIds) as { work_id: number; id: number; name: string; category_id: number | null }[];
      for (const t of tagRows) {
        const list = workMap.get(t.work_id) ?? [];
        list.push({ id: t.id, name: t.name, categoryId: t.category_id });
        workMap.set(t.work_id, list);
      }
    }

    const paths = [...new Set(rows.map((r) => r.path))];
    const assetMap = new Map<string, WorkTag[]>();
    const assetRows = this.db
      .prepare(
        `SELECT at.asset_path, t.id, t.name, t.category_id
           FROM asset_tags at JOIN tags t ON t.id = at.tag_id
          WHERE at.asset_path IN (${paths.map(() => '?').join(',')})
          ORDER BY at.asset_path, at.rowid`,
      )
      .all(...paths) as { asset_path: string; id: number; name: string; category_id: number | null }[];
    for (const t of assetRows) {
      const list = assetMap.get(t.asset_path) ?? [];
      list.push({ id: t.id, name: t.name, categoryId: t.category_id });
      assetMap.set(t.asset_path, list);
    }

    return rows.map((r) => ({
      ...r,
      tags: r.work_id != null ? (workMap.get(r.work_id) ?? []) : [],
      assetTags: assetMap.get(r.path) ?? [],
    }));
  }

  getWork(id: number): (WorkRow & { assets: AssetRow[] }) | null {
    const w = this.db.prepare(`SELECT ${WORK_COLS} FROM works WHERE id=?`).get(id) as WorkRow | undefined;
    if (!w) return null;
    const assets = this.db.prepare('SELECT * FROM assets WHERE work_id=? ORDER BY role, mtime DESC').all(id) as AssetRow[];
    return { ...this.attachTags([w])[0], assets: this.attachAssetTags(assets) };
  }

  workIdByFolder(folderPath: string): number | null {
    const r = this.db.prepare('SELECT id FROM works WHERE work_key=?').get(folderPath) as { id: number } | undefined;
    return r?.id ?? null;
  }

  listWorkFolders(): { id: number; folder_path: string | null; status: string | null }[] {
    return this.db
      .prepare(`SELECT id, work_key AS folder_path, COALESCE(manual_status, derived_status) AS status FROM works`)
      .all() as { id: number; folder_path: string | null; status: string | null }[];
  }

  /** 编辑页的候选值（库里已有的艺人 / 状态去重），不维护配置词典。 */
  workOptions(): { artists: string[]; statuses: string[] } {
    const distinct = (expr: string) =>
      (
        this.db.prepare(`SELECT DISTINCT ${expr} v FROM works WHERE ${expr} IS NOT NULL AND ${expr} <> '' ORDER BY v`).all() as {
          v: string;
        }[]
      ).map((r) => r.v);
    return {
      artists: (this.db.prepare('SELECT name FROM artists ORDER BY name').all() as { name: string }[]).map((r) => r.name),
      statuses: distinct('COALESCE(manual_status, derived_status)'),
    };
  }

  getArtist(id: number): ArtistRow | null {
    return (this.db.prepare('SELECT * FROM artists WHERE id=?').get(id) as ArtistRow | undefined) ?? null;
  }

  artistByName(name: string): ArtistRow | null {
    return (
      (this.db.prepare('SELECT * FROM artists WHERE name=? COLLATE NOCASE').get(name) as ArtistRow | undefined) ?? null
    );
  }

  /** 新增艺人；同名（忽略大小写）返回 null。 */
  createArtist(raw: string): ArtistRow | null {
    const name = raw.trim();
    if (!name || this.artistByName(name)) return null;
    const info = this.db
      .prepare("INSERT INTO artists(name, created_at) VALUES(?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
      .run(name);
    return this.getArtist(Number(info.lastInsertRowid));
  }

  /** 作品保存时使用：存在则返回规范名称，不存在则自动登记。 */
  ensureArtist(raw: string): string | null {
    const name = raw.trim();
    if (!name) return null;
    const found = this.artistByName(name);
    if (found) return found.name;
    return this.createArtist(name)?.name ?? name;
  }

  /** 艺人改名，并同步所有使用旧名的作品。 */
  updateArtist(id: number, raw: string): { item: ArtistRow; updatedWorks: number } | null {
    const name = raw.trim();
    const current = this.getArtist(id);
    if (!name || !current) return null;
    const duplicate = this.artistByName(name);
    if (duplicate && duplicate.id !== id) return null;
    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE artists SET name=? WHERE id=?').run(name, id);
      const info = this.db
        .prepare('UPDATE works SET artist=? WHERE artist=? COLLATE NOCASE')
        .run(name, current.name);
      return Number(info.changes);
    });
    const updatedWorks = tx();
    return { item: this.getArtist(id)!, updatedWorks };
  }

  /** 删除艺人并清空使用它的作品；作品本身不删除。 */
  deleteArtist(id: number): { item: ArtistRow; clearedWorks: number } | null {
    const current = this.getArtist(id);
    if (!current) return null;
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM artists WHERE id=?').run(id);
      const info = this.db.prepare('UPDATE works SET artist=NULL WHERE artist=? COLLATE NOCASE').run(current.name);
      return Number(info.changes);
    });
    const clearedWorks = tx();
    return { item: current, clearedWorks };
  }

  listArtists(): { id: number; name: string; workCount: number; audioCount: number }[] {
    return this.db
      .prepare(
        `SELECT ar.id, ar.name,
                COUNT(DISTINCT w.id) workCount,
                COUNT(a.id) audioCount
           FROM artists ar
           LEFT JOIN works w ON w.artist = ar.name
           LEFT JOIN assets a ON a.work_id = w.id AND a.role = 'audio'
          GROUP BY ar.id
          ORDER BY workCount DESC, ar.name`,
      )
      .all() as { id: number; name: string; workCount: number; audioCount: number }[];
  }

  /** 批量设置/清空一组作品的艺人；新名字会自动登记。 */
  setWorksArtist(ids: number[], raw: string | null): { updated: number; artist: string | null } {
    const artist = raw && raw.trim() ? this.ensureArtist(raw) : null;
    let updated = 0;
    const stamp = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      if (!chunk.length) continue;
      const info = this.db
        .prepare(`UPDATE works SET artist=?, updated_at=${stamp} WHERE id IN (${chunk.map(() => '?').join(',')})`)
        .run(artist, ...chunk);
      updated += Number(info.changes);
    }
    return { updated, artist };
  }

  /**
   * 改作品：title/status 写 manual_*（清空 = 恢复派生值），artist 直接写列。
   * 派生列不会被手填值覆盖，重扫只刷新派生列，因此「改过就丢」的问题不存在。
   */
  updateWork(id: number, patch: WorkPatch): WorkRow | null {    const exists = this.db.prepare('SELECT 1 FROM works WHERE id=?').get(id);
    if (!exists) return null;
    const sets: string[] = [];
    const vals: (string | null)[] = [];
    if ('title' in patch) {
      sets.push('manual_title = ?');
      vals.push(patch.title ?? null);
    }
    if ('status' in patch) {
      sets.push('manual_status = ?');
      vals.push(patch.status ?? null);
    }
    if ('artist' in patch) {
      sets.push('artist = ?');
      vals.push(patch.artist ? this.ensureArtist(patch.artist) : null);
    }
    if (!sets.length) return null;
    sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
    this.db.prepare(`UPDATE works SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    return this.getWork(id);
  }

  /**
   * 手动选封面：记下作品内的相对路径，重扫重建 assets 后再解析成新的 id。
   * assetId 不属于该作品时返回 null（是否图片由 API 层校验）。
   */
  setWorkCover(id: number, assetId: number): (WorkRow & { assets: AssetRow[] }) | null {
    const asset = this.getAsset(assetId);
    if (!asset || asset.work_id !== id) return null;
    const key = asset.rel_path || asset.path;
    this.db
      .prepare(
        `UPDATE works SET cover_asset_id = ?, manual_cover_rel_path = ?,
                          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
      )
      .run(assetId, key, id);
    return this.getWork(id);
  }

  deleteWork(id: number): void {
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM work_tags WHERE work_id=?').run(id);
      this.db.prepare('DELETE FROM assets WHERE work_id=?').run(id);
      this.db.prepare('DELETE FROM works WHERE id=?').run(id);
    });
    tx();
  }

  // ---- 标签：分组 / 标签 / 作品关联 ----
  private attachTags<T extends WorkRow>(works: T[]): T[] {
    if (!works.length) return works;
    const ids = works.map((w) => w.id);
    const rows = this.db
      .prepare(
        `SELECT wt.work_id, t.id, t.name, t.category_id
           FROM work_tags wt JOIN tags t ON t.id = wt.tag_id
          WHERE wt.work_id IN (${ids.map(() => '?').join(',')})
          ORDER BY wt.work_id, wt.rowid`,
      )
      .all(...ids) as { work_id: number; id: number; name: string; category_id: number | null }[];
    const map = new Map<number, WorkTag[]>();
    for (const r of rows) {
      const list = map.get(r.work_id) ?? [];
      list.push({ id: r.id, name: r.name, categoryId: r.category_id });
      map.set(r.work_id, list);
    }
    for (const w of works) w.tags = map.get(w.id) ?? [];
    return works;
  }

  workTags(workId: number): WorkTag[] {
    return this.db
      .prepare(
        `SELECT t.id, t.name, t.category_id categoryId
           FROM work_tags wt JOIN tags t ON t.id = wt.tag_id
          WHERE wt.work_id = ?
          ORDER BY wt.rowid`,
      )
      .all(workId) as WorkTag[];
  }

  assetTags(path: string): WorkTag[] {
    return this.db
      .prepare(
        `SELECT t.id, t.name, t.category_id categoryId
           FROM asset_tags at JOIN tags t ON t.id = at.tag_id
          WHERE at.asset_path = ?
          ORDER BY at.rowid`,
      )
      .all(path) as WorkTag[];
  }

  private attachAssetTags<T extends { path: string; tags?: WorkTag[] }>(rows: T[]): T[] {
    if (!rows.length) return rows;
    const paths = [...new Set(rows.map((r) => r.path))];
    const tagRows = this.db
      .prepare(
        `SELECT at.asset_path, t.id, t.name, t.category_id
           FROM asset_tags at JOIN tags t ON t.id = at.tag_id
          WHERE at.asset_path IN (${paths.map(() => '?').join(',')})
          ORDER BY at.asset_path, at.rowid`,
      )
      .all(...paths) as { asset_path: string; id: number; name: string; category_id: number | null }[];
    const map = new Map<string, WorkTag[]>();
    for (const r of tagRows) {
      const list = map.get(r.asset_path) ?? [];
      list.push({ id: r.id, name: r.name, categoryId: r.category_id });
      map.set(r.asset_path, list);
    }
    for (const r of rows) r.tags = map.get(r.path) ?? [];
    return rows;
  }

  /** 整体替换资产标签；资产不存在返回 null。 */
  setAssetTags(path: string, tagIds: number[]): WorkTag[] | null {
    if (!this.db.prepare('SELECT 1 FROM assets WHERE path=?').get(path)) return null;
    const ids = [...new Set(tagIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!this.tagsExist(ids)) throw new Error('tag not found');
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM asset_tags WHERE asset_path=?').run(path);
      const ins = this.db.prepare('INSERT INTO asset_tags(asset_path, tag_id, created_at) VALUES(?, ?, ?)');
      const now = new Date().toISOString();
      for (const id of ids) ins.run(path, id, now);
    });
    tx();
    return this.assetTags(path);
  }

  listTagCategories(): TagCategory[] {
    const rows = this.db
      .prepare(
        `SELECT c.id, c.name, c.tone, c.sort, COUNT(t.id) count
           FROM tag_categories c LEFT JOIN tags t ON t.category_id = c.id
          GROUP BY c.id ORDER BY c.sort, c.id`,
      )
      .all() as { id: number; name: string; tone: string; sort: number; count: number }[];
    return rows.map((r) => ({ ...r, tone: isTagTone(r.tone) ? r.tone : 'default' }));
  }

  listTags(): Tag[] {
    return this.db
      .prepare(
        `SELECT t.id, t.name, t.category_id categoryId,
                (SELECT COUNT(*) FROM work_tags wt WHERE wt.tag_id = t.id) count,
                (SELECT COUNT(*) FROM asset_tags at WHERE at.tag_id = t.id) assetCount
           FROM tags t
           LEFT JOIN tag_categories c ON c.id = t.category_id
          GROUP BY t.id
          ORDER BY COALESCE(c.sort, 999999), t.name COLLATE NOCASE`,
      )
      .all() as Tag[];
  }

  tagsData(): TagsData {
    return { categories: this.listTagCategories(), tags: this.listTags() };
  }

  categoryExists(id: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM tag_categories WHERE id=?').get(id);
  }

  tagExists(id: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM tags WHERE id=?').get(id);
  }

  tagsExist(ids: number[]): boolean {
    if (!ids.length) return true;
    const rows = this.db.prepare(`SELECT id FROM tags WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as {
      id: number;
    }[];
    return rows.length === new Set(ids).size;
  }

  createTagCategory(name: string, tone: TagTone): TagCategory | null {
    if (this.db.prepare('SELECT 1 FROM tag_categories WHERE name=? COLLATE NOCASE').get(name)) return null;
    const sort = (this.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 v FROM tag_categories').get() as { v: number }).v;
    const r = this.db
      .prepare("INSERT INTO tag_categories(name, tone, sort, created_at) VALUES(?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
      .run(name, tone, sort);
    return this.listTagCategories().find((c) => c.id === Number(r.lastInsertRowid)) ?? null;
  }

  updateTagCategory(id: number, patch: { name?: string; tone?: TagTone; sort?: number }): TagCategory | null {
    const cur = this.db.prepare('SELECT * FROM tag_categories WHERE id=?').get(id) as
      | { id: number; name: string; tone: string; sort: number }
      | undefined;
    if (!cur) return null;
    const name = patch.name ?? cur.name;
    if (name.toLowerCase() !== cur.name.toLowerCase()) {
      const dup = this.db.prepare('SELECT 1 FROM tag_categories WHERE id<>? AND name=? COLLATE NOCASE').get(id, name);
      if (dup) return null;
    }
    const tone = patch.tone ?? (isTagTone(cur.tone) ? cur.tone : 'default');
    const sort = patch.sort ?? cur.sort;
    this.db.prepare('UPDATE tag_categories SET name=?, tone=?, sort=? WHERE id=?').run(name, tone, sort, id);
    return this.listTagCategories().find((c) => c.id === id) ?? null;
  }

  deleteTagCategory(id: number): { movedTags: number } | null {
    if (!this.categoryExists(id)) return null;
    const moved = this.db.prepare('SELECT COUNT(*) c FROM tags WHERE category_id=?').get(id) as { c: number };
    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE tags SET category_id=NULL WHERE category_id=?').run(id);
      this.db.prepare('DELETE FROM tag_categories WHERE id=?').run(id);
    });
    tx();
    return { movedTags: moved.c };
  }

  createTag(name: string, categoryId: number | null): Tag | null {
    if (this.db.prepare('SELECT 1 FROM tags WHERE IFNULL(category_id,0)=? AND name=? COLLATE NOCASE').get(categoryId ?? 0, name)) {
      return null;
    }
    const r = this.db
      .prepare("INSERT INTO tags(name, category_id, created_at) VALUES(?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
      .run(name, categoryId);
    return this.listTags().find((t) => t.id === Number(r.lastInsertRowid)) ?? null;
  }

  updateTag(id: number, patch: { name?: string; categoryId?: number | null }): Tag | null {
    const cur = this.db.prepare('SELECT * FROM tags WHERE id=?').get(id) as
      | { id: number; name: string; category_id: number | null }
      | undefined;
    if (!cur) return null;
    const name = patch.name ?? cur.name;
    const categoryId = patch.categoryId !== undefined ? patch.categoryId : cur.category_id;
    const dup = this.db
      .prepare('SELECT 1 FROM tags WHERE id<>? AND IFNULL(category_id,0)=? AND name=? COLLATE NOCASE')
      .get(id, categoryId ?? 0, name);
    if (dup) return null;
    this.db.prepare('UPDATE tags SET name=?, category_id=? WHERE id=?').run(name, categoryId, id);
    return this.listTags().find((t) => t.id === id) ?? null;
  }

  deleteTag(id: number): boolean {
    const cur = this.db.prepare('SELECT 1 FROM tags WHERE id=?').get(id);
    if (!cur) return false;
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM work_tags WHERE tag_id=?').run(id);
      this.db.prepare('DELETE FROM asset_tags WHERE tag_id=?').run(id);
      this.db.prepare('DELETE FROM tags WHERE id=?').run(id);
    });
    tx();
    return true;
  }

  /** 整体替换作品标签；返回最新标签，作品不存在返回 null。 */
  setWorkTags(workId: number, tagIds: number[]): WorkTag[] | null {
    if (!this.db.prepare('SELECT 1 FROM works WHERE id=?').get(workId)) return null;
    const ids = [...new Set(tagIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!this.tagsExist(ids)) throw new Error('tag not found');
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM work_tags WHERE work_id=?').run(workId);
      const ins = this.db.prepare('INSERT INTO work_tags(work_id, tag_id, created_at) VALUES(?, ?, ?)');
      const now = new Date().toISOString();
      for (const id of ids) ins.run(workId, id, now);
      this.db.prepare("UPDATE works SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(workId);
    });
    tx();
    return this.workTags(workId);
  }

  /**
   * 批量增删作品标签：保留每个作品原有标签，只对 add/remove 指定的标签操作。
   * 全事务执行；返回实际新增/删除的 work-tag 对数。
   */
  setWorksTags(
    workIds: number[],
    addTagIds: number[],
    removeTagIds: number[],
  ): { updated: number; added: number; removed: number } {
    const ids = [...new Set(workIds)].filter((id) => Number.isInteger(id) && id > 0);
    const addIds = [...new Set(addTagIds)].filter((id) => Number.isInteger(id) && id > 0);
    const removeIds = [...new Set(removeTagIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!ids.length) throw new Error('work not found');
    if (!addIds.length && !removeIds.length) throw new Error('no change');
    if (!this.tagsExist(addIds) || !this.tagsExist(removeIds)) throw new Error('tag not found');
    if (addIds.some((id) => removeIds.includes(id))) throw new Error('tag conflict');
    const placeholders = ids.map(() => '?').join(',');
    const existing = this.db.prepare(`SELECT id FROM works WHERE id IN (${placeholders})`).all(...ids) as {
      id: number;
    }[];
    if (existing.length !== ids.length) throw new Error('work not found');

    let added = 0;
    let removed = 0;
    const tx = this.db.transaction(() => {
      const ins = this.db.prepare('INSERT OR IGNORE INTO work_tags(work_id, tag_id, created_at) VALUES(?, ?, ?)');
      const del = this.db.prepare('DELETE FROM work_tags WHERE work_id=? AND tag_id=?');
      const touch = this.db.prepare("UPDATE works SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?");
      const now = new Date().toISOString();
      for (const workId of ids) {
        for (const tagId of addIds) added += ins.run(workId, tagId, now).changes;
        for (const tagId of removeIds) removed += del.run(workId, tagId).changes;
        touch.run(workId);
      }
    });
    tx();
    return { updated: ids.length, added, removed };
  }

  private readTagBackup(): TagsBackup {
    const raw = this.getMeta(TAGS_BACKUP_META);
    if (raw) {
      try {
        const b = JSON.parse(raw) as TagsBackup;
        if (Array.isArray(b.categories) && b.categories.length) return b;
      } catch {
        /* 坏备份回退到常量 */
      }
    }
    return TAGS_BACKUP;
  }

  /** 首次启动播种默认标签分组/标签；只执行一次，用户删掉后不会自动复活。 */
  private seedTags(): void {
    if (!this.getMeta(TAGS_SEED_META)) {
      const tx = this.db.transaction(() => {
        for (const cat of DEFAULT_TAG_CATEGORIES) {
          let row = this.db.prepare('SELECT id, template_key FROM tag_categories WHERE template_key=?').get(cat.key) as
            | { id: number; template_key: string | null }
            | undefined;
          if (!row) row = this.db.prepare('SELECT id, template_key FROM tag_categories WHERE name=? COLLATE NOCASE').get(cat.name) as
            | { id: number; template_key: string | null }
            | undefined;
          let catId: number;
          if (row) {
            catId = row.id;
            if (!row.template_key) this.db.prepare('UPDATE tag_categories SET template_key=? WHERE id=?').run(cat.key, catId);
          } else {
            const r = this.db
              .prepare("INSERT INTO tag_categories(name, tone, sort, template_key, created_at) VALUES(?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
              .run(cat.name, cat.tone, cat.sort, cat.key);
            catId = Number(r.lastInsertRowid);
          }
          for (const name of cat.tags) {
            const key = `${cat.key}:${name}`;
            let tag = this.db.prepare('SELECT id, template_key FROM tags WHERE template_key=?').get(key) as
              | { id: number; template_key: string | null }
              | undefined;
            if (!tag) {
              tag = this.db.prepare('SELECT id, template_key FROM tags WHERE IFNULL(category_id,0)=? AND name=? COLLATE NOCASE').get(catId, name) as
                | { id: number; template_key: string | null }
                | undefined;
            }
            if (tag) {
              if (!tag.template_key) this.db.prepare('UPDATE tags SET template_key=? WHERE id=?').run(key, tag.id);
            } else {
              this.db
                .prepare("INSERT INTO tags(name, category_id, template_key, created_at) VALUES(?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
                .run(name, catId, key);
            }
          }
        }
        this.setMeta(TAGS_SEED_META, String(TAGS_SEED_VERSION));
      });
      tx();
    }
    if (!this.getMeta(TAGS_BACKUP_META)) this.setMeta(TAGS_BACKUP_META, JSON.stringify(TAGS_BACKUP));
  }

  /**
   * 非破坏性恢复默认：只补缺失项、接管同名项，不改用户已有名字/标签分组。
   * 删除标签分组后被移到未分组的默认标签，会回到默认标签分组。
   */
  restoreDefaultTags(): {
    categoriesAdded: number;
    categoriesAdopted: number;
    tagsAdded: number;
    tagsAdopted: number;
    tagsMoved: number;
  } {
    const backup = this.readTagBackup();
    const out = { categoriesAdded: 0, categoriesAdopted: 0, tagsAdded: 0, tagsAdopted: 0, tagsMoved: 0 };
    const tx = this.db.transaction(() => {
      for (const cat of backup.categories) {
        let row = this.db.prepare('SELECT id, template_key FROM tag_categories WHERE template_key=?').get(cat.key) as
          | { id: number; template_key: string | null }
          | undefined;
        if (!row) {
          row = this.db.prepare('SELECT id, template_key FROM tag_categories WHERE name=? COLLATE NOCASE').get(cat.name) as
            | { id: number; template_key: string | null }
            | undefined;
        }
        let catId: number;
        if (row) {
          catId = row.id;
          if (!row.template_key) {
            this.db.prepare('UPDATE tag_categories SET template_key=? WHERE id=?').run(cat.key, catId);
            out.categoriesAdopted++;
          }
        } else {
          const r = this.db
            .prepare("INSERT INTO tag_categories(name, tone, sort, template_key, created_at) VALUES(?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
            .run(cat.name, isTagTone(cat.tone) ? cat.tone : 'default', cat.sort ?? 0, cat.key);
          catId = Number(r.lastInsertRowid);
          out.categoriesAdded++;
        }
        for (const t of cat.tags ?? []) {
          let tag = this.db.prepare('SELECT id, category_id, template_key FROM tags WHERE template_key=?').get(t.key) as
            | { id: number; category_id: number | null; template_key: string | null }
            | undefined;
          if (tag) {
            if (!tag.template_key) {
              this.db.prepare('UPDATE tags SET template_key=? WHERE id=?').run(t.key, tag.id);
              out.tagsAdopted++;
            }
            if (tag.category_id == null) {
              this.db.prepare('UPDATE tags SET category_id=? WHERE id=?').run(catId, tag.id);
              out.tagsMoved++;
            }
            continue;
          }
          tag = this.db
            .prepare('SELECT id, category_id, template_key FROM tags WHERE IFNULL(category_id,0)=? AND name=? COLLATE NOCASE')
            .get(catId, t.name) as { id: number; category_id: number | null; template_key: string | null } | undefined;
          if (tag) {
            if (!tag.template_key) {
              this.db.prepare('UPDATE tags SET template_key=? WHERE id=?').run(t.key, tag.id);
              out.tagsAdopted++;
            }
            continue;
          }
          this.db
            .prepare("INSERT INTO tags(name, category_id, template_key, created_at) VALUES(?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
            .run(t.name, catId, t.key);
          out.tagsAdded++;
        }
      }
    });
    tx();
    return out;
  }

  // ---- assets 读 ----
  getAsset(id: number): AssetRow | null {
    const r = this.db.prepare('SELECT * FROM assets WHERE id=?').get(id) as AssetRow | undefined;
    return r ?? null;
  }

  /** 播放器队列重解析：按 path / 旧 id 找当前 asset，顺带取作品上下文。 */
  resolveAssets(paths: string[], ids: number[]): ResolvedAsset[] {
    const clauses: string[] = [];
    const args: (string | number)[] = [];
    if (paths.length) {
      clauses.push(`a.path IN (${paths.map(() => '?').join(',')})`);
      args.push(...paths);
    }
    if (ids.length) {
      clauses.push(`a.id IN (${ids.map(() => '?').join(',')})`);
      args.push(...ids);
    }
    if (!clauses.length) return [];
    return this.db
      .prepare(
        `SELECT a.id, a.path, a.rel_path, a.base_title, a.duration, a.work_id,
                COALESCE(w.manual_title, w.title) AS work_title, w.artist, w.cover_asset_id
           FROM assets a LEFT JOIN works w ON w.id = a.work_id
          WHERE ${clauses.join(' OR ')}`,
      )
      .all(...args) as ResolvedAsset[];
  }

  getAssetText(id: number): (AssetRow & { work_title: string | null }) | null {
    const r = this.db
      .prepare(
        `SELECT a.*, COALESCE(w.manual_title, w.title) work_title
           FROM assets a LEFT JOIN works w ON w.id = a.work_id WHERE a.id=?`,
      )
      .get(id) as (AssetRow & { work_title: string | null }) | undefined;
    if (!r || r.text_content == null) return null;
    return r;
  }

  listTextAssets(q?: string, limit = 100, offset = 0): TextListItem[] {
    const { where, args } = this.textWhere(q);
    const cols = `SELECT a.id, a.path, a.rel_path, a.base_title, a.ext, a.role, a.size, a.mtime, a.work_id,
                         length(a.text_content) text_len, COALESCE(w.manual_title, w.title) work_title
                  FROM assets a LEFT JOIN works w ON w.id=a.work_id
                  WHERE ${where.join(' AND ')}
                  ORDER BY a.mtime DESC LIMIT ? OFFSET ?`;
    const rows = this.db
      .prepare(cols)
      .all(...args, Math.min(Math.max(limit, 1), 5000), Math.max(offset, 0)) as TextListItem[];
    return this.attachAssetTags(rows);
  }

  countTextAssets(q?: string): number {
    const { where, args } = this.textWhere(q);
    const r = this.db
      .prepare(`SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id=a.work_id WHERE ${where.join(' AND ')}`)
      .get(...args) as { c: number };
    return r.c;
  }

  private textWhere(q?: string): { where: string[]; args: (string | number)[] } {
    const where = ['a.text_content IS NOT NULL'];
    const args: (string | number)[] = [];
    if (q) {
      // 也搜正文：前端搜索框写的是「搜索歌词 / 笔记 / 提示词」，只搜路径会让人以为没结果
      where.push(
        `(a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\'
          OR COALESCE(w.manual_title, w.title) LIKE ? ESCAPE '\\' OR a.text_content LIKE ? ESCAPE '\\')`,
      );
      args.push(likeArg(q), likeArg(q), likeArg(q), likeArg(q));
    }
    return { where, args };
  }

  listAssets(filter: AssetFilter = {}): AssetListItem[] {
    const { where, args } = this.assetWhere(filter);
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    const rows = this.db
      .prepare(
        `SELECT a.id, a.work_id, a.asset_root,
                CASE WHEN a.work_id IS NULL THEN 'asset' ELSE 'work' END AS source,
                a.path, a.rel_path, a.ext, a.role, a.stem, a.master, a.version_tag, a.base_title,
                a.size, a.mtime, a.duration,
                COALESCE(w.manual_title, w.title) AS work_title, w.artist, w.cover_asset_id
           FROM assets a LEFT JOIN works w ON w.id = a.work_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY a.mtime DESC, a.id DESC
          LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset) as AssetListItem[];
    return this.attachAssetTags(rows);
  }

  countAssets(filter: AssetFilter = {}): number {
    const { where, args } = this.assetWhere(filter);
    const r = this.db
      .prepare(`SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id = a.work_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`)
      .get(...args) as { c: number };
    return r.c;
  }

  private assetWhere(filter: AssetFilter): { where: string[]; args: (string | number)[] } {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push(
        `(a.path LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\'
          OR COALESCE(w.manual_title, w.title) LIKE ? ESCAPE '\\')`,
      );
      const like = likeArg(filter.q);
      args.push(like, like, like, like);
    }
    if (filter.role) {
      where.push('a.role = ?');
      args.push(filter.role);
    }
    if (filter.source === 'asset') where.push('a.work_id IS NULL');
    else if (filter.source === 'work') where.push('a.work_id IS NOT NULL');
    if (filter.root) {
      where.push('a.asset_root = ?');
      args.push(filter.root);
    }
    for (const tagId of filter.tagIds ?? []) {
      where.push('EXISTS (SELECT 1 FROM asset_tags at WHERE at.asset_path = a.path AND at.tag_id = ?)');
      args.push(tagId);
    }
    return { where, args };
  }

  listAssetRoots(): { path: string; count: number }[] {
    return this.db
      .prepare(
        `SELECT asset_root AS path, COUNT(*) count
           FROM assets
          WHERE asset_root IS NOT NULL
          GROUP BY asset_root
          ORDER BY asset_root`,
      )
      .all() as { path: string; count: number }[];
  }

  search(q: string, limit = 100): { works: WorkRow[]; textHits: TextHit[] } {
    const like = likeArg(q);
    const works = this.attachTags(
      this.db
        .prepare(
          `SELECT ${WORK_COLS} FROM works
           WHERE COALESCE(manual_title, title) LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\'
           ORDER BY updated_at DESC LIMIT ?`,
        )
        .all(like, like, limit) as WorkRow[],
    );
    const textHits = this.db
      .prepare(
        `SELECT a.id, a.path, COALESCE(w.manual_title, w.title) work_title, w.artist artist, a.role,
                substr(a.text_content, max(1, instr(a.text_content, ?) - 40), 140) snippet
         FROM assets a LEFT JOIN works w ON w.id = a.work_id
         WHERE a.text_content IS NOT NULL AND (a.text_content LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\')
         LIMIT ?`,
      )
      .all(q, like, like, like, limit) as TextHit[];
    return { works, textHits };
  }

  /** 音频元数据缓存：热路径（启动对账）直接复用，不重读文件头。 */
  audioMetaByPath(): Map<string, { size: number; mtime: number; meta: Record<string, number | string | undefined> }> {
    const rows = this.db
      .prepare(
        `SELECT path, size, mtime, sample_rate, bit_depth, bitrate, duration, codec, channels
           FROM assets WHERE role = 'audio'`,
      )
      .all() as {
      path: string;
      size: number;
      mtime: number;
      sample_rate: number | null;
      bit_depth: number | null;
      bitrate: number | null;
      duration: number | null;
      codec: string | null;
      channels: number | null;
    }[];
    const cache = new Map<string, { size: number; mtime: number; meta: Record<string, number | string | undefined> }>();
    for (const r of rows) {
      const hasMeta =
        r.duration != null || r.sample_rate != null || r.bit_depth != null || r.bitrate != null || r.codec != null || r.channels != null;
      if (!hasMeta) continue;
      cache.set(r.path, {
        size: r.size,
        mtime: r.mtime,
        meta: {
          duration: r.duration ?? undefined,
          sampleRate: r.sample_rate ?? undefined,
          bitDepth: r.bit_depth ?? undefined,
          bitrate: r.bitrate ?? undefined,
          codec: r.codec ?? undefined,
          channels: r.channels ?? undefined,
        },
      });
    }
    return cache;
  }

  // ---- 统计 / 自检 ----
  stats(): { works: number; assets: number; artists: number; textAssets: number; lastScan: string | null } {
    const c = (sql: string) => (this.db.prepare(sql).get() as { c: number }).c;
    return {
      works: c('SELECT COUNT(*) c FROM works'),
      assets: c('SELECT COUNT(*) c FROM assets'),
      artists: c("SELECT COUNT(DISTINCT artist) c FROM works WHERE artist IS NOT NULL AND artist <> ''"),
      textAssets: c('SELECT COUNT(*) c FROM assets WHERE text_content IS NOT NULL'),
      lastScan: this.getMeta('last_scan'),
    };
  }

  integrityCheck(): string {
    try {
      const rows = this.db.pragma('integrity_check') as { integrity_check: string }[];
      return rows?.[0]?.integrity_check ?? 'unknown';
    } catch {
      return 'unavailable';
    }
  }

  countOrphanAssets(): number {
    const r = this.db
      .prepare('SELECT COUNT(*) c FROM assets WHERE work_id IS NULL AND asset_root IS NULL')
      .get() as { c: number };
    return r.c;
  }

  countAudioWithoutMeta(): { total: number; missing: number } {
    const r = this.db
      .prepare("SELECT COUNT(*) total, SUM(CASE WHEN duration IS NULL THEN 1 ELSE 0 END) missing FROM assets WHERE role='audio'")
      .get() as { total: number; missing: number | null };
    return { total: r.total, missing: Number(r.missing ?? 0) };
  }

  countImageAssets(): number {
    const r = this.db
      .prepare("SELECT COUNT(*) c FROM assets a JOIN ext_types e ON e.ext=a.ext WHERE e.role='image'")
      .get() as { c: number };
    return r.c;
  }

  listImageAssets(afterId = 0, limit = 200): { id: number; path: string; mtime: number; ext: string }[] {
    return this.db
      .prepare(
        `SELECT a.id, a.path, a.mtime, a.ext
           FROM assets a JOIN ext_types e ON e.ext=a.ext
          WHERE e.role='image' AND a.id > ?
          ORDER BY a.id LIMIT ?`,
      )
      .all(afterId, limit) as { id: number; path: string; mtime: number; ext: string }[];
  }

  // ---- 扩展名类型字典（ext_types） ----
  private extCache: Map<string, ExtType> | null = null;

  listExtTypes(): ExtType[] {
    return this.db.prepare('SELECT * FROM ext_types ORDER BY ext').all() as ExtType[];
  }

  extTypeMap(): Map<string, ExtType> {
    if (!this.extCache) {
      const m = new Map<string, ExtType>();
      for (const t of this.listExtTypes()) m.set(t.ext, t);
      this.extCache = m;
    }
    return this.extCache;
  }

  private invalidateExtCache(): void {
    this.extCache = null;
  }

  seedExtTypes(): number {
    const ins = this.db.prepare(
      `INSERT OR IGNORE INTO ext_types(ext, role, label, enabled, playable, editable, mime, icon, source)
       VALUES(@ext, @role, @label, @enabled, @playable, @editable, @mime, @icon, 'builtin')`,
    );
    const tx = this.db.transaction((rows: ExtType[]) => {
      for (const row of rows) ins.run(row);
    });
    const before = (this.db.prepare('SELECT COUNT(*) c FROM ext_types').get() as { c: number }).c;
    tx(
      DEFAULT_EXT_TYPES.map((t) => ({
        ext: normalizeExt(t.ext),
        role: t.role,
        label: null,
        enabled: t.enabled,
        playable: t.playable,
        editable: t.editable,
        mime: t.mime ?? null,
        icon: t.icon ?? null,
        source: 'builtin',
      })),
    );
    const after = (this.db.prepare('SELECT COUNT(*) c FROM ext_types').get() as { c: number }).c;
    this.invalidateExtCache();
    return after - before;
  }

  setExtType(
    ext: string,
    patch: {
      role?: AssetRole;
      label?: string | null;
      enabled?: number;
      playable?: number;
      editable?: number;
      mime?: string | null;
      source?: string;
    },
  ): ExtType {
    const e = normalizeExt(ext);
    const cur = this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(e) as ExtType | undefined;
    const next: ExtType = {
      ext: e,
      role: patch.role ?? cur?.role ?? DEFAULT_EXT_MAP.get(e)?.role ?? 'other',
      label: patch.label ?? cur?.label ?? null,
      enabled: patch.enabled ?? cur?.enabled ?? 1,
      playable: patch.playable ?? cur?.playable ?? (DEFAULT_EXT_MAP.get(e)?.playable ? 1 : 0),
      editable: patch.editable ?? cur?.editable ?? (DEFAULT_EXT_MAP.get(e)?.editable ? 1 : 0),
      mime: patch.mime ?? cur?.mime ?? DEFAULT_EXT_MAP.get(e)?.mime ?? null,
      icon: cur?.icon ?? null,
      source: patch.source ?? 'user',
    };
    this.db
      .prepare(
        `INSERT INTO ext_types(ext, role, label, enabled, playable, editable, mime, icon, source)
         VALUES(@ext, @role, @label, @enabled, @playable, @editable, @mime, @icon, @source)
         ON CONFLICT(ext) DO UPDATE SET role=excluded.role, label=excluded.label, enabled=excluded.enabled,
           playable=excluded.playable, editable=excluded.editable, mime=excluded.mime, source=excluded.source`,
      )
      .run(next);
    this.invalidateExtCache();
    return this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(e) as ExtType;
  }

  deleteExtType(ext: string): void {
    this.db.prepare("DELETE FROM ext_types WHERE ext=? AND source='user'").run(normalizeExt(ext));
    this.invalidateExtCache();
  }

  /** 把用户改过的扩展名恢复成内置定义（删掉用户行，重新 seed）。 */
  resetExtType(ext: string): ExtType | null {
    this.deleteExtType(ext);
    this.seedExtTypes();
    return (this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(normalizeExt(ext)) as ExtType | undefined) ?? null;
  }

  extStats(): Map<string, { fileCount: number; bytes: number }> {
    const rows = this.db
      .prepare('SELECT ext, COUNT(*) file_count, COALESCE(SUM(size), 0) bytes FROM assets GROUP BY ext')
      .all() as { ext: string; file_count: number; bytes: number }[];
    const m = new Map<string, { fileCount: number; bytes: number }>();
    for (const r of rows) m.set(r.ext, { fileCount: r.file_count, bytes: r.bytes });
    return m;
  }

  discoveredExts(): { ext: string; fileCount: number; bytes: number }[] {
    return this.db
      .prepare(
        `SELECT a.ext ext, COUNT(*) AS fileCount, COALESCE(SUM(a.size), 0) AS bytes
         FROM assets a LEFT JOIN ext_types t ON t.ext = a.ext
         WHERE t.ext IS NULL
         GROUP BY a.ext ORDER BY fileCount DESC`,
      )
      .all() as { ext: string; fileCount: number; bytes: number }[];
  }

  mimeFor(ext: string): string | null {
    const e = normalizeExt(ext);
    return this.extTypeMap().get(e)?.mime ?? DEFAULT_EXT_MAP.get(e)?.mime ?? null;
  }
}
