import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/core/db.js';
import { indexWorkCount, listIndexWorkKeys } from '../../src/core/reconcile.js';
import { IndexQueue, covers, mergeScopes } from '../../src/core/queue.js';
import type { IndexProgress, IndexScope } from '../../src/core/queue.js';
import { createIndexWatcher, innermostSongAncestor } from '../../src/core/watcher.js';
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
  await writeFileAt(root, '1.已发布/01.歌一/人声.wav', wavBuffer(0.1));
  await writeFileAt(root, '1.已发布/01.歌一/封面.jpg', 'fake-jpeg');
  await writeFileAt(root, '1.已发布/02.歌二/伴奏.wav', wavBuffer(0.1));
  await writeFileAt(root, '2.demo/03.歌三/母带.wav', wavBuffer(0.1));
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

function newQueue(f: Fixture, onProgress?: (p: IndexProgress) => void): IndexQueue {
  return new IndexQueue(f.store, {
    roots: () => [f.root],
    levels: () => f.levels,
    types: f.store.extTypeMap(),
    onProgress,
  });
}

async function waitFor(cond: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor 超时');
    await new Promise((r) => setTimeout(r, 50));
  }
}

test('mergeScopes：all > roots 并集 > tree > work > remove-work', () => {
  const tree1: IndexScope = { kind: 'tree', dir: 'C:\\lib\\a', status: 'x' };
  const work1: IndexScope = { kind: 'work', folderPath: 'C:\\lib\\a\\s1' };
  const work2: IndexScope = { kind: 'work', folderPath: 'C:\\lib\\b\\s2' };

  assert.deepEqual(mergeScopes([work1], tree1), [tree1]);
  assert.equal(mergeScopes([work1], tree1).length, 1);
  const withOther = mergeScopes([work1, work2], tree1);
  assert.equal(withOther.length, 2);
  assert.ok(withOther.includes(tree1));

  const roots: IndexScope = { kind: 'roots', roots: ['C:\\lib\\a'] };
  const roots2: IndexScope = { kind: 'roots', roots: ['C:\\lib\\b'] };
  const merged = mergeScopes([roots], roots2);
  assert.deepEqual(merged, [{ kind: 'roots', roots: ['C:\\lib\\a', 'C:\\lib\\b'] }]);

  assert.deepEqual(mergeScopes([work1], { kind: 'all' }), [{ kind: 'all' }]);
  assert.equal(mergeScopes([{ kind: 'all' }], work1).length, 1);

  // remove-work 不被同目录 work 覆盖（删除优先）
  const remove: IndexScope = { kind: 'remove-work', folderPath: 'C:\\lib\\a\\s1' };
  assert.equal(covers(work1, remove), true);
});

test('队列：单作品 scope 只写一首，tree scope 写整棵子树', async () => {
  const f = await fixture();
  try {
    const progress: IndexProgress[] = [];
    const queue = newQueue(f, (p) => progress.push(p));

    queue.enqueue({ kind: 'work', folderPath: f.song2 });
    await queue.drain();
    assert.equal(indexWorkCount(f.store), 1);
    assert.equal(listIndexWorkKeys(f.store)[0].workKey, f.song2);

    queue.enqueue({ kind: 'tree', dir: f.cat1, status: '已发布' });
    await queue.drain();
    assert.equal(indexWorkCount(f.store), 2);
    assert.ok(progress.some((p) => p.phase === 'done'));
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('队列：tree 覆盖 work，不重复扫', async () => {
  const f = await fixture();
  try {
    let batches = 0;
    const queue = newQueue(f, (p) => {
      if (p.phase === 'done') batches++;
    });
    queue.enqueue({ kind: 'work', folderPath: f.song1 });
    queue.enqueue({ kind: 'tree', dir: f.cat1, status: '已发布' });
    queue.enqueue({ kind: 'work', folderPath: f.song1 });
    assert.equal(queue.status().pending, 1);
    await queue.drain();
    assert.equal(batches, 1);
    assert.equal(indexWorkCount(f.store), 2);
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('队列：目录被删除后 remove-work 清掉作品', async () => {
  const f = await fixture();
  try {
    const queue = newQueue(f);
    queue.enqueue({ kind: 'tree', dir: f.cat1, status: '已发布' });
    await queue.drain();
    assert.equal(indexWorkCount(f.store), 2);

    await rm(f.song2, { recursive: true });
    queue.enqueue({ kind: 'remove-work', folderPath: f.song2 });
    await queue.drain();
    assert.equal(indexWorkCount(f.store), 1);
  } finally {
    f.store.db.close();
    await rmTemp(f.root);
  }
});

test('innermostSongAncestor：嵌套标记取内层', () => {
  const levels = {
    'C:\\lib': 'root' as const,
    'C:\\lib\\cat': 'category' as const,
    'C:\\lib\\cat\\outer': 'song' as const,
    'C:\\lib\\cat\\outer\\inner': 'song' as const,
  };
  assert.equal(innermostSongAncestor('C:\\lib\\cat\\outer\\inner\\a.wav', levels), 'C:\\lib\\cat\\outer\\inner');
  assert.equal(innermostSongAncestor('C:\\lib\\cat\\outer\\a.wav', levels), 'C:\\lib\\cat\\outer');
  assert.equal(innermostSongAncestor('C:\\lib\\cat\\nope\\a.wav', levels), null);
});

test('watcher：改文件产出 work scope，删目录产出 remove-work', async () => {
  const f = await fixture();
  const scopes: IndexScope[] = [];
  const watcher = createIndexWatcher({
    roots: [f.root],
    levels: () => f.levels,
    onScope: (s) => scopes.push(s),
    debounceMs: 40,
  });
  try {
    // 等初始目录监听装好
    await new Promise((r) => setTimeout(r, 150));

    await writeFileAt(f.root, '1.已发布/01.歌一/人声.wav', wavBuffer(0.8));
    await waitFor(() => scopes.some((s) => s.kind === 'work' && s.folderPath === f.song1));

    await rm(f.song3, { recursive: true });
    await waitFor(() => scopes.some((s) => s.kind === 'remove-work' && s.folderPath === f.song3));
  } finally {
    watcher.close();
    f.store.db.close();
    await rmTemp(f.root);
  }
});
