import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeTestApp } from '../helpers/app.js';

test('目录浏览：只允许资料库内，且一次带上标记、作品 id 与文件角色', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const child = join(root, '子目录');
    const projectDir = join(root, '分类目录');
    await mkdir(child, { recursive: true });
    await mkdir(projectDir, { recursive: true });
    await writeFile(join(root, 'note.txt'), 'hi');
    // 标成资料库根，再通过接口标作品 / 分类（和界面一样只传 path，不传 parentPath）
    t.store.setFolder('root', root, '库', null);
    const mark = await t.app.inject({
      method: 'POST',
      url: '/api/fs/tag',
      payload: { path: child, level: 'work' },
    });
    assert.equal(mark.statusCode, 200);
    const project = t.store.createCategory('配乐', 'category')!;
    const markProject = await t.app.inject({
      method: 'POST',
      url: '/api/fs/tag',
      payload: { path: projectDir, level: 'category', categoryId: project.id },
    });
    assert.equal(markProject.statusCode, 200);
    t.store.db.prepare('INSERT INTO works(work_key, title, asset_count) VALUES(?, ?, 1)').run(child, '子目录');

    const res = await t.app.inject({ method: 'GET', url: `/api/fs/list?path=${encodeURIComponent(root)}` });
    assert.equal(res.statusCode, 200);
    const body = res.json() as {
      entries: {
        name: string;
        isDir: boolean;
        role: string | null;
        level: string | null;
        categoryId: number | null;
        workId: number | null;
      }[];
      roots: string[];
    };
    assert.deepEqual(body.roots, [root]);
    const dirEntry = body.entries.find((e) => e.name === '子目录');
    assert.ok(dirEntry?.isDir);
    assert.equal(dirEntry.level, 'work');
    assert.ok(typeof dirEntry.workId === 'number');
    const projectEntry = body.entries.find((e) => e.name === '分类目录');
    assert.equal(projectEntry?.level, 'category');
    assert.equal(projectEntry?.categoryId, project.id);

    // 文件自带角色，客户端据此决定用播放器 / 浮层 / 文本页打开
    const fileEntry = body.entries.find((e) => e.name === 'note.txt');
    assert.ok(fileEntry && !fileEntry.isDir);
    assert.equal(fileEntry.role, 'note');

    const outside = await t.app.inject({ method: 'GET', url: `/api/fs/list?path=${encodeURIComponent(t.dir)}` });
    assert.equal(outside.statusCode, 400);

    const missingPath = await t.app.inject({ method: 'GET', url: '/api/fs/list' });
    assert.equal(missingPath.statusCode, 400);
  } finally {
    await t.close();
  }
});

test('目录标记：内部已有作品或分类时，外层不能再标', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const group = join(root, '分组');
    const workDir = join(group, '作品A');
    const projectDir = join(group, '分类A');
    await mkdir(workDir, { recursive: true });
    await mkdir(projectDir, { recursive: true });
    t.store.setFolder('root', root, '库', null);
    const cls = t.store.createCategory('配乐', 'category')!;

    assert.equal(
      (await t.app.inject({ method: 'POST', url: '/api/fs/tag', payload: { path: workDir, level: 'work' } }))
        .statusCode,
      200,
    );
    assert.equal(
      (
        await t.app.inject({
          method: 'POST',
          url: '/api/fs/tag',
          payload: { path: projectDir, level: 'category', categoryId: cls.id },
        })
      ).statusCode,
      200,
    );

    const asWork = await t.app.inject({
      method: 'POST',
      url: '/api/fs/tag',
      payload: { path: group, level: 'work' },
    });
    assert.equal(asWork.statusCode, 400);
    assert.match((asWork.json() as { error: string }).error, /内部已有/);

    const asProject = await t.app.inject({
      method: 'POST',
      url: '/api/fs/tag',
      payload: { path: group, level: 'category', categoryId: cls.id },
    });
    assert.equal(asProject.statusCode, 400);

    const parent = join(root, '新分组');
    const child = join(parent, '子目录');
    await mkdir(child, { recursive: true });
    const batch = await t.app.inject({
      method: 'POST',
      url: '/api/fs/tag',
      payload: {
        items: [
          { path: parent, level: 'work' },
          { path: child, level: 'work' },
        ],
      },
    });
    assert.equal(batch.statusCode, 400);
    assert.match((batch.json() as { error: string }).error, /父子目录/);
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
