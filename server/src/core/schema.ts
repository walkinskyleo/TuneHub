import type { Database } from 'better-sqlite3';

/**
 * 索引表结构（v2）。重构后 `works` / `assets` 就是索引本身，没有第二套表：
 *
 * - 库里只存派生结果 + 用户手填的覆盖值（`manual_*`），随时可从磁盘重建；
 * - `work_key` 是路径身份，`id` 只是内部序号，reconcile 不改写已有作品的 id；
 * - `extractor_version` 用于抽取规则升级后的懒重算。
 */
/** 抽取规则版本。改分类/命名/文本规则时 +1，队列会对所有作品懒重算。 */
export const EXTRACTOR_VERSION = 1;

export const INDEX_EXTRACTOR_VERSION_KEY = 'index_extractor_version';
export const INDEX_LAST_RECONCILE_KEY = 'index_last_reconcile';

function hasTable(db: Database, name: string): boolean {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name);
  return !!row;
}

function columns(db: Database, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return new Set(rows.map((r) => r.name));
}

/** 旧内核把用户改过的字段存成 `works.overrides` 的 JSON，迁移时摊平到 manual_*。 */
function migrateManualFromLegacy(db: Database): void {
  if (!columns(db, 'works').has('overrides')) return;
  const rows = db
    .prepare("SELECT work_key, overrides FROM works WHERE overrides IS NOT NULL AND overrides <> ''")
    .all() as { work_key: string; overrides: string }[];
  const upd = db.prepare(
    'UPDATE index_works SET manual_title = COALESCE(?, manual_title), manual_status = COALESCE(?, manual_status) WHERE work_key = ?',
  );
  for (const r of rows) {
    try {
      const o = JSON.parse(r.overrides) as { title?: string | null; status?: string | null };
      const title = typeof o.title === 'string' && o.title ? o.title : null;
      const status = typeof o.status === 'string' && o.status ? o.status : null;
      if (title || status) upd.run(title, status, r.work_key);
    } catch {
      /* 坏 JSON 忽略 */
    }
  }
}

/**
 * 资产表结构升级（M1）：
 * - work_id 改为可空：独立资产不属于作品；
 * - 新增 asset_root：独立资产来自哪个「资产库」目录；
 * - 旧 assets 是派生数据，但 asset_tags 是用户数据；迁移只重建 assets，保留路径与 id。
 *
 * SQLite 不能直接去掉 NOT NULL，因此这里做一次表重建。
 */
function migrateAssetsForAssetLibrary(db: Database): void {
  if (!hasTable(db, 'assets')) return;
  const info = db.prepare('PRAGMA table_info(assets)').all() as { name: string; notnull: number }[];
  const cols = new Set(info.map((c) => c.name));
  const work = info.find((c) => c.name === 'work_id');
  const needsNullable = (work?.notnull ?? 0) === 1;
  if (cols.has('asset_root') && !needsNullable) return;

  const target = [
    'id',
    'work_id',
    'asset_root',
    'path',
    'rel_path',
    'ext',
    'role',
    'stem',
    'master',
    'version_tag',
    'base_title',
    'size',
    'mtime',
    'sample_rate',
    'bit_depth',
    'bitrate',
    'duration',
    'codec',
    'channels',
    'text_content',
  ];
  const select = target
    .map((c) => (c === 'asset_root' && !cols.has(c) ? 'NULL' : cols.has(c) ? `"${c}"` : 'NULL'))
    .join(', ');

  const tx = db.transaction(() => {
    db.exec('DROP TABLE IF EXISTS assets_migrate_v3;');
    db.exec(`
      CREATE TABLE assets_migrate_v3 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        work_id INTEGER,
        asset_root TEXT,
        path TEXT NOT NULL,
        rel_path TEXT,
        ext TEXT,
        role TEXT,
        stem INTEGER NOT NULL DEFAULT 0,
        master INTEGER NOT NULL DEFAULT 0,
        version_tag TEXT,
        base_title TEXT,
        size INTEGER,
        mtime INTEGER,
        sample_rate INTEGER,
        bit_depth INTEGER,
        bitrate INTEGER,
        duration REAL,
        codec TEXT,
        channels INTEGER,
        text_content TEXT
      );
    `);
    db.exec(`INSERT INTO assets_migrate_v3 (${target.join(', ')}) SELECT ${select} FROM assets`);
    db.exec('DROP TABLE assets; ALTER TABLE assets_migrate_v3 RENAME TO assets;');
  });
  tx();
}

