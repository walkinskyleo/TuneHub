import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeTestApp } from '../helpers/app.js';
import { exists } from '../../src/platform/fsops.js';

interface ScanBody {
  issues: {
    detector: string;
    path: string;
    level: string;
    reason: string;
    group?: { id: string; total: number; keeper: string; size: number };
  }[];
  stats: { dirs: number; files: number; issues: number; roots: string[]; byDetector: Record<string, number> };
}

test('整理体检：空目录 / 空文件 / 名字 / 重复都能查出来', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const song = join(root, '歌A');
    await mkdir(song, { recursive: true });
    await mkdir(join(root, '空目录'), { recursive: true });

    await writeFile(join(song, '空.wav'), '');
    const same = Buffer.from('same-content-1234');
    await writeFile(join(song, 'a.wav'), same);
    await writeFile(join(root, 'b.wav'), same);
    await writeFile(join(root, ' 前后空格.wav'), 'x');

    t.store.setFolder('root', root, '库', null);

    const res = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    assert.equal(res.statusCode, 200);
    const body = res.json() as ScanBody;

    assert.deepEqual(body.stats.roots, [root]);
    assert.equal(body.stats.files, 4);

    const paths = (id: string) => body.issues.filter((i) => i.detector === id).map((i) => i.path);
    assert.ok(paths('empty-dir').includes(join(root, '空目录')));
    assert.ok(paths('empty-file').includes(join(song, '空.wav')));
    assert.ok(paths('bad-name').some((p) => p.endsWith(' 前后空格.wav')));
    // 两份内容完全相同，至少有一份被标成重复
    assert.ok(paths('duplicate').length >= 1);
    // 重复项带同一组信息，界面据此收成一条
    const dups = body.issues.filter((i) => i.detector === 'duplicate');
    assert.ok(dups.every((i) => i.group && i.group.total >= 2 && i.group.keeper));
    assert.equal(new Set(dups.map((i) => i.group!.id)).size, 1);
    assert.equal(body.stats.issues, body.issues.length);
  } finally {
    await t.close();
  }
});

test('整理体检：没有资料库时返回空，越界路径 400', async () => {
  const t = await makeTestApp();
  try {
    const empty = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    assert.equal(empty.statusCode, 200);
    const body = empty.json() as ScanBody;
    assert.equal(body.stats.roots.length, 0);
    assert.equal(body.issues.length, 0);

    const root = join(t.dir, 'lib');
    await mkdir(root, { recursive: true });
    t.store.setFolder('root', root, '库', null);

    const outside = await t.app.inject({
      method: 'POST',
      url: '/api/organize/scan',
      payload: { roots: [t.dir] },
    });
    assert.equal(outside.statusCode, 400);
  } finally {
    await t.close();
  }
});

test('整理规范：默认值可读，非法子目录名 400', async () => {
  const t = await makeTestApp();
  try {
    const got = await t.app.inject({ method: 'GET', url: '/api/organize/profile' });
    assert.equal(got.statusCode, 200);
    const body = got.json() as { profile: { subdirs: { name: string }[] }; detectors: { id: string }[] };
    assert.ok(body.profile.subdirs.some((s) => s.name === '分轨'));
    assert.ok(body.detectors.some((d) => d.id === 'empty-dir'));

    const bad = await t.app.inject({
      method: 'PUT',
      url: '/api/organize/profile',
      payload: { subdirs: [{ name: 'a/b' }] },
    });
    assert.equal(bad.statusCode, 400);

    const ok = await t.app.inject({
      method: 'PUT',
      url: '/api/organize/profile',
      payload: { subdirs: [{ name: '母带', roles: ['audio'], required: true }], maxDepth: 4 },
    });
    assert.equal(ok.statusCode, 200);
    const saved = ok.json() as { profile: { subdirs: { name: string }[]; maxDepth: number } };
    assert.equal(saved.profile.subdirs[0].name, '母带');
    assert.equal(saved.profile.maxDepth, 4);
  } finally {
    await t.close();
  }
});

