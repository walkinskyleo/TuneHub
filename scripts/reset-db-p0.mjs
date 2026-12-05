import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';

/**
 * 开发期 P0 重置：不做数据迁移，直接清空派生数据与旧标签表。
 *
 * 保留：folders 的结构标记（资料库 / 作品 / 容器 / 资产组），ext_types。
 * 清空：works / assets / 标签字典 / 引用 / artists / meta。
 * 旧层级映射：song→work、asset→container、category 删除。
 * 重扫由应用启动后自动完成，works/assets 会从磁盘重建。
 *
 * 用法：node scripts/reset-db-p0.mjs [--db .data/tunehub.db]
 */

const args = process.argv.slice(2);
const dbArgIndex = args.indexOf('--db');
const dbPath = resolve(dbArgIndex >= 0 ? args[dbArgIndex + 1] : '.data/tunehub.db');
if (!existsSync(dbPath)) {
  console.error(`找不到数据库：${dbPath}`);
  process.exit(2);
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

const tableExists = (name) =>
  !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name);

const tx = db.transaction(() => {
  const old = tableExists('folders')
    ? db.prepare('SELECT path, level, label, parent_path, ord FROM folders ORDER BY path').all()
    : [];
  const mapped = [];
  let deleted = 0;
  for (const f of old) {
    if (f.level === 'category') {
      deleted++;
      continue;
    }
    const level = f.level === 'song' ? 'work' : f.level === 'asset' ? 'container' : f.level;
    if (!['root', 'work', 'container', 'sub', 'unmarked'].includes(level)) {
      deleted++;
      continue;
    }
    mapped.push({ ...f, level });
  }

  db.exec(`
    DROP TABLE IF EXISTS works;
    DROP TABLE IF EXISTS assets;
    DROP TABLE IF EXISTS tag_refs;
    DROP TABLE IF EXISTS tags;
    DROP TABLE IF EXISTS tag_groups;
    DROP TABLE IF EXISTS tag_classifications;
    DROP TABLE IF EXISTS tag_categories;
    DROP TABLE IF EXISTS work_tags;
    DROP TABLE IF EXISTS asset_tags;
    DROP TABLE IF EXISTS saved_views;
    DROP TABLE IF EXISTS scan_rules;
    DROP TABLE IF EXISTS artists;
    DROP TABLE IF EXISTS meta;
    DROP TABLE IF EXISTS folders;
    CREATE TABLE folders (
      path TEXT PRIMARY KEY,
      level TEXT NOT NULL,
      label TEXT,
      parent_path TEXT,
      ord INTEGER NOT NULL DEFAULT 0,
      classification_id INTEGER
    );
  `);

  const ins = db.prepare(
    'INSERT INTO folders(path, level, label, parent_path, ord, classification_id) VALUES(?,?,?,?,?,NULL)',
  );
  for (const f of mapped) ins.run(f.path, f.level, f.label, f.parent_path, f.ord ?? 0);

  return { total: old.length, kept: mapped.length, deleted };
});

const stats = tx();
const counts = db
  .prepare('SELECT level, COUNT(*) c FROM folders GROUP BY level ORDER BY level')
  .all()
  .map((r) => `${r.level}=${r.c}`)
  .join(' ');
console.log(`数据库: ${dbPath}`);
console.log(`文件夹标记: 旧 ${stats.total} 条 → 保留 ${stats.kept} 条，删除 ${stats.deleted} 条旧「分类」标记`);
console.log(`当前层级: ${counts || '无'}`);
console.log('已清空 works/assets/标签字典/引用/artists/meta；保留 ext_types。启动应用后会自动重扫。');
db.close();
