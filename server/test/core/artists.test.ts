import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('艺人管理：新增/改名/删除、作品自动登记与启动补种', async () => {
  const root = await makeTempRoot();
  const dbPath = join(root, 'tunehub.db');
  let store = new Store(dbPath);
  try {
    const a = store.createArtist('  A  ');
    assert.equal(a?.name, 'A');
    assert.equal(store.createArtist('a'), null, '同名忽略大小写');
    const empty = store.createArtist('Empty');
    assert.ok(empty);

    const now = new Date().toISOString();
    const info = store.db
      .prepare('INSERT INTO works(work_key,title,artist,asset_count,updated_at) VALUES(?,?,?,?,?)')
      .run('auto', '自动登记', null, 0, now);
    const workId = Number(info.lastInsertRowid);

    const updated = store.updateWork(workId, { artist: '  a  ' });
    assert.equal(updated?.artist, 'A');
    assert.deepEqual(store.workOptions().artists, ['A', 'Empty']);

    const renamed = store.updateArtist(a!.id, 'B');
    assert.equal(renamed?.updatedWorks, 1);
    assert.equal(store.getWork(workId)?.artist, 'B');
    assert.equal(store.createArtist('b'), null);

    const removed = store.deleteArtist(renamed!.item.id);
    assert.equal(removed?.clearedWorks, 1);
    assert.equal(store.getWork(workId)?.artist, null);
    assert.equal(store.getArtist(renamed!.item.id), null);

    store.db
      .prepare('INSERT INTO works(work_key,title,artist,asset_count,updated_at) VALUES(?,?,?,?,?)')
      .run('seed', '补种', '  Seed  ', 0, now);
    store.db.close();
    store = new Store(dbPath);
    assert.equal(store.getWork(2)?.artist, 'Seed', '启动时补种并归一化');
    const names = store.listArtists().map((x) => x.name);
    assert.deepEqual(names, ['Seed', 'Empty']);
  } finally {
    try {
      store.db.close();
    } catch {
      /* 已关闭 */
    }
    await rmTemp(root);
  }
});

test('批量设置艺人：统一覆盖、自动登记与清空', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const now = new Date().toISOString();
    const ins = store.db.prepare(
      'INSERT INTO works(work_key,title,artist,asset_count,updated_at) VALUES(?,?,?,?,?)',
    );
    const a = Number(ins.run('batch-a', 'A', null, 0, now).lastInsertRowid);
    const b = Number(ins.run('batch-b', 'B', 'Old', 0, now).lastInsertRowid);

    const set = store.setWorksArtist([a, b], '  Batch  ');
    assert.deepEqual(set, { updated: 2, artist: 'Batch' });
    assert.equal(store.getWork(a)?.artist, 'Batch');
    assert.equal(store.getWork(b)?.artist, 'Batch');
    assert.deepEqual(
      store.listArtists().map(({ name, workCount }) => ({ name, workCount })),
      [{ name: 'Batch', workCount: 2 }],
    );

    const cleared = store.setWorksArtist([a], null);
    assert.deepEqual(cleared, { updated: 1, artist: null });
    assert.equal(store.getWork(a)?.artist, null);
    assert.equal(store.getWork(b)?.artist, 'Batch');
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

