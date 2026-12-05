import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('作品排序：名称升序、创建时间降序、资产数量降序', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const ins = store.db.prepare(
      'INSERT INTO works(work_key, title, asset_count, updated_at, created_at) VALUES(?, ?, ?, ?, ?)',
    );
    ins.run('sort-a', 'B 作品', 1, '2026-01-03T00:00:00.000Z', '2026-02-01T00:00:00.000Z');
    ins.run('sort-b', 'A 作品', 9, '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z');
    ins.run('sort-c', 'C 作品', 5, '2026-01-02T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

    assert.deepEqual(
      store.listWorks({ sort: 'name' }).map((w) => w.title),
      ['A 作品', 'B 作品', 'C 作品'],
    );
    assert.deepEqual(
      store.listWorks({ sort: 'created' }).map((w) => w.title),
      ['A 作品', 'B 作品', 'C 作品'],
    );
    assert.deepEqual(
      store.listWorks({ sort: 'assets' }).map((w) => w.title),
      ['A 作品', 'C 作品', 'B 作品'],
    );
    assert.deepEqual(
      store.listWorks({ sort: 'updated' }).map((w) => w.title),
      ['B 作品', 'C 作品', 'A 作品'],
    );

    // dir 与默认方向相反；默认方向由 sort 决定
    assert.deepEqual(
      store.listWorks({ sort: 'name', dir: 'desc' }).map((w) => w.title),
      ['C 作品', 'B 作品', 'A 作品'],
    );
    assert.deepEqual(
      store.listWorks({ sort: 'updated', dir: 'asc' }).map((w) => w.title),
      ['A 作品', 'C 作品', 'B 作品'],
    );
    assert.deepEqual(
      store.listWorks({ sort: 'assets', dir: 'asc' }).map((w) => w.title),
      ['B 作品', 'C 作品', 'A 作品'],
    );
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
