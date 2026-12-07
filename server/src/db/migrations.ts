import { dirname } from 'node:path';
import type { Database } from 'better-sqlite3';
import { ensureSchema } from './schema.js';

/**
 * 版本化迁移：按 `PRAGMA user_version` 只跑没跑过的步骤，每步一个事务。
 *
 * 为什么不用「每次启动 try/catch 补列」：那种写法会把真正的错误（磁盘满、库损坏）
 * 和「列已存在」一起吞掉。这里只有 addColumn 显式忽略 duplicate column，其它错误照常抛。
 *
 * 约定：**只追加，不改历史步骤**。改表结构 = 新增一个 version。
 */
export interface Migration {
  version: number;
  name: string;
  up(db: Database): void;
}

/** 补列：列已存在时忽略，其余错误照常抛 */
function addColumn(db: Database, table: string, ddl: string): void {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  } catch (e) {
    if (!/duplicate column/i.test(e instanceof Error ? e.message : String(e))) throw e;
  }
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '初始表结构（含老库补列）',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS folders (
          path TEXT PRIMARY KEY,
          level TEXT NOT NULL,
          label TEXT,
          parent_path TEXT,
          ord INTEGER NOT NULL DEFAULT 0,
          category_id INTEGER,
          ignored INTEGER NOT NULL DEFAULT 0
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
        CREATE TABLE IF NOT EXISTS saved_views (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          scope TEXT NOT NULL,
          name TEXT NOT NULL,
          config TEXT NOT NULL DEFAULT '{}',
          is_default INTEGER NOT NULL DEFAULT 0,
          sort INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(scope, name)
        );
        CREATE TABLE IF NOT EXISTS scan_rules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kind TEXT NOT NULL,
          pattern TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          UNIQUE(kind, pattern)
        );
      `);
      // 老库补列（CREATE IF NOT EXISTS 不会给已存在的表加列）
      addColumn(db, 'ext_types', 'label TEXT');
      addColumn(db, 'folders', 'ignored INTEGER NOT NULL DEFAULT 0');
      // works / assets 的建表与旧库迁移（index_* → works/assets、旧 works.overrides → manual_*）
      ensureSchema(db);
      addColumn(db, 'tags', 'sort INTEGER NOT NULL DEFAULT 0');
      addColumn(db, 'works', 'created_at TEXT');
      addColumn(db, 'works', 'manual_cover_rel_path TEXT');
      db.exec(
        "UPDATE works SET created_at = COALESCE(created_at, updated_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE created_at IS NULL",
      );
    },
  },
  {
    version: 2,
    name: '列表排序索引',
    up(db) {
      // 作品默认按 updated_at 排、资产库默认按 mtime 排，之前都没索引
      db.exec('CREATE INDEX IF NOT EXISTS idx_works_updated ON works(updated_at)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_assets_mtime ON assets(mtime)');
    },
  },
  {
    version: 3,
    name: '整理操作日志',
    up(db) {
      // 每次整理一批写一张；撤销就按批次倒着走这张表
      db.exec(`
        CREATE TABLE IF NOT EXISTS operations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          from_path TEXT,
          to_path TEXT,
          status TEXT NOT NULL DEFAULT 'success',
          error TEXT,
          created_at TEXT NOT NULL,
          undone_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_operations_batch ON operations(batch_id);
      `);
    },
  },
  {
    version: 4,
    name: '补齐目录标记的 parent_path',
    up(db) {
      // 旧版标记只写了 path，目录浏览按 parent_path 找子项时会全部显示未标记。
      const rows = db.prepare('SELECT path FROM folders WHERE parent_path IS NULL').all() as { path: string }[];
      const update = db.prepare('UPDATE folders SET parent_path=? WHERE path=?');
      for (const row of rows) update.run(dirname(row.path), row.path);
    },
  },
];

export function currentVersion(db: Database): number {
  return Number(db.pragma('user_version', { simple: true }) ?? 0);
}

/** 返回本次实际跑过的步骤；空数组表示库已是最新 */
export function migrateDatabase(db: Database): string[] {
  const from = currentVersion(db);
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (m.version <= from) continue;
    db.transaction(() => {
      m.up(db);
      db.pragma(`user_version = ${m.version}`);
    })();
    applied.push(`v${m.version} ${m.name}`);
  }
  return applied;
}

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