/**
 * 建表 + 一次性迁移：
 * 1. 旧库同时有 legacy `works/assets` 与 `index_works/index_assets` → 先把 overrides 摊平，
 *    再删旧表、把 index_* 改名成 `works`/`assets`；
 * 2. 只有旧表（从未启用过新内核）→ 直接删，索引由首次 reconcile 重建；
 * 3. 全新库 → 直接建 `works`/`assets`。
 * 迁移时可替换的旧表：artists（旧内核的派生表；新表是用户在设置里维护的艺人注册表）。
 */
export function ensureSchema(db: Database): void {
  const legacyWorks = hasTable(db, 'works') && !columns(db, 'works').has('derived_status');

  if (hasTable(db, 'index_works')) {
    if (legacyWorks) migrateManualFromLegacy(db);
    db.exec('DROP TABLE IF EXISTS assets; DROP TABLE IF EXISTS works;');
    db.exec('ALTER TABLE index_works RENAME TO works;');
    db.exec('ALTER TABLE index_assets RENAME TO assets;');
  } else if (legacyWorks) {
    // 没有新表可保留：旧表是纯派生数据，直接丢弃，首次 reconcile 会重建
    db.exec('DROP TABLE IF EXISTS assets; DROP TABLE IF EXISTS works;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS works (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      work_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      derived_status TEXT,
      manual_title TEXT,
      manual_status TEXT,
      artist TEXT,
      asset_count INTEGER NOT NULL DEFAULT 0,
      cover_asset_id INTEGER,
      manual_cover_rel_path TEXT,
      total_duration REAL,
      extractor_version INTEGER NOT NULL DEFAULT ${EXTRACTOR_VERSION},
      updated_at TEXT,
      created_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_works_status ON works(derived_status);
    CREATE INDEX IF NOT EXISTS idx_works_artist ON works(artist);

    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      work_id INTEGER,
      asset_root TEXT,
      path TEXT NOT NULL,
      rel_path TEXT,
      ext TEXT,
      role TEXT,
      stem INTEGER NOT NULL DEFAULT 0,
      master INTEGER NOT NULL DEFAULT 0,
      version_tag TEXT,
      base_title TEXT,
      size INTEGER,
      mtime INTEGER,
      sample_rate INTEGER,
      bit_depth INTEGER,
      bitrate INTEGER,
      duration REAL,
      codec TEXT,
      channels INTEGER,
      text_content TEXT
    );
  `);

  migrateAssetsForAssetLibrary(db);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_assets_work ON assets(work_id);
    CREATE INDEX IF NOT EXISTS idx_assets_path ON assets(path);
    CREATE INDEX IF NOT EXISTS idx_assets_role ON assets(role);
    CREATE INDEX IF NOT EXISTS idx_assets_asset_root ON assets(asset_root);

    -- 标签体系：标签分组/标签/作品关联都是普通数据，没有不可编辑的 builtin 行。
    CREATE TABLE IF NOT EXISTS tag_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE,
      tone TEXT NOT NULL DEFAULT 'default',
      sort INTEGER NOT NULL DEFAULT 0,
      template_key TEXT UNIQUE,
      created_at TEXT,
      UNIQUE(name)
    );
    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE,
      category_id INTEGER,
      template_key TEXT UNIQUE,
      created_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_category_name
      ON tags(IFNULL(category_id, 0), name);
    CREATE TABLE IF NOT EXISTS work_tags (
      work_id INTEGER NOT NULL,
      tag_id INTEGER NOT NULL,
      created_at TEXT,
      PRIMARY KEY(work_id, tag_id)
    );
    CREATE INDEX IF NOT EXISTS idx_work_tags_tag ON work_tags(tag_id);

    -- 资产标签按路径关联：扫描会重建 assets，id 不稳定。
    CREATE TABLE IF NOT EXISTS asset_tags (
      asset_path TEXT NOT NULL,
      tag_id INTEGER NOT NULL,
      created_at TEXT,
      PRIMARY KEY(asset_path, tag_id)
    );
    CREATE INDEX IF NOT EXISTS idx_asset_tags_tag ON asset_tags(tag_id);
  `);

  // 旧内核的派生表，先按旧结构丢掉；新 artists 表由下面重建
  if (hasTable(db, 'artists')) {
    const cols = columns(db, 'artists');
    if (!cols.has('created_at') || !cols.has('name') || !cols.has('id')) db.exec('DROP TABLE IF EXISTS artists;');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS artists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT,
      UNIQUE(name)
    );
  `);
}

/** 测试用：清空索引表（不动 folders/ext_types/meta/标签定义）。 */
export function truncateIndex(db: Database): void {
  db.exec('DELETE FROM asset_tags; DELETE FROM work_tags; DELETE FROM assets; DELETE FROM works;');
}