test('整理执行：改名与进回收站，撤销后完全复原', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const song = join(root, '歌A');
    await mkdir(song, { recursive: true });
    const spaced = join(root, ' 前后空格.wav');
    const empty = join(root, '空.wav');
    await writeFile(spaced, 'x');
    await writeFile(empty, '');
    t.store.setFolder('root', root, '库', null);

    const scanned = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    const scan = scanned.json() as {
      scanId: string;
      issues: { detector: string; path: string }[];
    };
    const keys = scan.issues
      .filter((i) => i.detector === 'bad-name' || i.detector === 'empty-file')
      .map((i) => `${i.detector}|${i.path}`);
    assert.equal(keys.length, 2);

    const planned = await t.app.inject({
      method: 'POST',
      url: '/api/organize/plan',
      payload: { scanId: scan.scanId, keys },
    });
    assert.equal(planned.statusCode, 200);
    const plan = planned.json() as { planId: string; steps: { id: string }[]; conflicts: unknown[]; total: number };
    assert.equal(plan.conflicts.length, 0);
    assert.equal(plan.steps.length, 2);

    const applied = await t.app.inject({
      method: 'POST',
      url: '/api/organize/apply',
      payload: { planId: plan.planId },
    });
    assert.equal(applied.statusCode, 200);
    const result = applied.json() as { batchId: string; done: number; failed: number };
    assert.equal(result.done, 2);
    assert.equal(result.failed, 0);

    // 改名生效、空文件进了回收站
    assert.equal(await exists(join(root, '前后空格.wav')), true);
    assert.equal(await exists(spaced), false);
    assert.equal(await exists(empty), false);
    assert.equal(await exists(join(root, '.tunethub-trash', result.batchId, '空.wav')), true);

    // 同一份计划不能执行第二次
    const again = await t.app.inject({
      method: 'POST',
      url: '/api/organize/apply',
      payload: { planId: plan.planId },
    });
    assert.equal(again.statusCode, 409);

    const batches = await t.app.inject({ method: 'GET', url: '/api/organize/batches' });
    const list = batches.json() as { items: { batchId: string; done: number; undone: boolean }[] };
    assert.ok(list.items.some((b) => b.batchId === result.batchId && b.done === 2 && !b.undone));

    const undone = await t.app.inject({
      method: 'POST',
      url: '/api/organize/undo',
      payload: { batchId: result.batchId },
    });
    assert.equal(undone.statusCode, 200);
    assert.equal((undone.json() as { done: number; failed: number }).done, 2);

    // 全部回到原位
    assert.equal(await exists(spaced), true);
    assert.equal(await exists(empty), true);
    assert.equal(await exists(join(root, '前后空格.wav')), false);
    // 回收站搬空了就整体删掉，不留空目录
    assert.equal(await exists(join(root, '.tunethub-trash')), false);

    const after = await t.app.inject({ method: 'GET', url: '/api/organize/batches' });
    const afterList = after.json() as { items: { batchId: string; undone: boolean }[] };
    assert.equal(afterList.items.find((b) => b.batchId === result.batchId)?.undone, true);
  } finally {
    await t.close();
  }
});

test('回收站：列出已删除文件，可单条还原', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    await mkdir(join(root, '歌A'), { recursive: true });
    const empty = join(root, '歌A', '空.wav');
    await writeFile(empty, '');
    t.store.setFolder('root', root, '库', null);

    const scanned = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    const scan = scanned.json() as {
      scanId: string;
      issues: { detector: string; path: string }[];
    };
    const key = `empty-file|${empty}`;

    const planned = await t.app.inject({
      method: 'POST',
      url: '/api/organize/plan',
      payload: { scanId: scan.scanId, keys: [key] },
    });
    const plan = planned.json() as { planId: string };
    const applied = await t.app.inject({
      method: 'POST',
      url: '/api/organize/apply',
      payload: { planId: plan.planId },
    });
    assert.equal(applied.statusCode, 200);
    assert.equal(await exists(empty), false);

    const listed = await t.app.inject({ method: 'GET', url: '/api/organize/trash' });
    assert.equal(listed.statusCode, 200);
    const trash = listed.json() as {
      total: number;
      size: number;
      batches: { batchId: string; size: number; items: { id: number; fromPath: string; exists: boolean }[] }[];
    };
    assert.equal(trash.total, 1);
    assert.equal(trash.batches.length, 1);
    const item = trash.batches[0].items[0];
    assert.equal(item.fromPath, empty);
    assert.equal(item.exists, true);

    const restored = await t.app.inject({
      method: 'POST',
      url: '/api/organize/trash/restore',
      payload: { ids: [item.id] },
    });
    assert.equal(restored.statusCode, 200);
    assert.equal((restored.json() as { done: number }).done, 1);
    assert.equal(await exists(empty), true);

    const after = await t.app.inject({ method: 'GET', url: '/api/organize/trash' });
    assert.equal((after.json() as { total: number }).total, 0);
    // 中途的空目录（歌A）也要一起清掉，.tunethub-trash 本身也不该留下
    assert.equal(await exists(join(root, '.tunethub-trash')), false);

    // 已经空了，再清空要拒绝（不会去调系统回收站）
    const emptyAgain = await t.app.inject({ method: 'POST', url: '/api/organize/trash/empty', payload: {} });
    assert.equal(emptyAgain.statusCode, 400);
  } finally {
    await t.close();
  }
});

test('回收站：列清单时顺手清掉遗留的空目录，有文件的不动', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const trashRoot = join(root, '.tunethub-trash', '20260101-000000');
    await mkdir(join(trashRoot, '旧的'), { recursive: true });
    const keep = join(trashRoot, '有文件');
    await mkdir(keep, { recursive: true });
    await writeFile(join(keep, 'a.wav'), 'x');
    t.store.setFolder('root', root, '库', null);

    const res = await t.app.inject({ method: 'GET', url: '/api/organize/trash' });
    assert.equal(res.statusCode, 200);

    assert.equal(await exists(join(trashRoot, '旧的')), false);
    assert.equal(await exists(join(keep, 'a.wav')), true);
  } finally {
    await t.close();
  }
});

