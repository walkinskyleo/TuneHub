import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTestApp } from '../helpers/app.js';

/** 造三条作品：一条有 manual_title（用户改名）、一条有艺人、一条带标签 */
function seed(app: Awaited<ReturnType<typeof makeTestApp>>) {
  const { store } = app;
  const ins = store.db.prepare(
    'INSERT INTO works(work_key, title, manual_title, artist, asset_count, updated_at) VALUES(?, ?, ?, ?, ?, ?)',
  );
  ins.run('w-a', 'A 原题', 'A 改名', '甲', 1, '2026-01-03T00:00:00.000Z');
  ins.run('w-b', 'B 作品', null, '乙', 2, '2026-01-02T00:00:00.000Z');
  ins.run('w-c', 'C 作品', null, '甲', 3, '2026-01-01T00:00:00.000Z');
  const tag = store.createTag(store.listTagClassifications()[0].id, '测试标签');
  assert.ok(tag);
  const workB = store.db.prepare("SELECT id FROM works WHERE work_key='w-b'").get() as { id: number };
  store.setWorkTags(workB.id, [tag.id]);
  return { tagId: tag.id, workBId: workB.id };
}

test('GET /api/works：total + 标题合并 + 名称排序 + 艺人过滤', async () => {
  const t = await makeTestApp();
  try {
    seed(t);
    const all = await t.app.inject({ method: 'GET', url: '/api/works?sort=name&dir=asc' });
    assert.equal(all.statusCode, 200);
    const body = all.json() as { total: number; items: { title: string }[] };
    assert.equal(body.total, 3);
    assert.deepEqual(
      body.items.map((w) => w.title),
      ['A 改名', 'B 作品', 'C 作品'],
    );

    const byArtist = await t.app.inject({ method: 'GET', url: '/api/works?artist=%E7%94%B2' });
    assert.equal((byArtist.json() as { total: number }).total, 2);

    const byQ = await t.app.inject({ method: 'GET', url: '/api/works?q=' + encodeURIComponent('改') });
    assert.equal((byQ.json() as { total: number }).total, 1);
  } finally {
    await t.close();
  }
});

test('GET /api/works：按标签过滤走 tag_refs', async () => {
  const t = await makeTestApp();
  try {
    const { tagId } = seed(t);
    const res = await t.app.inject({ method: 'GET', url: `/api/works?tag=${tagId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { total: number; items: { id: number }[] };
    assert.equal(body.total, 1);
    assert.equal(body.items.length, 1);
  } finally {
    await t.close();
  }
});

test('GET /api/works/:id：不存在返回 404 + 统一错误体', async () => {
  const t = await makeTestApp();
  try {
    const res = await t.app.inject({ method: 'GET', url: '/api/works/999999' });
    assert.equal(res.statusCode, 404);
    assert.equal((res.json() as { error: string }).error, 'not found');
  } finally {
    await t.close();
  }
});

test('GET /api/health：返回 ok 与索引状态', async () => {
  const t = await makeTestApp();
  try {
    const res = await t.app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { ok: boolean; db: string; indexing: boolean };
    assert.equal(body.ok, true);
    assert.equal(body.db, 'ok');
    assert.equal(body.indexing, false);
  } finally {
    await t.close();
  }
});
