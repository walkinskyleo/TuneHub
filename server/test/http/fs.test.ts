import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { makeTestApp } from '../helpers/app.js';

test('目录浏览：只允许资料库内，且一次带上标记与作品 id', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const child = join(root, '子目录');
    await mkdir(child, { recursive: true });
    // 标成资料库根 + 一部作品目录
    t.store.setFolder('root', root, '库', null);
    t.store.setFolder('work', child, '子目录', root);
    t.store.db.prepare('INSERT INTO works(work_key, title, asset_count) VALUES(?, ?, 1)').run(child, '子目录');

    const res = await t.app.inject({ method: 'GET', url: `/api/fs/list?path=${encodeURIComponent(root)}` });
    assert.equal(res.statusCode, 200);
    const body = res.json() as {
      entries: { name: string; isDir: boolean; level: string | null; workId: number | null }[];
      roots: string[];
    };
    assert.deepEqual(body.roots, [root]);
    const dirEntry = body.entries.find((e) => e.name === '子目录');
    assert.ok(dirEntry?.isDir);
    assert.equal(dirEntry.level, 'song');
    assert.ok(typeof dirEntry.workId === 'number');

    const outside = await t.app.inject({ method: 'GET', url: `/api/fs/list?path=${encodeURIComponent(t.dir)}` });
    assert.equal(outside.statusCode, 400);

    const missingPath = await t.app.inject({ method: 'GET', url: '/api/fs/list' });
    assert.equal(missingPath.statusCode, 400);
  } finally {
    await t.close();
  }
});

test('保存视图：创建 / 列出 / 删除', async () => {
  const t = await makeTestApp();
  try {
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/saved-views',
      payload: { scope: 'works', name: '我的视图', config: JSON.stringify({ q: 'x' }) },
    });
    assert.equal(created.statusCode, 200);
    const id = (created.json() as { item: { id: number } }).item.id;

    const list = await t.app.inject({ method: 'GET', url: '/api/saved-views?scope=works' });
    const rows = list.json() as { items: { id: number; name: string }[] };
    assert.ok(rows.items.some((v) => v.id === id && v.name === '我的视图'));

    const del = await t.app.inject({ method: 'DELETE', url: `/api/saved-views/${id}` });
    assert.equal(del.statusCode, 200);
    const again = await t.app.inject({ method: 'GET', url: '/api/saved-views?scope=works' });
    assert.ok(!(again.json() as { items: { id: number }[] }).items.some((v) => v.id === id));
  } finally {
    await t.close();
  }
});
