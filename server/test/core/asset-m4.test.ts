import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { reconcileAll } from '../../src/index/reconcile.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

test('M4：作品内资产继承作品标签，同时保留自己的资产标签', async () => {
  const root = await makeTempRoot();
  const songDir = join(root, 'Song');
  const songAudio = await writeFileAt(songDir, 'take.wav', wavBuffer());
  const assetDir = join(root, 'AssetLibrary');
  const refAudio = await writeFileAt(assetDir, 'ref.wav', wavBuffer());
  const refText = await writeFileAt(assetDir, 'idea.txt', '一个动机');
  await mkdir(join(root, '.data'), { recursive: true });
  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    store.setFolder('work', songDir, null, null, null);
    store.setFolder('container', assetDir, null, null, null);
    await reconcileAll(store, { roots: [root], levels: store.folderMap(), extractorVersion: 2 });

    const workId = store.workIdByFolder(songDir);
    assert.ok(workId);
    const tagWork = store.tagsData().tags[0]!;
    const tagAsset = store.tagsData().tags[1]!;
    store.setWorkTags(workId!, [tagWork.id]);
    store.setAssetTags(songAudio, [tagAsset.id]);
    store.setAssetTags(refAudio, [tagAsset.id]);
    store.setAssetTags(refText, [tagAsset.id]);

    const work = store.getWork(workId!);
    const workAsset = work?.assets.find((a) => a.path === songAudio);
    assert.deepEqual(workAsset?.tags?.map((t) => t.name), [tagAsset.name]);

    const audio = store.listAudio({ limit: 10 });
    assert.equal(audio.length, 2, '音频库包含作品音频和独立音频');
    const inWork = audio.find((a) => a.path === songAudio)!;
    assert.deepEqual(inWork.tags.map((t) => t.name), [tagWork.name]);
    assert.deepEqual(inWork.assetTags.map((t) => t.name), [tagAsset.name]);
    const independent = audio.find((a) => a.path === refAudio)!;
    assert.equal(independent.work_id, null);
    assert.deepEqual(independent.assetTags.map((t) => t.name), [tagAsset.name]);

    const page1 = store.listAssets({ limit: 1, offset: 0 });
    const page2 = store.listAssets({ limit: 1, offset: 1 });
    assert.equal(page1.length, 1);
    assert.equal(page2.length, 1);
    assert.notEqual(page1[0]?.id, page2[0]?.id, 'offset 分页不重复');

    const texts = store.listTextAssets();
    const text = texts.find((t) => t.path === refText)!;
    assert.deepEqual(text.tags?.map((t) => t.name), [tagAsset.name]);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
