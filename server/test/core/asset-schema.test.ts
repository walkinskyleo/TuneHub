import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { Store } from '../../src/core/db.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

function tableCols(db: Database.Database, table: string): { name: string; notnull: number }[] {
  return db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; notnull: number }[];
}

function hasTable(db: Database.Database, table: string): boolean {
  return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
}

test('资产库 M1：旧 assets 迁移为 work_id 可空并保留路径数据', async () => {
  const root = await makeTempRoot();
  const dbPath = join(root, 'tunehub.db');
  const legacy = new Database(dbPath);
  try {
    // 旧库的 assets：work_id NOT NULL，没有 asset_root
    legacy.exec(`
      CREATE TABLE assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        work_id INTEGER NOT NULL,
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
    legacy
      .prepare('INSERT INTO assets(work_id, path, rel_path, ext, role, base_title) VALUES(?,?,?,?,?,?)')
      .run(1, 'D:/Old/audio.wav', 'audio.wav', '.wav', 'audio', 'audio');
  } finally {
    legacy.close();
  }

  let store = new Store(dbPath);
  try {
    const cols = tableCols(store.db, 'assets');
    assert.equal(cols.find((c) => c.name === 'work_id')?.notnull, 0, 'work_id 应允许 NULL');
    assert.ok(cols.some((c) => c.name === 'asset_root'), '应新增 asset_root');
    assert.ok(hasTable(store.db, 'asset_tags'), '应创建 asset_tags');

    const old = store.db.prepare('SELECT work_id, asset_root, path FROM assets WHERE path=?').get('D:/Old/audio.wav') as {
      work_id: number | null;
      asset_root: string | null;
      path: string;
    };
    assert.equal(old.work_id, 1, '旧资产的 work_id 保留');
    assert.equal(old.asset_root, null);
    assert.equal(old.path, 'D:/Old/audio.wav');

    const now = new Date().toISOString();
    store.db
      .prepare('INSERT INTO assets(work_id, asset_root, path, rel_path, ext, role, base_title) VALUES(?,?,?,?,?,?,?)')
      .run(null, 'D:/AssetLibrary', 'D:/AssetLibrary/ref.wav', 'ref.wav', '.wav', 'audio', 'ref');
    const tag = store.db.prepare('SELECT id FROM tags ORDER BY id LIMIT 1').get() as { id: number } | undefined;
    assert.ok(tag, '默认标签应存在');
    store.db
      .prepare('INSERT INTO asset_tags(asset_path, tag_id, created_at) VALUES(?,?,?)')
      .run('D:/AssetLibrary/ref.wav', tag!.id, now);
  } finally {
    store.db.close();
  }

  // 幂等：再次启动不应重建或丢数据
  store = new Store(dbPath);
  try {
    const count = store.db.prepare('SELECT COUNT(*) c FROM assets').get() as { c: number };
    assert.equal(count.c, 2);
    const rootValue = store.db
      .prepare('SELECT asset_root FROM assets WHERE path=?')
      .get('D:/AssetLibrary/ref.wav') as { asset_root: string | null };
    assert.equal(rootValue.asset_root, 'D:/AssetLibrary');
    const links = store.db.prepare('SELECT COUNT(*) c FROM asset_tags').get() as { c: number };
    assert.equal(links.c, 1);
    const cols = tableCols(store.db, 'assets');
    assert.equal(cols.find((c) => c.name === 'work_id')?.notnull, 0);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('资产库 M1：全新库直接使用可空 work_id 与 asset_root', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const cols = tableCols(store.db, 'assets');
    assert.equal(cols.find((c) => c.name === 'work_id')?.notnull, 0);
    assert.ok(cols.some((c) => c.name === 'asset_root'));
    assert.ok(hasTable(store.db, 'asset_tags'));
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
