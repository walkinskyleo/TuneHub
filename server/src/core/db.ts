import Database from 'better-sqlite3';
import { DEFAULT_EXT_MAP, DEFAULT_EXT_TYPES, normalizeExt } from './filetypes.js';
import type { ExtType } from './filetypes.js';
import type { AudioMeta, FolderLevel, FolderMark, IngestWork } from './types.js';

export interface WorkRow {
  id: number;
  artist: string | null;
  title: string;
  status: string | null;
  /** 发布/分发平台（自由文本，用户填） */
  platform: string | null;
  work_key: string;
  folder_path: string | null;
  asset_count: number;
  cover_asset_id: number | null;
  total_duration: number | null;
  updated_at: string;
  /** 用户手动改过的字段（字段名 → 值），重扫时用来保护这些列不被覆盖 */
  overrides: string | null;
}

/** 允许用户手改的字段 */
export const EDITABLE_WORK_FIELDS = ['title', 'artist', 'status', 'platform'] as const;
export type EditableWorkField = (typeof EDITABLE_WORK_FIELDS)[number];
export type WorkPatch = Partial<Record<EditableWorkField, string | null>>;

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
}

/**
 * LIKE 的匹配参数：转义掉 % 和 _（SQL 里配合 `ESCAPE '\'`），
 * 否则用户搜一个 `%` 或 `_` 就会变成通配符、把整库都捞回来。
 */
