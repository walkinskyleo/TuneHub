import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/core/db.js';
import { extractWork } from '../../src/core/extract.js';
import { buildOracleIndex } from '../../src/core/oracle.js';
import {
  indexSnapshotFromIndex,
  indexWorkCount,
  listIndexWorkKeys,
  reconcileAll,
  reconcileTree,
  reconcileWork,
} from '../../src/core/reconcile.js';
import type { IndexWorkRow } from '../../src/core/reconcile.js';
import { diffIndexes, formatDiff } from '../../src/core/snapshot.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

interface Fixture {
  root: string;
  cat1: string;
  cat2: string;
  song1: string;
  song2: string;
  song3: string;
  levels: Record<string, 'root' | 'category' | 'song'>;
  store: Store;
}

async function fixture(): Promise<Fixture> {
  const root = await makeTempRoot();
  const cat1 = join(root, '1.已发布');
  const cat2 = join(root, '2.demo');
  const song1 = join(cat1, '01.歌一');
  const song2 = join(cat1, '02.歌二');
  const song3 = join(cat2, '03.歌三');

  await writeFileAt(root, '1.已发布/01.歌一/人声.wav', wavBuffer(0.2));
  await writeFileAt(root, '1.已发布/01.歌一/封面.jpg', 'fake-jpeg');
  await writeFileAt(root, '1.已发布/01.歌一/歌词.lrc', '[00:00]测试歌词');
  await writeFileAt(root, '1.已发布/02.歌二/伴奏.wav', wavBuffer(0.2));
  await writeFileAt(root, '2.demo/03.歌三/母带.wav', wavBuffer(0.2));

  const levels = {
    [root]: 'root' as const,
    [cat1]: 'category' as const,
    [cat2]: 'category' as const,
    [song1]: 'song' as const,
    [song2]: 'song' as const,
    [song3]: 'song' as const,
  };

  await mkdir(join(root, '.data'), { recursive: true });
  const store = new Store(join(root, '.data', 'tunehub.db'));
  store.seedExtTypes();
  return { root, cat1, cat2, song1, song2, song3, levels, store };
}

function workRow(store: Store, workKey: string): IndexWorkRow {
  return store.db.prepare('SELECT * FROM works WHERE work_key = ?').get(workKey) as IndexWorkRow;
}

function assetSize(store: Store, path: string): number | null {
  const r = store.db.prepare('SELECT size FROM assets WHERE path = ?').get(path) as { size: number } | undefined;
  return r?.size ?? null;
}

