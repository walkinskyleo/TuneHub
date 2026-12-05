import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTestApp } from '../helpers/app.js';

test('标签字典：建分类/分组/标签，改名与移动', async () => {
  const t = await makeTestApp();
  try {
    const cls = await t.app.inject({ method: 'POST', url: '/api/tag-classifications', payload: { name: '情绪' } });
    assert.equal(cls.statusCode, 200);
    const classificationId = (cls.json() as { item: { id: number } }).item.id;

    const group = await t.app.inject({ method: 'POST', url: '/api/tag-groups', payload: { name: '正面', classificationId } });
    assert.equal(group.statusCode, 200);
    const groupId = (group.json() as { item: { id: number } }).item.id;

    const tag = await t.app.inject({ method: 'POST', url: '/api/tags', payload: { name: '温暖', classificationId, groupId } });
    assert.equal(tag.statusCode, 200);
    const tagId = (tag.json() as { item: { id: number } }).item.id;

    const patched = await t.app.inject({ method: 'PATCH', url: `/api/tags/${tagId}`, payload: { name: '温暖治愈' } });
    assert.equal(patched.statusCode, 200);
    assert.equal((patched.json() as { item: { name: string } }).item.name, '温暖治愈');

    const data = await t.app.inject({ method: 'GET', url: '/api/tags' });
    const body = data.json() as { classifications: { id: number }[]; groups: { id: number }[]; tags: { id: number }[] };
    assert.ok(body.classifications.some((c) => c.id === classificationId));
    assert.ok(body.groups.some((g) => g.id === groupId));
    assert.ok(body.tags.some((x) => x.id === tagId));
  } finally {
    await t.close();
  }
});

test('标签字典：非法入参走统一 400，不存在走 404', async () => {
  const t = await makeTestApp();
  try {
    const badName = await t.app.inject({ method: 'POST', url: '/api/tag-classifications', payload: { name: '  ' } });
    assert.equal(badName.statusCode, 400);
    assert.match((badName.json() as { error: string }).error, /分类名/);

    const badId = await t.app.inject({ method: 'PATCH', url: '/api/tag-classifications/0', payload: { name: 'x' } });
    assert.equal(badId.statusCode, 400);

    const missing = await t.app.inject({ method: 'DELETE', url: '/api/tags/999999' });
    assert.equal(missing.statusCode, 404);
    assert.equal((missing.json() as { error: string }).error, '标签不存在');
  } finally {
    await t.close();
  }
});

test('标签合并：同分类可合并，跨分类拒绝', async () => {
  const t = await makeTestApp();
  try {
    const a = t.store.createClassification('情绪', 'custom', 'default');
    const b = t.store.createClassification('场景', 'custom', 'default');
    assert.ok(a && b);
    const t1 = t.store.createTag(a.id, '温暖');
    const t2 = t.store.createTag(a.id, '治愈');
    const t3 = t.store.createTag(b.id, '清晨');
    assert.ok(t1 && t2 && t3);

    const ok = await t.app.inject({ method: 'POST', url: `/api/tags/${t1.id}/merge`, payload: { targetId: t2.id } });
    assert.equal(ok.statusCode, 200);

    const bad = await t.app.inject({ method: 'POST', url: `/api/tags/${t2.id}/merge`, payload: { targetId: t3.id } });
    assert.equal(bad.statusCode, 409);
  } finally {
    await t.close();
  }
});