test('回收站：删掉的空目录留在回收站里，能还原', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    const oldDir = join(root, '旧目录');
    await mkdir(oldDir, { recursive: true });
    await writeFile(join(root, 'a.txt'), 'x');
    t.store.setFolder('root', root, '库', null);

    const scanned = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    const scan = scanned.json() as {
      scanId: string;
      issues: { detector: string; path: string }[];
    };
    const key = `empty-dir|${oldDir}`;
    assert.ok(scan.issues.some((i) => `${i.detector}|${i.path}` === key));

    const planned = await t.app.inject({
      method: 'POST',
      url: '/api/organize/plan',
      payload: { scanId: scan.scanId, keys: [key] },
    });
    const plan = planned.json() as { planId: string };
    const applied = await t.app.inject({
      method: 'POST',
      url: '/api/organize/apply',
      payload: { planId: plan.planId },
    });
    assert.equal(applied.statusCode, 200);
    const { batchId, done } = applied.json() as { batchId: string; done: number };
    assert.equal(done, 1);

    // 关键：删掉的空目录本身必须落在回收站里
    const trashed = join(root, '.tunethub-trash', batchId, '旧目录');
    assert.equal(await exists(trashed), true);

    // 列清单（会顺手收空壳）也不能把它删掉
    const listed = await t.app.inject({ method: 'GET', url: '/api/organize/trash' });
    const trash = listed.json() as {
      total: number;
      batches: { items: { id: number; exists: boolean }[] }[];
    };
    assert.equal(trash.total, 1);
    assert.equal(trash.batches[0].items[0].exists, true);
    assert.equal(await exists(trashed), true);

    const restored = await t.app.inject({
      method: 'POST',
      url: '/api/organize/trash/restore',
      payload: { ids: [trash.batches[0].items[0].id] },
    });
    assert.equal((restored.json() as { done: number }).done, 1);
    assert.equal(await exists(oldDir), true);
    assert.equal(await exists(join(root, '.tunethub-trash')), false);
  } finally {
    await t.close();
  }
});

test('重复文件：可以指定保留哪一份', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    await mkdir(join(root, '一'), { recursive: true });
    await mkdir(join(root, '二'), { recursive: true });
    const bytes = Buffer.from('same-bytes');
    const a = join(root, 'a.wav');
    const b = join(root, '一', 'b.wav');
    const c = join(root, '二', 'c.wav');
    await writeFile(a, bytes);
    await writeFile(b, bytes);
    await writeFile(c, bytes);
    t.store.setFolder('root', root, '库', null);

    const scanned = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    const scan = scanned.json() as {
      scanId: string;
      issues: { detector: string; path: string; group?: { id: string; members: string[] } }[];
    };
    const dups = scan.issues.filter((i) => i.detector === 'duplicate');
    assert.equal(dups.length, 2); // 默认留最浅的 a
    const group = dups[0].group!;
    assert.deepEqual([...group.members].sort(), [a, b, c].sort());

    const keys = dups.map((i) => `${i.detector}|${i.path}`);
    const planned = await t.app.inject({
      method: 'POST',
      url: '/api/organize/plan',
      payload: { scanId: scan.scanId, keys, keep: { [group.id]: b } },
    });
    assert.equal(planned.statusCode, 200);
    const plan = planned.json() as { planId: string; steps: { from: string }[]; conflicts: unknown[] };
    assert.equal(plan.conflicts.length, 0);
    assert.deepEqual(plan.steps.map((s) => s.from).sort(), [a, c].sort());

    const applied = await t.app.inject({
      method: 'POST',
      url: '/api/organize/apply',
      payload: { planId: plan.planId },
    });
    const result = applied.json() as { done: number; trashed: number };
    assert.equal(result.done, 2);
    assert.equal(result.trashed, 2);

    // 用户选的那份留下，另外两份进回收站
    assert.equal(await exists(b), true);
    assert.equal(await exists(a), false);
    assert.equal(await exists(c), false);
  } finally {
    await t.close();
  }
});

test('整理计划：目标已存在时进冲突清单，不执行', async () => {
  const t = await makeTestApp();
  try {
    const root = join(t.dir, 'lib');
    await mkdir(root, { recursive: true });
    await writeFile(join(root, ' 重名.wav'), 'a');
    await writeFile(join(root, '重名.wav'), 'b'); // 清理后的目标已经存在
    t.store.setFolder('root', root, '库', null);

    const scanned = await t.app.inject({ method: 'POST', url: '/api/organize/scan', payload: {} });
    const scan = scanned.json() as { scanId: string; issues: { detector: string; path: string }[] };
    const key = `bad-name|${join(root, ' 重名.wav')}`;
    assert.ok(scan.issues.some((i) => `${i.detector}|${i.path}` === key));

    const planned = await t.app.inject({
      method: 'POST',
      url: '/api/organize/plan',
      payload: { scanId: scan.scanId, keys: [key] },
    });
    const plan = planned.json() as { planId: string; steps: unknown[]; conflicts: { conflict?: string }[] };
    assert.equal(plan.steps.length, 0);
    assert.equal(plan.conflicts.length, 1);
    assert.match(plan.conflicts[0].conflict ?? '', /目标已存在/);
  } finally {
    await t.close();
  }
});
