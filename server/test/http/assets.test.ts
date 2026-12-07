import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeTestApp } from '../helpers/app.js';

/** 造一部作品 + 两个资产（一个音频在作品内、一个独立图片）+ 一个分类目录里的资产 */
function seed(app: Awaited<ReturnType<typeof makeTestApp>>) {
  const { store } = app;
  const insWork = store.db.prepare('INSERT INTO works(work_key, title, asset_count, updated_at) VALUES(?, ?, 1, ?)');
  insWork.run('w-1', '作品一', '2026-01-01T00:00:00.000Z');
  const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='w-1'").get() as { id: number }).id;
  const insAsset = store.db.prepare(
    'INSERT INTO assets(work_id, asset_root, path, rel_path, ext, role, size, mtime) VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const audioPath = join(app.dir, 'a.wav');
  const loosePath = join(app.dir, 'cover.jpg');
  const projectRoot = join(app.dir, 'lib');
  const projectPath = join(projectRoot, 'sound.wav');
  insAsset.run(workId, null, audioPath, 'a.wav', '.wav', 'audio', 16, 1700000000000);
  insAsset.run(null, null, loosePath, 'cover.jpg', '.jpg', 'cover', 16, 1700000000000);
  insAsset.run(null, projectRoot, projectPath, 'sound.wav', '.wav', 'audio', 16, 1700000000000);
  const audioId = (store.db.prepare("SELECT id FROM assets WHERE ext='.wav' AND work_id IS NOT NULL").get() as { id: number }).id;
  return { workId, audioId, audioPath, loosePath };
}

test('资产列表：role / source / tag 过滤与总数', async () => {
  const t = await makeTestApp();
  try {
    const { audioId } = seed(t);
    const all = await t.app.inject({ method: 'GET', url: '/api/assets' });
    assert.equal((all.json() as { total: number }).total, 3);

    const audioOnly = await t.app.inject({ method: 'GET', url: '/api/assets?role=audio' });
    assert.equal((audioOnly.json() as { total: number }).total, 2);

    const work = await t.app.inject({ method: 'GET', url: '/api/assets?source=work' });
    assert.equal((work.json() as { total: number }).total, 1);

    const project = await t.app.inject({ method: 'GET', url: '/api/assets?source=category' });
    assert.equal((project.json() as { total: number }).total, 1);

    const loose = await t.app.inject({ method: 'GET', url: '/api/assets?source=loose' });
    assert.equal((loose.json() as { total: number }).total, 1);

    const tag = t.store.createTag(t.store.listTagCategories()[0].id, '测试');
    assert.ok(tag);
    const asset = t.store.getAsset(audioId);
    assert.ok(asset);
    t.store.setAssetTags(asset.path, [tag.id]);
    const byTag = await t.app.inject({ method: 'GET', url: `/api/assets?tag=${tag.id}` });
    assert.equal((byTag.json() as { total: number }).total, 1);
  } finally {
    await t.close();
  }
});

test('/media/:id：支持 Range 与 ETag 条件请求', async () => {
  const t = await makeTestApp();
  try {
    const { audioId, audioPath } = seed(t);
    await writeFile(audioPath, Buffer.from('RIFF----WAVEfmt 0123456789'));

    const full = await t.app.inject({ method: 'GET', url: `/media/${audioId}` });
    assert.equal(full.statusCode, 200);
    assert.equal(full.headers['accept-ranges'], 'bytes');
    const etag = full.headers.etag as string;
    assert.ok(etag);

    const partial = await t.app.inject({ method: 'GET', url: `/media/${audioId}`, headers: { range: 'bytes=0-3' } });
    assert.equal(partial.statusCode, 206);
    assert.equal(partial.body, 'RIFF');

    const cached = await t.app.inject({ method: 'GET', url: `/media/${audioId}`, headers: { 'if-none-match': etag } });
    assert.equal(cached.statusCode, 304);

    const missing = await t.app.inject({ method: 'GET', url: '/media/999999' });
    assert.equal(missing.statusCode, 404);
  } finally {
    await t.close();
  }
});
