import Database from 'better-sqlite3';
import { migrateDatabase } from './migrations.js';

/**
 * 连接与迁移：打开库、设 PRAGMA、按 user_version 跑迁移。
 * 各域（folders / tags / content / system）都继承它，只拿到同一个连接。
 */
export abstract class Db {
  readonly db: Database.Database;
  /** 本次启动实际跑过的迁移（空 = 库已是最新） */
  readonly appliedMigrations: string[];

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.appliedMigrations = migrateDatabase(this.db);
    if (this.appliedMigrations.length) {
      console.log(`[db] 迁移完成：${this.appliedMigrations.join(' | ')}`);
    }
  }

  // ---- meta ----
  setMeta(key: string, value: string): void {
    this.db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  getMeta(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as { value: string } | undefined;
    return r?.value ?? null;
  }
}