function likeArg(s: string): string {
  return `%${s.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
}

/** overrides 列存的是 JSON 对象（字段名 → 用户填的值），解析失败就当没有。 */
function parseOverrides(raw: string | null): WorkPatch {
  if (!raw) return {};
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const patch: WorkPatch = {};
    for (const f of EDITABLE_WORK_FIELDS) {
      const v = o[f];
      if (typeof v === 'string' || v === null) patch[f] = v;
    }
    return patch;
  } catch {
    return {};
  }
}

export class Store {
  readonly db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS artists (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL);
      CREATE TABLE IF NOT EXISTS works (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        artist TEXT, title TEXT NOT NULL, status TEXT, platform TEXT, overrides TEXT,
        work_key TEXT UNIQUE NOT NULL,
        folder_path TEXT,
        asset_count INTEGER DEFAULT 0, cover_asset_id INTEGER, total_duration REAL,
        updated_at TEXT
      );
      CREATE TABLE IF NOT EXISTS assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        work_id INTEGER, path TEXT NOT NULL, rel_path TEXT, ext TEXT, role TEXT,
        stem INTEGER DEFAULT 0, master INTEGER DEFAULT 0, version_tag TEXT, base_title TEXT,
        size INTEGER, mtime INTEGER,
        sample_rate INTEGER, bit_depth INTEGER, bitrate INTEGER, duration REAL, codec TEXT, channels INTEGER,
        text_content TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_assets_work ON assets(work_id);
      CREATE INDEX IF NOT EXISTS idx_works_status ON works(status);
      CREATE INDEX IF NOT EXISTS idx_works_artist ON works(artist);
      CREATE INDEX IF NOT EXISTS idx_assets_role ON assets(role);
      CREATE TABLE IF NOT EXISTS folders (
        path TEXT PRIMARY KEY, level TEXT NOT NULL, label TEXT,
        parent_path TEXT, ord INTEGER DEFAULT 0, updated_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_folders_level ON folders(level);
      CREATE TABLE IF NOT EXISTS ext_types (
        ext TEXT PRIMARY KEY, role TEXT NOT NULL DEFAULT 'other', label TEXT, mime TEXT,
        enabled INTEGER NOT NULL DEFAULT 1, playable INTEGER NOT NULL DEFAULT 0, editable INTEGER NOT NULL DEFAULT 0,
        icon TEXT, source TEXT NOT NULL DEFAULT 'builtin', created_at TEXT, updated_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_assets_ext ON assets(ext);
    `);
    // 旧库升级：works 增加 folder_path 列（已存在则忽略）
    try {
      this.db.exec('ALTER TABLE works ADD COLUMN folder_path TEXT');
    } catch {
      /* 列已存在 */
    }
    // 旧库升级：platform（发布平台，用户填）与 overrides（用户改过的字段，重扫时保护）
    try {
      this.db.exec('ALTER TABLE works ADD COLUMN platform TEXT');
    } catch {
      /* 列已存在 */
    }
    try {
      this.db.exec('ALTER TABLE works ADD COLUMN overrides TEXT');
    } catch {
      /* 列已存在 */
    }
  }

  setMeta(key: string, value: string) {
    this.db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
  }
  getMeta(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as { value: string } | undefined;
    return r?.value ?? null;
  }

  // ---- 文件夹层级标记（不受 rebuild 清空） ----
  listFolders(): FolderMark[] {
    return this.db
      .prepare('SELECT path, level, label, parent_path parentPath, ord FROM folders ORDER BY path')
      .all() as FolderMark[];
  }

  folderMap(): Record<string, FolderLevel> {
    const out: Record<string, FolderLevel> = {};
    for (const f of this.listFolders()) out[f.path] = f.level;
    return out;
  }

  setFolder(level: FolderLevel, path: string, label: string | null = null, parentPath: string | null = null) {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO folders(path, level, label, parent_path, ord, updated_at)
         VALUES(@path, @level, @label, @parentPath, 0, @now)
         ON CONFLICT(path) DO UPDATE SET level=excluded.level, label=COALESCE(excluded.label, folders.label), updated_at=excluded.updated_at`,
      )
      .run({ path, level, label, parentPath, now });
  }

  deleteFolder(path: string) {
    this.db.prepare('DELETE FROM folders WHERE path=?').run(path);
  }

  /** 资料库目录：folders 表里 level='root' 的标记（唯一真相源） */
  rootsFromFolders(): string[] {
    const rows = this.db
      .prepare("SELECT path FROM folders WHERE level='root' ORDER BY ord, path")
      .all() as { path: string }[];
    return rows.map((r) => r.path);
  }

  workIdByFolder(folderPath: string): number | null {
    const r = this.db.prepare('SELECT id FROM works WHERE folder_path=?').get(folderPath) as
      | { id: number }
      | undefined;
    return r?.id ?? null;
  }

  /** 给某个作品写资产行，返回统计值（资产数 / 封面 / 总时长）。 */
  private insertAssets(workId: number, files: IngestWork['files']) {
    const insAsset = this.db.prepare(
      `INSERT INTO assets(work_id,path,rel_path,ext,role,stem,master,version_tag,base_title,size,mtime,sample_rate,bit_depth,bitrate,duration,codec,channels,text_content)
       VALUES(@work_id,@path,@rel_path,@ext,@role,@stem,@master,@version_tag,@base_title,@size,@mtime,@sample_rate,@bit_depth,@bitrate,@duration,@codec,@channels,@text_content)`,
    );
    let coverAssetId: number | null = null;
    let totalDuration = 0;
    for (const f of files) {
      const r = insAsset.run({
        work_id: workId,
        path: f.path,
        rel_path: f.rel,
        ext: f.ext,
        role: f.role,
        stem: f.stem ? 1 : 0,
        master: f.master ? 1 : 0,
        version_tag: f.versionTag,
        base_title: f.baseTitle,
        size: f.size,
        mtime: Math.round(f.mtime),
        sample_rate: f.meta?.sampleRate ?? null,
        bit_depth: f.meta?.bitDepth ?? null,
        bitrate: f.meta?.bitrate ?? null,
        duration: f.meta?.duration ?? null,
        codec: f.meta?.codec ?? null,
        channels: f.meta?.channels ?? null,
        text_content: f.textContent ?? null,
      });
      const assetId = Number(r.lastInsertRowid);
      if (coverAssetId === null && f.role === 'cover') coverAssetId = assetId;
      if (f.meta?.duration) totalDuration += f.meta.duration;
    }
    return { count: files.length, coverAssetId, totalDuration: totalDuration || null };
  }

  /** 插入一个作品及其资产（不清理其它作品）。overrides 里的字段优先于扫描值。 */
  private insertOne(w: IngestWork, overrides: WorkPatch = {}) {
    const o = overrides;
    const insWork = this.db.prepare(
      'INSERT INTO works(artist,title,status,platform,overrides,work_key,folder_path,updated_at) VALUES(?,?,?,?,?,?,?,?)',
    );
    const insArtist = this.db.prepare('INSERT OR IGNORE INTO artists(name) VALUES(?)');
    const updWork = this.db.prepare('UPDATE works SET asset_count=?, cover_asset_id=?, total_duration=? WHERE id=?');

    const artist = o.artist !== undefined ? o.artist : w.artist;
    const info = insWork.run(
      artist,
      o.title !== undefined ? o.title : w.title,
      o.status !== undefined ? o.status : w.status,
      o.platform ?? null,
      Object.keys(o).length ? JSON.stringify(o) : null,
      w.workKey,
      w.folderPath ?? null,
      new Date().toISOString(),
    );
    const workId = Number(info.lastInsertRowid);
    if (artist) insArtist.run(artist);
    const s = this.insertAssets(workId, w.files);
    updWork.run(s.count, s.coverAssetId, s.totalDuration, workId);
  }

  /** 全量重建：清空后重写。用户手改过的字段按目录路径带过来。 */
  rebuild(works: IngestWork[]) {
    const tx = this.db.transaction((ws: IngestWork[]) => {
      const saved = new Map<string, WorkPatch>();
      for (const r of this.db.prepare('SELECT folder_path, overrides FROM works WHERE overrides IS NOT NULL').all() as {
        folder_path: string | null;
        overrides: string | null;
      }[]) {
        if (r.folder_path) saved.set(r.folder_path, parseOverrides(r.overrides));
      }
      this.db.prepare('DELETE FROM assets').run();
      this.db.prepare('DELETE FROM works').run();
      this.db.prepare('DELETE FROM artists').run();
      for (const w of ws) this.insertOne(w, (w.folderPath && saved.get(w.folderPath)) || {});
    });
    tx(works);
  }

  deleteWork(id: number) {
    this.db.prepare('DELETE FROM assets WHERE work_id=?').run(id);
    this.db.prepare('DELETE FROM works WHERE id=?').run(id);
  }

  deleteWorkByFolder(folderPath: string): boolean {
    const id = this.workIdByFolder(folderPath);
    if (id == null) return false;
    this.deleteWork(id);
    return true;
  }

  /**
   * 增量：用磁盘现状刷新某个目录对应的作品，不动其它作品。
   *
   * 两件事必须保住：
   * - **用户手改过的字段（`overrides`）**：否则每天扫一次，用户填的艺人/状态就被目录名覆盖回去；
   * - **作品 id**：原地更新而不是删了重插，否则详情页 URL、播放队列里的引用全都会失效。
   */
  replaceWork(w: IngestWork) {
    const tx = this.db.transaction(() => {
      const existing = w.folderPath
        ? (this.db.prepare('SELECT id, overrides FROM works WHERE folder_path=?').get(w.folderPath) as
            | { id: number; overrides: string | null }
            | undefined)
        : undefined;
      if (!existing) {
        this.insertOne(w);
        return;
      }
      const o = parseOverrides(existing.overrides);
      const artist = o.artist !== undefined ? o.artist : w.artist;
      this.db.prepare('DELETE FROM assets WHERE work_id=?').run(existing.id);
      this.db
        .prepare(
          'UPDATE works SET artist=?, title=?, status=?, platform=?, work_key=?, updated_at=? WHERE id=?',
        )
        .run(
          artist,
          o.title !== undefined ? o.title : w.title,
          o.status !== undefined ? o.status : w.status,
          o.platform ?? null,
          w.workKey,
          new Date().toISOString(),
          existing.id,
        );
      const s = this.insertAssets(existing.id, w.files);
      this.db
        .prepare('UPDATE works SET asset_count=?, cover_asset_id=?, total_duration=? WHERE id=?')
        .run(s.count, s.coverAssetId, s.totalDuration, existing.id);
      if (artist) this.db.prepare('INSERT OR IGNORE INTO artists(name) VALUES(?)').run(artist);
    });
    tx();
  }

  /** 用户改作品：写回列，并记住「这些字段是用户填的」，重扫不覆盖。 */
  updateWork(id: number, patch: WorkPatch): WorkRow | null {
    const row = this.db.prepare('SELECT * FROM works WHERE id=?').get(id) as WorkRow | undefined;
    if (!row) return null;
    const overrides = parseOverrides(row.overrides);
    const sets: string[] = [];
    const args: (string | number | null)[] = [];
    for (const f of EDITABLE_WORK_FIELDS) {
      if (!(f in patch)) continue;
      const v = patch[f] ?? null;
      overrides[f] = v;
      sets.push(`${f} = ?`);
      args.push(v);
    }
    if (!sets.length) return row;
    sets.push('overrides = ?', 'updated_at = ?');
    args.push(JSON.stringify(overrides), new Date().toISOString());
    this.db.prepare(`UPDATE works SET ${sets.join(', ')} WHERE id=?`).run(...args, id);
    // 艺人变了就同步 artists 表（作品列表的艺人下拉依赖它）
    this.db.prepare('INSERT OR IGNORE INTO artists(name) SELECT artist FROM works WHERE id=? AND artist IS NOT NULL').run(id);
    this.pruneArtists();
    return this.db.prepare('SELECT * FROM works WHERE id=?').get(id) as WorkRow;
  }

  /** 作品编辑页的候选值：库里已经出现过的艺人 / 状态 / 平台。 */
  workOptions(): { artists: string[]; statuses: string[]; platforms: string[] } {
    const distinct = (col: string) =>
      (this.db.prepare(`SELECT DISTINCT ${col} v FROM works WHERE ${col} IS NOT NULL AND ${col} <> '' ORDER BY v`).all() as { v: string }[]).map(
        (r) => r.v,
      );
    return { artists: distinct('artist'), statuses: distinct('status'), platforms: distinct('platform') };
  }

  /** 已有作品的目录 → id + 当前状态（增量扫描用来判断「分类变了」） */
  listWorkFolders(): { id: number; folder_path: string | null; status: string | null }[] {
    return this.db.prepare('SELECT id, folder_path, status FROM works').all() as {
      id: number;
      folder_path: string | null;
      status: string | null;
    }[];
  }

  /**
   * 已入库音频的元数据（key = 绝对路径）。
   *
   * 全量重建曾经把每个音频都重新打开读元数据：库里 13.2GB 的 WAV 母带要读几十秒，
   * 而读回来的数字（采样率/位深/码率/时长/编码/声道）本来就存在 assets 表里。
   * 用 path + size + mtime 判定文件没变就直接复用，全量重建从「读 13GB」变成「查一次表」。
   */
  audioMetaByPath(): Map<string, { size: number; mtime: number; meta: AudioMeta }> {
    const rows = this.db
      .prepare(
        `SELECT path, size, mtime, duration, sample_rate, bit_depth, bitrate, codec, channels
           FROM assets WHERE role = 'audio'`,
      )
      .all() as {
      path: string;
      size: number;
      mtime: number;
      duration: number | null;
      sample_rate: number | null;
      bit_depth: number | null;
      bitrate: number | null;
      codec: string | null;
      channels: number | null;
    }[];
    const out = new Map<string, { size: number; mtime: number; meta: AudioMeta }>();
    for (const r of rows) {
      // 上次没读出元数据的（全 null）不参与复用，否则这个文件永远补不上
      if (r.duration == null && r.sample_rate == null && r.bitrate == null) continue;
      out.set(r.path, {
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
    return out;
  }

  /** 清掉已无作品引用的音乐人，保持 artists 与 works 一致。 */
  pruneArtists() {
    this.db.prepare('DELETE FROM artists WHERE name NOT IN (SELECT DISTINCT artist FROM works WHERE artist IS NOT NULL)').run();
  }

  listWorks(filter: { q?: string; artist?: string; status?: string; platform?: string; limit?: number; offset?: number }): WorkRow[] {
    const conds: string[] = [];
    const args: (string | number)[] = [];
    if (filter.artist) { conds.push('artist = ?'); args.push(filter.artist); }
    if (filter.status) { conds.push('status = ?'); args.push(filter.status); }
    if (filter.platform) { conds.push('platform = ?'); args.push(filter.platform); }
    if (filter.q) { conds.push("(title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')"); args.push(likeArg(filter.q), likeArg(filter.q)); }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const limit = filter.limit ?? 500;
    const offset = filter.offset ?? 0;
    return this.db.prepare(`SELECT * FROM works ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`).all(...args, limit, offset) as WorkRow[];
  }

  countWorks(filter: { q?: string; artist?: string; status?: string; platform?: string }): number {
    const conds: string[] = [];
    const args: (string | number)[] = [];
    if (filter.artist) { conds.push('artist = ?'); args.push(filter.artist); }
    if (filter.status) { conds.push('status = ?'); args.push(filter.status); }
    if (filter.platform) { conds.push('platform = ?'); args.push(filter.platform); }
    if (filter.q) { conds.push("(title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')"); args.push(likeArg(filter.q), likeArg(filter.q)); }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const r = this.db.prepare(`SELECT COUNT(*) c FROM works ${where}`).get(...args) as { c: number };
    return r.c;
  }

  getWork(id: number): (WorkRow & { assets: AssetRow[] }) | null {
    const w = this.db.prepare('SELECT * FROM works WHERE id=?').get(id) as WorkRow | undefined;
    if (!w) return null;
    const assets = this.db.prepare('SELECT * FROM assets WHERE work_id=? ORDER BY role, mtime DESC').all(id) as AssetRow[];
    return { ...w, assets };
  }

  listArtists(): { name: string; count: number }[] {
    return this.db.prepare('SELECT artist name, COUNT(*) count FROM works WHERE artist IS NOT NULL GROUP BY artist ORDER BY count DESC').all() as { name: string; count: number }[];
  }

  search(q: string, limit = 100): { works: WorkRow[]; textHits: TextHit[] } {
    const like = likeArg(q);
    const works = this.db.prepare("SELECT * FROM works WHERE title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT ?").all(like, like, limit) as WorkRow[];
    const textHits = this.db.prepare(
      `SELECT a.id, a.path, w.title work_title, w.artist artist, a.role,
              substr(a.text_content, max(1, instr(a.text_content, ?) - 40), 140) snippet
       FROM assets a LEFT JOIN works w ON w.id = a.work_id
       WHERE a.text_content IS NOT NULL AND (a.text_content LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\')
       LIMIT ?`,
    ).all(q, like, like, like, limit) as TextHit[];
    return { works, textHits };
  }

  getAsset(id: number): AssetRow | null {
    const r = this.db.prepare('SELECT * FROM assets WHERE id=?').get(id);
    return (r as AssetRow) ?? null;
  }

  getAssetText(id: number): (AssetRow & { work_title: string | null }) | null {
    const r = this.db.prepare('SELECT a.*, w.title work_title FROM assets a LEFT JOIN works w ON w.id=a.work_id WHERE a.id=?').get(id);
    return (r as (AssetRow & { work_title: string | null })) ?? null;
  }

  /**
   * 文本资产列表：**不返回正文**。原来 `SELECT a.*` 会把 text_content 一起带出来，
   * 500 条就是 800KB 起步（长歌词/剧本能到几 MB），而列表页只用得到标题、
   * 作品、角色、大小 —— 正文由 /api/text/:id 按需取。
   */
  listTextAssets(q?: string): TextListItem[] {
    const cols = `SELECT a.id, a.path, a.rel_path, a.base_title, a.ext, a.role, a.size, a.mtime, a.work_id,
                         length(a.text_content) text_len, w.title work_title
                  FROM assets a LEFT JOIN works w ON w.id=a.work_id
                  WHERE a.text_content IS NOT NULL`;
    if (q) {
      // 也搜正文：前端搜索框写的是「搜索歌词 / 笔记 / 提示词」，只搜路径会让人以为没结果
      return this.db.prepare(
        `${cols}
           AND (a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\'
                OR w.title LIKE ? ESCAPE '\\' OR a.text_content LIKE ? ESCAPE '\\')
         ORDER BY a.mtime DESC LIMIT 500`,
      ).all(likeArg(q), likeArg(q), likeArg(q), likeArg(q)) as TextListItem[];
    }
    return this.db.prepare(`${cols} ORDER BY a.mtime DESC LIMIT 500`).all() as TextListItem[];
  }

  stats(): { works: number; assets: number; artists: number; textAssets: number; lastScan: string | null } {
    const c = (sql: string) => (this.db.prepare(sql).get() as { c: number }).c;
    return {
      works: c('SELECT COUNT(*) c FROM works'),
      assets: c('SELECT COUNT(*) c FROM assets'),
      artists: c('SELECT COUNT(*) c FROM artists'),
      textAssets: c('SELECT COUNT(*) c FROM assets WHERE text_content IS NOT NULL'),
      lastScan: this.getMeta('last_scan'),
    };
  }

  // ---- 自检 / 运行任务用查询（只读） ----
  integrityCheck(): string {
    try {
      const rows = this.db.pragma('integrity_check') as { integrity_check: string }[];
      return rows?.[0]?.integrity_check ?? 'unknown';
    } catch {
      return 'unavailable';
    }
  }

  /** 没有任何作品引用的资产（正常应为 0） */
  countOrphanAssets(): number {
    const r = this.db
      .prepare('SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id=a.work_id WHERE w.id IS NULL')
      .get() as { c: number };
    return r.c;
  }

  /** 音频资产总数 / 其中读不到时长（元数据缺口） */
  countAudioWithoutMeta(): { total: number; missing: number } {
    const r = this.db
      .prepare("SELECT COUNT(*) total, SUM(CASE WHEN duration IS NULL THEN 1 ELSE 0 END) missing FROM assets WHERE role='audio'")
      .get() as { total: number; missing: number | null };
    return { total: r.total, missing: Number(r.missing ?? 0) };
  }

  /**
   * 缩略图预热用：多少张图片资产。
   * 走 ext_types.role='image' 判类型，而不是在 SQL 里再抄一份扩展名列表。
   */
  countImageAssets(): number {
    const r = this.db
      .prepare("SELECT COUNT(*) c FROM assets a JOIN ext_types e ON e.ext=a.ext WHERE e.role='image'")
      .get() as { c: number };
    return r.c;
  }

  /** 缩略图预热用：按 id 顺序分页取图片资产（只给预热要用的四列，不带正文） */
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
    return this.db
      .prepare('SELECT ext, role, label, mime, enabled, playable, editable, icon, source FROM ext_types ORDER BY ext')
      .all() as ExtType[];
  }

  /** 扫描热路径用：一次读全表进内存，写操作后失效 */
  extTypeMap(): Map<string, ExtType> {
    if (!this.extCache) {
      const m = new Map<string, ExtType>();
      for (const r of this.listExtTypes()) m.set(r.ext, r);
      this.extCache = m;
    }
    return this.extCache;
  }

  private invalidateExtCache() {
    this.extCache = null;
  }

  /** 写入内置种子（幂等，绝不覆盖用户已改的行） */
  seedExtTypes() {
    const ins = this.db.prepare(
      `INSERT OR IGNORE INTO ext_types(ext, role, label, mime, enabled, playable, editable, icon, source, created_at, updated_at)
       VALUES(@ext, @role, @label, @mime, @enabled, @playable, @editable, @icon, 'builtin', @now, @now)`,
    );
    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      for (const d of DEFAULT_EXT_TYPES) ins.run({ ...d, now });
    });
    tx();
    this.invalidateExtCache();
    return DEFAULT_EXT_TYPES.length;
  }

  /** 新增或局部修改一个扩展名类型 */
  setExtType(ext: string, patch: Partial<Omit<ExtType, 'ext'>> & { ext?: string }): ExtType | null {
    const key = normalizeExt(ext);
    if (!key) return null;
    const cur = this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(key) as ExtType | undefined;
    const now = new Date().toISOString();
    const row: ExtType = {
      ext: key,
      role: (patch.role ?? cur?.role ?? 'other') as ExtType['role'],
      label: patch.label !== undefined ? patch.label : (cur?.label ?? null),
      mime: patch.mime !== undefined ? patch.mime : (cur?.mime ?? null),
      enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : (cur?.enabled ?? 1),
      playable: patch.playable !== undefined ? (patch.playable ? 1 : 0) : (cur?.playable ?? 0),
      editable: patch.editable !== undefined ? (patch.editable ? 1 : 0) : (cur?.editable ?? 0),
      icon: patch.icon !== undefined ? patch.icon : (cur?.icon ?? null),
      source: patch.source ?? cur?.source ?? 'user',
    };
    this.db
      .prepare(
        `INSERT INTO ext_types(ext, role, label, mime, enabled, playable, editable, icon, source, created_at, updated_at)
         VALUES(@ext, @role, @label, @mime, @enabled, @playable, @editable, @icon, @source, @now, @now)
         ON CONFLICT(ext) DO UPDATE SET role=excluded.role, label=excluded.label, mime=excluded.mime,
           enabled=excluded.enabled, playable=excluded.playable, editable=excluded.editable,
           icon=excluded.icon, source=excluded.source, updated_at=excluded.updated_at`,
      )
      .run({ ...row, now });
    this.invalidateExtCache();
    return row;
  }

  /** 删除一条自定义类型；内置类型只恢复默认，不删除 */
  deleteExtType(ext: string): boolean {
    const key = normalizeExt(ext);
    if (!key) return false;
    const info = this.db.prepare('DELETE FROM ext_types WHERE ext=?').run(key);
    this.invalidateExtCache();
    return info.changes > 0;
  }

  /** 内置类型恢复默认值；非内置则删除 */
  resetExtType(ext: string): ExtType | null {
    const key = normalizeExt(ext);
    if (!key) return null;
    const seed = DEFAULT_EXT_MAP.get(key);
    if (seed) {
      const { ext: _ignored, ...rest } = seed;
      return this.setExtType(key, { ...rest, source: 'builtin' });
    }
    this.deleteExtType(key);
    return null;
  }

  /** 每个扩展名在库里的文件数与占用空间 */
  extStats(): Map<string, { fileCount: number; bytes: number }> {
    const rows = this.db
      .prepare('SELECT ext, COUNT(*) file_count, COALESCE(SUM(size), 0) bytes FROM assets GROUP BY ext')
      .all() as { ext: string; file_count: number; bytes: number }[];
    const m = new Map<string, { fileCount: number; bytes: number }>();
    for (const r of rows) m.set(r.ext, { fileCount: r.file_count, bytes: r.bytes });
    return m;
  }

  /** 库里出现但字典里没有的扩展名 */
  discoveredExts(): { ext: string; fileCount: number; bytes: number }[] {
    return this.db
      .prepare(
        `SELECT a.ext ext, COUNT(*) AS fileCount, COALESCE(SUM(a.size), 0) AS bytes
         FROM assets a LEFT JOIN ext_types t ON t.ext = a.ext
         WHERE t.ext IS NULL AND a.ext IS NOT NULL AND a.ext <> ''
         GROUP BY a.ext ORDER BY fileCount DESC`,
      )
      .all() as { ext: string; fileCount: number; bytes: number }[];
  }

  mimeFor(ext: string): string | null {
    return this.extTypeMap().get(ext)?.mime ?? null;
  }
}
