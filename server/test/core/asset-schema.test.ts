import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

function tableCols(db: Database.Database, table: string): { name: string; notnull: number }[] {
  return db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; notnull: number }[];
}

function hasTable(db: Database.Database, table: string): boolean {
  return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
}

test('P0 schema：资产可空归属、标签字典与统一引用表', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const cols = tableCols(store.db, 'assets');
    assert.equal(cols.find((c) => c.name === 'work_id')?.notnull, 0, 'work_id 允许 NULL');
    assert.ok(cols.some((c) => c.name === 'asset_root'), '有 asset_root');
    assert.ok(hasTable(store.db, 'tag_categories'));
    assert.ok(hasTable(store.db, 'tag_groups'));
    assert.ok(hasTable(store.db, 'tags'));
    assert.ok(hasTable(store.db, 'tag_refs'));
    assert.ok(!hasTable(store.db, 'asset_tags'), '旧 asset_tags 已移除');
    assert.ok(!hasTable(store.db, 'work_tags'), '旧 work_tags 已移除');
    assert.ok(!hasTable(store.db, 'tag_classifications'), '旧 tag_classifications 已移除');

    const workCols = tableCols(store.db, 'works');
    assert.ok(!workCols.some((c) => c.name === 'derived_status'), '作品不再有 derived_status');
    assert.ok(!workCols.some((c) => c.name === 'manual_status'), '作品不再有 manual_status');
    assert.ok(hasTable(store.db, 'works'));
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
