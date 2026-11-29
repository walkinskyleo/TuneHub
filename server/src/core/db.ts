import Database from 'better-sqlite3';
import { DEFAULT_EXT_MAP, DEFAULT_EXT_TYPES, normalizeExt } from './filetypes.js';
import type { ExtType } from './filetypes.js';
import type { FolderLevel, FolderMark, IngestWork } from './types.js';

export interface WorkRow {
  id: number;
  artist: string | null;
  title: string;
  status: string;
  work_key: string;
  folder_path: string | null;
  asset_count: number;
  cover_asset_id: number | null;
  total_duration: number | null;
  updated_at: string;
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
}

export interface TextHit {
  id: number;
  path: string;
  work_title: string | null;
  artist: string | null;
  role: string;
  snippet: string;
}

/**
 * LIKE 的匹配参数：转义掉 % 和 _（SQL 里配合 `ESCAPE '\'`），
 * 否则用户搜一个 `%` 或 `_` 就会变成通配符、把整库都捞回来。
 */
function likeArg(s: string): string {
  return `%${s.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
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
        artist TEXT, title TEXT NOT NULL, status TEXT, work_key TEXT UNIQUE NOT NULL,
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

  /** 资料库目录（以 folders 表为准，初始化后即权威来源） */
  rootsFromFolders(): string[] {
    const rows = this.db
      .prepare("SELECT path FROM folders WHERE level='root' ORDER BY ord, path")
      .all() as { path: string }[];
    return rows.map((r) => r.path);
  }

  /** 首次启动把 config.roots 写入 folders 作为资料库；之后不再覆盖用户改动 */
  seedRoots(roots: string[]) {
    if (this.getMeta('roots_initialized') === '1') return;
    for (const r of roots) this.setFolder('root', r, null, null);
    this.setMeta('roots_initialized', '1');
  }

  replaceRoots(paths: string[]) {
    this.db.prepare("DELETE FROM folders WHERE level='root'").run();
    for (const p of paths) this.setFolder('root', p, null, null);
    this.setMeta('roots_initialized', '1');
  }

  workIdByFolder(folderPath: string): number | null {
    const r = this.db.prepare('SELECT id FROM works WHERE folder_path=?').get(folderPath) as
      | { id: number }
      | undefined;
    return r?.id ?? null;
  }

  /** 插入一个作品及其资产（不清理其它作品）。 */
  private insertOne(w: IngestWork) {
    const insWork = this.db.prepare('INSERT INTO works(artist,title,status,work_key,folder_path,updated_at) VALUES(?,?,?,?,?,?)');
    const insAsset = this.db.prepare(
      `INSERT INTO assets(work_id,path,rel_path,ext,role,stem,master,version_tag,base_title,size,mtime,sample_rate,bit_depth,bitrate,duration,codec,channels,text_content)
       VALUES(@work_id,@path,@rel_path,@ext,@role,@stem,@master,@version_tag,@base_title,@size,@mtime,@sample_rate,@bit_depth,@bitrate,@duration,@codec,@channels,@text_content)`,
    );
    const insArtist = this.db.prepare('INSERT OR IGNORE INTO artists(name) VALUES(?)');
    const updWork = this.db.prepare('UPDATE works SET asset_count=?, cover_asset_id=?, total_duration=? WHERE id=?');
    const now = new Date().toISOString();

    const info = insWork.run(w.artist, w.title, w.status, w.workKey, w.folderPath ?? null, now);
    const workId = Number(info.lastInsertRowid);
    if (w.artist) insArtist.run(w.artist);
    let coverAssetId: number | null = null;
    let totalDuration = 0;
    for (const f of w.files) {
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
    updWork.run(w.files.length, coverAssetId, totalDuration || null, workId);
  }

  /** 全量重建：清空后重写。 */
  rebuild(works: IngestWork[]) {
    const tx = this.db.transaction((ws: IngestWork[]) => {
      this.db.prepare('DELETE FROM assets').run();
      this.db.prepare('DELETE FROM works').run();
      this.db.prepare('DELETE FROM artists').run();
      for (const w of ws) this.insertOne(w);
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

  /** 增量：只替换某个目录对应的作品，不动其它作品。 */
  replaceWork(w: IngestWork) {
    const tx = this.db.transaction(() => {
      if (w.folderPath) this.deleteWorkByFolder(w.folderPath);
      this.insertOne(w);
    });
    tx();
  }

  listWorkFolders(): { id: number; folder_path: string | null }[] {
    return this.db.prepare('SELECT id, folder_path FROM works').all() as { id: number; folder_path: string | null }[];
  }

  /** 清掉已无作品引用的音乐人，保持 artists 与 works 一致。 */
  pruneArtists() {
    this.db.prepare('DELETE FROM artists WHERE name NOT IN (SELECT DISTINCT artist FROM works WHERE artist IS NOT NULL)').run();
  }

  listWorks(filter: { q?: string; artist?: string; status?: string; limit?: number; offset?: number }): WorkRow[] {
    const conds: string[] = [];
    const args: (string | number)[] = [];
    if (filter.artist) { conds.push('artist = ?'); args.push(filter.artist); }
    if (filter.status) { conds.push('status = ?'); args.push(filter.status); }
    if (filter.q) { conds.push("(title LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')"); args.push(likeArg(filter.q), likeArg(filter.q)); }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const limit = filter.limit ?? 500;
    const offset = filter.offset ?? 0;
    return this.db.prepare(`SELECT * FROM works ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`).all(...args, limit, offset) as WorkRow[];
  }

  countWorks(filter: { q?: string; artist?: string; status?: string }): number {
    const conds: string[] = [];
    const args: (string | number)[] = [];
    if (filter.artist) { conds.push('artist = ?'); args.push(filter.artist); }
    if (filter.status) { conds.push('status = ?'); args.push(filter.status); }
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

  listTextAssets(q?: string): (AssetRow & { work_title: string | null })[] {
    if (q) {
      // 也搜正文：前端搜索框写的是「搜索歌词 / 笔记 / 提示词」，只搜路径会让人以为没结果
      return this.db.prepare(
        `SELECT a.*, w.title work_title FROM assets a LEFT JOIN works w ON w.id=a.work_id
         WHERE a.text_content IS NOT NULL
           AND (a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\'
                OR w.title LIKE ? ESCAPE '\\' OR a.text_content LIKE ? ESCAPE '\\')
         ORDER BY a.mtime DESC LIMIT 500`,
      ).all(likeArg(q), likeArg(q), likeArg(q), likeArg(q)) as (AssetRow & { work_title: string | null })[];
    }
    return this.db.prepare(
      `SELECT a.*, w.title work_title FROM assets a LEFT JOIN works w ON w.id=a.work_id
       WHERE a.text_content IS NOT NULL ORDER BY a.mtime DESC LIMIT 500`,
    ).all() as (AssetRow & { work_title: string | null })[];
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
