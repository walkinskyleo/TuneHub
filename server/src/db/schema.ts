import type { Database } from 'better-sqlite3';
/**
 * P0 之后的表结构（不做旧库迁移，开发期直接清空重建）。
 *
 * - 内容层：works / assets / folders；作品没有状态列；
 * - 字典层：tag_classifications → tag_groups → tags；
 * - 引用层：tag_refs(object_type, object_key, tag_id)。
 */
/** 抽取规则版本。改分类/命名/文本规则时 +1，队列会对所有作品懒重算。 */
export const EXTRACTOR_VERSION = 2;

export const INDEX_EXTRACTOR_VERSION_KEY = 'index_extractor_version';
export const INDEX_LAST_RECONCILE_KEY = 'index_last_reconcile';

export function ensureSchema(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS works (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      work_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      manual_title TEXT,
      artist TEXT,
      asset_count INTEGER NOT NULL DEFAULT 0,
      cover_asset_id INTEGER,
      manual_cover_rel_path TEXT,
      total_duration REAL,
      extractor_version INTEGER NOT NULL DEFAULT ${EXTRACTOR_VERSION},
      updated_at TEXT,
      created_at TEXT
    );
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
    CREATE INDEX IF NOT EXISTS idx_assets_work ON assets(work_id);
    CREATE INDEX IF NOT EXISTS idx_assets_path ON assets(path);
    CREATE INDEX IF NOT EXISTS idx_assets_role ON assets(role);
    CREATE INDEX IF NOT EXISTS idx_assets_asset_root ON assets(asset_root);

    -- 标签字典：分类 → 分组 → 标签；不绑定任何对象类型。
    CREATE TABLE IF NOT EXISTS tag_classifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE,
      kind TEXT NOT NULL DEFAULT 'custom',
      tone TEXT NOT NULL DEFAULT 'default',
      sort INTEGER NOT NULL DEFAULT 0,
      template_key TEXT UNIQUE,
      created_at TEXT,
      UNIQUE(name)
    );
    CREATE TABLE IF NOT EXISTS tag_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classification_id INTEGER NOT NULL,
      name TEXT NOT NULL COLLATE NOCASE,
      tone TEXT NOT NULL DEFAULT 'default',
      sort INTEGER NOT NULL DEFAULT 0,
      template_key TEXT UNIQUE,
      created_at TEXT,
      UNIQUE(classification_id, name)
    );
    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      classification_id INTEGER NOT NULL,
      group_id INTEGER,
      name TEXT NOT NULL COLLATE NOCASE,
      template_key TEXT UNIQUE,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_group_name
      ON tags(classification_id, IFNULL(group_id, 0), name);

    -- 引用：对象类型 + 稳定标识 + tag_id；不写死容器/文件语义。
    CREATE TABLE IF NOT EXISTS tag_refs (
      object_type TEXT NOT NULL,
      object_key TEXT NOT NULL,
      tag_id INTEGER NOT NULL,
      ord INTEGER NOT NULL DEFAULT 0,
      created_at TEXT,
      PRIMARY KEY(object_type, object_key, tag_id)
    );
    CREATE INDEX IF NOT EXISTS idx_tag_refs_object ON tag_refs(object_type, object_key);
    CREATE INDEX IF NOT EXISTS idx_tag_refs_tag ON tag_refs(tag_id);

    CREATE TABLE IF NOT EXISTS artists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE,
      created_at TEXT,
      UNIQUE(name)
    );
  `);
}

/** 测试用：清空索引表（不动 folders/ext_types/meta/标签字典）。 */
export function truncateIndex(db: Database): void {
  db.exec('DELETE FROM tag_refs; DELETE FROM assets; DELETE FROM works;');
}
