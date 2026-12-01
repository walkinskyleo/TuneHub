import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/core/db.js';
import { metaCacheFromIndex, reconcileAll } from '../../src/core/reconcile.js';
import { EXTRACTOR_VERSION } from '../../src/core/schema.js';
import { buildOracle, formatOracleSummary, indexFromStore } from '../../src/core/oracle.js';
import { discoverWorkDirs, discoverUnder } from '../../src/core/extract.js';
import { diffIndexes, formatDiff } from '../../src/core/snapshot.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

/**
 * 基线测试：新内核 reconcileAll 跑完，读库得到的快照
 * 必须与 oracle（独立遍历 + 抽取）逐字段一致。
 */
test('oracle 基线：reconcileAll ≡ 磁盘独立重建', async () => {
  const root = await makeTempRoot();
  try {
    await writeFileAt(root, '1.已发布/01.歌一/人声.wav', wavBuffer(0.2));
    await writeFileAt(root, '1.已发布/01.歌一/封面.jpg', 'fake-jpeg');
    await writeFileAt(root, '1.已发布/01.歌一/歌词.lrc', '[00:00]测试歌词');
    await writeFileAt(root, '1.已发布/01.歌一/备注.txt', '一句备注');
    await writeFileAt(root, '1.已发布/01.歌一/片段/鼓.wav', wavBuffer(0.1));
    await writeFileAt(root, '1.已发布/02.歌二/demo.mp3', 'not-a-real-mp3');
    await writeFileAt(root, '2.demo/03.歌三/母带.wav', wavBuffer(0.3));
    await writeFileAt(root, '未标记/x.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [join(root, '1.已发布')]: 'category' as const,
      [join(root, '2.demo')]: 'category' as const,
      [join(root, '1.已发布', '01.歌一')]: 'song' as const,
      [join(root, '1.已发布', '02.歌二')]: 'song' as const,
      [join(root, '2.demo', '03.歌三')]: 'song' as const,
    };

    const dbDir = join(root, '.data');
    await mkdir(dbDir, { recursive: true });
    const store = new Store(join(dbDir, 'tunehub.db'));
    store.seedExtTypes();
    try {
      await reconcileAll(store, {
        roots: [root],
        levels,
        types: store.extTypeMap(),
        cache: metaCacheFromIndex(store),
        extractorVersion: EXTRACTOR_VERSION,
      });
      const legacy = indexFromStore(store);

      const oracle = await buildOracle({ roots: [root], levels, types: store.extTypeMap() });
      console.log(`[oracle] ${formatOracleSummary(oracle)}`);

      const diff = diffIndexes(oracle.index, legacy);
      assert.equal(diff.equality, true, formatDiff(diff));
      assert.equal(oracle.works.length, 3);
      assert.equal(oracle.discovery.conflicts.length, 0);

      const firstWork = oracle.works.find((w) => w.folderPath.endsWith('01.歌一'));
      assert.ok(firstWork, '应找到 01.歌一');
      assert.equal(firstWork.status, '已发布');
      assert.equal(firstWork.files.find((f) => f.rel === '歌词.lrc')?.textContent, '[00:00]测试歌词');
      assert.ok(firstWork.files.find((f) => f.rel === '人声.wav')?.meta?.duration);
    } finally {
      store.db.close();
    }
  } finally {
    await rmTemp(root);
  }
});

test('嵌套 song 标记：内外层各自成作品，嵌套层级被记录', async () => {
  const root = await makeTempRoot();
  try {
    const outer = join(root, '外层歌');
    const inner = join(outer, '内层歌');
    await writeFileAt(root, '外层歌/a.wav', wavBuffer(0.1));
    await writeFileAt(root, '外层歌/内层歌/b.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [outer]: 'song' as const,
      [inner]: 'song' as const,
    };

    const d = await discoverWorkDirs([root], levels);
    assert.deepEqual(
      d.works.map((w) => w.dir).sort(),
      [outer, inner].sort(),
    );
    assert.deepEqual(d.conflicts, [{ outer, inner }]);
  } finally {
    await rmTemp(root);
  }
});

test('深层嵌套：song 标记在未标记中间目录之下也能被发现', async () => {
  const root = await makeTempRoot();
  try {
    const outer = join(root, '外层歌');
    const deep = join(outer, '创作证明', '新建文件夹', '工程A');
    await writeFileAt(root, '外层歌/a.wav', wavBuffer(0.1));
    await writeFileAt(root, '外层歌/创作证明/新建文件夹/工程A/b.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [outer]: 'song' as const,
      [deep]: 'song' as const,
    };

    const d = await discoverWorkDirs([root], levels);
    assert.deepEqual(
      d.works.map((w) => w.dir).sort(),
      [outer, deep].sort(),
    );
  } finally {
    await rmTemp(root);
  }
});

test('未标记目录不产生作品（严格模式）', async () => {
  const root = await makeTempRoot();
  try {
    await writeFileAt(root, '未标记/x.wav', wavBuffer(0.1));

    const d = await discoverWorkDirs([root], { [root]: 'root' });
    assert.equal(d.works.length, 0);
  } finally {
    await rmTemp(root);
  }
});

test('discoverUnder：单作品子树能发现任意深度的嵌套 song', async () => {
  const root = await makeTempRoot();
  try {
    const outer = join(root, '外层歌');
    const deep = join(outer, '创作证明', '新建文件夹', '工程A');
    await writeFileAt(root, '外层歌/a.wav', wavBuffer(0.1));
    await writeFileAt(root, '外层歌/创作证明/新建文件夹/工程A/b.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [outer]: 'song' as const,
      [deep]: 'song' as const,
    };

    const d = await discoverUnder(outer, '已发布', levels);
    assert.deepEqual(
      d.works.map((w) => w.dir).sort(),
      [outer, deep].sort(),
    );
  } finally {
    await rmTemp(root);
  }
});
