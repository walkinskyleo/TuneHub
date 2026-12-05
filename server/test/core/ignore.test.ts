import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { reconcileAll } from '../../src/index/reconcile.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

test('忽略目录：其子树不进入索引，恢复后重新收录', async () => {
  const root = await makeTempRoot();
  await mkdir(join(root, '.data'), { recursive: true });
  const work = join(root, 'Song');
  const cacheDir = join(work, 'cache');
  await writeFileAt(work, 'take.wav', wavBuffer());
  await writeFileAt(cacheDir, 'render.tmp.wav', wavBuffer());
  await mkdir(join(root, 'loose'), { recursive: true });
  await writeFileAt(root, 'loose/random.wav', wavBuffer());

  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    store.setFolder('work', work, null, null, null);
    store.setFolderIgnored(cacheDir, true);
    store.setFolderIgnored(join(root, 'loose'), true);

    await reconcileAll(store, {
      roots: [root],
      levels: store.folderMap(),
      ignored: store.ignoredFolders(),
      extractorVersion: 2,
    });
    const paths = (store.listAssets({ limit: 100 }).map((a) => a.path) as string[]).sort();
    assert.deepEqual(paths, [join(work, 'take.wav')]);
    assert.equal(store.ignoredFolders().has(cacheDir), true);

    store.setFolderIgnored(cacheDir, false);
    store.setFolderIgnored(join(root, 'loose'), false);
    await reconcileAll(store, {
      roots: [root],
      levels: store.folderMap(),
      ignored: store.ignoredFolders(),
      extractorVersion: 2,
    });
    const after = (store.listAssets({ limit: 100 }).map((a) => a.path) as string[]).sort();
    assert.deepEqual(after, [join(work, 'take.wav'), join(cacheDir, 'render.tmp.wav'), join(root, 'loose/random.wav')].sort());
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
