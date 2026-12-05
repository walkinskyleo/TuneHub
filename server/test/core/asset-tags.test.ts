import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { reconcileAll } from '../../src/index/reconcile.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

test('资产标签：按路径打标、筛选、计数、重扫保留和删除级联', async () => {
  const root = await makeTempRoot();
  const assetDir = join(root, 'AssetLibrary');
  const audioPath = await writeFileAt(assetDir, 'track.wav', wavBuffer());
  await mkdir(join(root, '.data'), { recursive: true });
  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    store.setFolder('container', assetDir, null, null, null);
    await reconcileAll(store, { roots: [root], levels: store.folderMap(), extractorVersion: 2 });

    const tags = store.tagsData().tags;
    const a = tags[0]!;
    const b = tags[1]!;
    const set = store.setAssetTags(audioPath, [a.id, b.id]);
    assert.deepEqual(set?.map((t) => t.name), [a.name, b.name]);
    assert.deepEqual(store.assetTags(audioPath).map((t) => t.name), [a.name, b.name]);
    assert.equal(store.listAssets({ tagIds: [a.id] }).length, 1);
    assert.equal(store.listAssets({ tagIds: [a.id, b.id] }).length, 1);
    assert.equal(store.listAssets({ tagIds: [a.id, tags[2]!.id] }).length, 0);
    assert.equal(store.listAssets({ source: 'asset' })[0]?.tags.length, 2);

    const counted = store.tagsData().tags.find((t) => t.id === a.id);
    assert.equal(counted?.count, 0);
    assert.equal(counted?.assetCount, 1);

    await reconcileAll(store, { roots: [root], levels: store.folderMap(), extractorVersion: 2 });
    assert.deepEqual(store.assetTags(audioPath).map((t) => t.name), [a.name, b.name], '重扫保留路径标签');

    assert.equal(store.deleteTag(a.id), true);
    assert.deepEqual(store.assetTags(audioPath).map((t) => t.name), [b.name], '删除标签级联清理资产关联');
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