test('reconcileAll ≡ oracle，第二次执行幂等（作品 id 不变）', async () => {
  const f = await fixture();
  try {
    const first = await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    assert.equal(first.works.length, 3);
    assert.equal(first.removed, 0);
    assert.equal(indexWorkCount(f.store), 3);

    const oracle = await buildOracleIndex({ roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const diff = diffIndexes(oracle, indexSnapshotFromIndex(f.store));
    assert.equal(diff.equality, true, formatDiff(diff));

    const row = workRow(f.store, f.song1);
    assert.equal(row.asset_count, 3);
    assert.ok(row.cover_asset_id, '封面应被记录');
    assert.ok(row.total_duration && row.total_duration > 0.1, '总时长应被统计');
    assert.equal(row.extractor_version, 1);

    const idsBefore = new Map(listIndexWorkKeys(f.store).map((r) => [r.workKey, r.id]));
    const second = await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    assert.equal(second.removed, 0);
    const idsAfter = new Map(listIndexWorkKeys(f.store).map((r) => [r.workKey, r.id]));
    assert.deepEqual([...idsAfter.entries()].sort(), [...idsBefore.entries()].sort());
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('子树 reconcile 只动 scope 内的作品，且结果与 oracle 一致', async () => {
  const f = await fixture();
  try {
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const idSong1 = workRow(f.store, f.song1).id;
    const idSong3 = workRow(f.store, f.song3).id;

    // 改内容、删一个资产、加一个资产（都在 01.歌一 这个 scope 内）
    await writeFileAt(f.root, '1.已发布/01.歌一/人声.wav', wavBuffer(0.5));
    await rm(join(f.song1, '歌词.lrc'));
    await writeFileAt(f.root, '1.已发布/01.歌一/新笔记.txt', '新增的笔记');

    const result = await reconcileTree(f.store, {
      dir: f.cat1,
      status: '已发布',
      levels: f.levels,
      types: f.store.extTypeMap(),
    });
    assert.equal(result.works.length, 2);
    assert.equal(result.removed, 0);

    const oracle = await buildOracleIndex({ roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const diff = diffIndexes(oracle, indexSnapshotFromIndex(f.store));
    assert.equal(diff.equality, true, formatDiff(diff));

    // scope 外的作品 id 不动，scope 内的作品 id 也保持（原地更新）
    assert.equal(workRow(f.store, f.song3).id, idSong3);
    assert.equal(workRow(f.store, f.song1).id, idSong1);
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('文件改名：作品 id 不变，资产路径更新', async () => {
  const f = await fixture();
  try {
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const id = workRow(f.store, f.song1).id;

    await rename(join(f.song1, '人声.wav'), join(f.song1, '主人声.wav'));
    await reconcileTree(f.store, { dir: f.cat1, status: '已发布', levels: f.levels, types: f.store.extTypeMap() });

    assert.equal(workRow(f.store, f.song1).id, id);
    const paths = (
      f.store.db.prepare('SELECT path FROM assets WHERE work_id = ?').all(id) as { path: string }[]
    ).map((r) => r.path);
    assert.ok(paths.includes(join(f.song1, '主人声.wav')));
    assert.ok(!paths.includes(join(f.song1, '人声.wav')));

    const oracle = await buildOracleIndex({ roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    assert.equal(diffIndexes(oracle, indexSnapshotFromIndex(f.store)).equality, true);
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('新标记的作品进入索引，既有作品 id 不变', async () => {
  const f = await fixture();
  try {
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const idsBefore = new Map(listIndexWorkKeys(f.store).map((r) => [r.workKey, r.id]));

    const newSong = join(f.cat1, '03.新标记');
    await writeFileAt(f.root, '1.已发布/03.新标记/新.wav', wavBuffer(0.15));
    f.levels[newSong] = 'song';

    const result = await reconcileTree(f.store, {
      dir: f.root,
      status: null,
      levels: f.levels,
      types: f.store.extTypeMap(),
    });
    assert.equal(result.works.length, 4);
    for (const [key, id] of idsBefore) assert.equal(workRow(f.store, key).id, id);
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('manual_* 不被重扫覆盖，派生列照常刷新', async () => {
  const f = await fixture();
  try {
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    f.store.db.prepare('UPDATE works SET manual_title = ?, manual_status = ? WHERE work_key = ?').run(
      '手填标题',
      '人工分类',
      f.song1,
    );

    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const row = workRow(f.store, f.song1);
    assert.equal(row.manual_title, '手填标题');
    assert.equal(row.manual_status, '人工分类');
    // 派生列仍来自目录，不被 manual 值污染
    assert.equal(row.derived_status, '已发布');
    assert.equal(row.title, '01.歌一');
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('崩溃注入：单作品事务回滚，不留半新半旧', async () => {
  const f = await fixture();
  try {
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const id = workRow(f.store, f.song1).id;
    const oldSize = assetSize(f.store, join(f.song1, '人声.wav'));
    assert.ok(oldSize);

    await writeFileAt(f.root, '1.已发布/01.歌一/人声.wav', wavBuffer(0.6));
    const snapshot = await extractWork(f.song1, '已发布', f.store.extTypeMap());
    const newSize = snapshot.files.find((x) => x.rel === '人声.wav')?.size;
    assert.ok(newSize && newSize !== oldSize);

    assert.throws(
      () =>
        reconcileWork(f.store, snapshot, {
          hooks: {
            afterAssetsInsert: () => {
              throw new Error('injected-crash');
            },
          },
        }),
      /injected-crash/,
    );

    // 事务回滚：旧资产与旧统计仍在
    assert.equal(assetSize(f.store, join(f.song1, '人声.wav')), oldSize);
    assert.equal(workRow(f.store, f.song1).asset_count, 3);

    // 正常重跑后收敛
    reconcileWork(f.store, snapshot);
    assert.equal(assetSize(f.store, join(f.song1, '人声.wav')), newSize);
    assert.equal(workRow(f.store, f.song1).id, id);
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('嵌套 song：外层与内层各自成作品，外层资产不含内层文件', async () => {
  const root = await makeTempRoot();
  let store: Store | null = null;
  try {
    const cat = join(root, '1.已发布');
    const outer = join(cat, '专辑');
    const inner = join(outer, '01.曲');
    await writeFileAt(root, '1.已发布/专辑/封面.jpg', 'fake-jpeg');
    await writeFileAt(root, '1.已发布/专辑/01.曲/人声.wav', wavBuffer(0.2));
    await writeFileAt(root, '1.已发布/专辑/01.曲/歌词.lrc', '[00:00]词');

    const levels = {
      [root]: 'root' as const,
      [cat]: 'category' as const,
      [outer]: 'song' as const,
      [inner]: 'song' as const,
    };
    await mkdir(join(root, '.data'), { recursive: true });
    store = new Store(join(root, '.data', 'tunehub.db'));
    store.seedExtTypes();

    await reconcileAll(store, { roots: [root], levels, types: store.extTypeMap() });
    const rows = store.db
      .prepare('SELECT work_key, title, asset_count FROM works ORDER BY title')
      .all() as Array<{ work_key: string; title: string; asset_count: number }>;
    assert.deepEqual(
      rows.map((r) => r.title),
      ['01.曲', '专辑'],
    );
    assert.equal(rows.find((r) => r.work_key === outer)?.asset_count, 1);
    assert.equal(rows.find((r) => r.work_key === inner)?.asset_count, 2);

    const expected = await buildOracleIndex({ roots: [root], levels, types: store.extTypeMap() });
    const d = diffIndexes(expected, indexSnapshotFromIndex(store));
    assert.equal(d.equality, true, formatDiff(d));
  } finally {
    store?.db.close();
    await rmTemp(root);
  }
});

test('手动封面按相对路径在重扫后保留，文件消失回退默认封面', async () => {
  const f = await fixture();
  try {
    await writeFileAt(f.root, '1.已发布/01.歌一/海报.png', 'fake-png');
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });

    const id = workRow(f.store, f.song1).id;
    const poster = f.store.db
      .prepare('SELECT id, rel_path FROM assets WHERE work_id = ? AND rel_path = ?')
      .get(id, '海报.png') as { id: number; rel_path: string };
    assert.ok(poster?.id, '海报应被索引');

    const updated = f.store.setWorkCover(id, poster.id);
    assert.equal(updated?.cover_asset_id, poster.id);
    assert.equal(
      (f.store.db.prepare('SELECT manual_cover_rel_path v FROM works WHERE id = ?').get(id) as { v: string }).v,
      '海报.png',
    );

    // 重扫会重建 assets、asset id 变化，但封面仍应解析回同一张图
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const coverAfter = f.store.db
      .prepare('SELECT a.rel_path FROM works w JOIN assets a ON a.id = w.cover_asset_id WHERE w.id = ?')
      .get(id) as { rel_path: string };
    assert.equal(coverAfter.rel_path, '海报.png');

    // 选中的图被删除：回退到目录里的 cover 角色图
    await rm(join(f.song1, '海报.png'));
    await reconcileAll(f.store, { roots: [f.root], levels: f.levels, types: f.store.extTypeMap() });
    const fallback = f.store.db
      .prepare('SELECT a.rel_path FROM works w JOIN assets a ON a.id = w.cover_asset_id WHERE w.id = ?')
      .get(id) as { rel_path: string };
    assert.equal(fallback.rel_path, '封面.jpg');

    assert.equal(f.store.setWorkCover(id, 999999), null, '不属于作品的资产不能拿来当封面');
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});
