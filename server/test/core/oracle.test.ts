import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { metaCacheFromIndex, reconcileAll } from '../../src/index/reconcile.js';
import { EXTRACTOR_VERSION } from '../../src/db/schema.js';
import { buildOracle, formatOracleSummary, indexFromStore } from '../../src/index/oracle.js';
import { discoverWorkDirs, discoverUnder } from '../../src/index/extract.js';
import { diffIndexes, formatDiff } from '../../src/index/snapshot.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

/**
 * 基线测试：新内核 reconcileAll 跑完，读库得到的作品快照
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
      [join(root, '1.已发布')]: 'unmarked' as const,
      [join(root, '2.demo')]: 'unmarked' as const,
      [join(root, '1.已发布', '01.歌一')]: 'work' as const,
      [join(root, '1.已发布', '02.歌二')]: 'work' as const,
      [join(root, '2.demo', '03.歌三')]: 'work' as const,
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
      assert.equal(firstWork.files.find((f) => f.rel === '歌词.lrc')?.textContent, '[00:00]测试歌词');
      assert.ok(firstWork.files.find((f) => f.rel === '人声.wav')?.meta?.duration);
    } finally {
      store.db.close();
    }
  } finally {
    await rmTemp(root);
  }
});

test('嵌套 work 标记：外层生效，内层被记录为冲突且不会进入索引', async () => {
  const root = await makeTempRoot();
  try {
    const outer = join(root, '外层歌');
    const inner = join(outer, '内层歌');
    await writeFileAt(root, '外层歌/a.wav', wavBuffer(0.1));
    await writeFileAt(root, '外层歌/内层歌/b.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [outer]: 'work' as const,
      [inner]: 'work' as const,
    };

    const d = await discoverWorkDirs([root], levels);
    assert.deepEqual(
      d.works.map((w) => w.dir),
      [outer],
    );
    assert.deepEqual(d.conflicts, [{ outer, inner }]);
  } finally {
    await rmTemp(root);
  }
});

test('深层嵌套：外层 work 生效，内层不进入索引', async () => {
  const root = await makeTempRoot();
  try {
    const outer = join(root, '外层歌');
    const deep = join(outer, '创作证明', '新建文件夹', '工程A');
    await writeFileAt(root, '外层歌/a.wav', wavBuffer(0.1));
    await writeFileAt(root, '外层歌/创作证明/新建文件夹/工程A/b.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [outer]: 'work' as const,
      [deep]: 'work' as const,
    };

    const d = await discoverWorkDirs([root], levels);
    assert.deepEqual(
      d.works.map((w) => w.dir),
      [outer],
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

test('discoverUnder：单作品子树只返回该作品', async () => {
  const root = await makeTempRoot();
  try {
    const outer = join(root, '外层歌');
    const deep = join(outer, '创作证明', '新建文件夹', '工程A');
    await writeFileAt(root, '外层歌/a.wav', wavBuffer(0.1));
    await writeFileAt(root, '外层歌/创作证明/新建文件夹/工程A/b.wav', wavBuffer(0.1));

    const levels = {
      [root]: 'root' as const,
      [outer]: 'work' as const,
      [deep]: 'work' as const,
    };

    const d = await discoverUnder(outer, levels);
    assert.deepEqual(
      d.works.map((w) => w.dir),
      [outer],
    );
  } finally {
    await rmTemp(root);
  }
});
