import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { reconcileAll } from '../../src/index/reconcile.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

test('P1 继承：作品/容器标签进入资产、音频、文本列表并可筛选', async () => {
  const root = await makeTempRoot();
  await mkdir(join(root, '.data'), { recursive: true });
  const work = join(root, 'Song');
  const workAudio = await writeFileAt(work, 'take.wav', wavBuffer());
  const workNote = await writeFileAt(work, 'note.txt', '备注');
  const lib = join(root, '素材');
  const libAudio = await writeFileAt(lib, 'ref.wav', wavBuffer());
  const libNote = await writeFileAt(lib, 'ref.txt', '素材备注');

  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    const custom = store.createClassification('素材', 'custom')!;
    store.setFolder('work', work, null, null, null);
    store.setFolder('container', lib, null, null, custom.id);
    await reconcileAll(store, {
      roots: [root],
      levels: store.folderMap(),
      ignored: store.ignoredFolders(),
      extractorVersion: 2,
    });

    const workCls = store.tagsData().classifications.find((c) => c.kind === 'work')!;
    const fileCls = store.tagsData().classifications.find((c) => c.kind === 'file')!;
    const workTag = store.createTag(workCls.id, '作品继承', null)!;
    const containerTag = store.createTag(custom.id, '容器继承', null)!;
    const ownTag = store.createTag(fileCls.id, '文件自身', null)!;

    const workId = store.workIdByFolder(work)!;
    store.setWorkTags(workId, [workTag.id]);
    store.setContainerTags(lib, [containerTag.id]);
    store.setAssetTags(workAudio, [ownTag.id]);

    const workAsset = store.listAssets({ source: 'work' }).find((a) => a.path === workAudio)!;
    assert.deepEqual(workAsset.inheritedTags.map((t) => t.name), ['作品继承']);
    assert.deepEqual(workAsset.tags.map((t) => t.name), ['文件自身']);

    const libAsset = store.listAssets({ source: 'asset' }).find((a) => a.path === libAudio)!;
    assert.deepEqual(libAsset.inheritedTags.map((t) => t.name), ['容器继承']);
    assert.equal(libAsset.asset_root, lib);

    assert.equal(store.listAssets({ tagIds: [workTag.id] }).some((a) => a.path === workAudio), true);
    assert.equal(store.listAssets({ tagIds: [containerTag.id] }).some((a) => a.path === libAudio), true);
    assert.equal(store.listAssets({ tagIds: [ownTag.id] }).some((a) => a.path === workAudio), true);
    assert.equal(store.listAssets({ classificationId: custom.id }).length, 2);

    const audio = store.listAudio({ tags: [containerTag.id] });
    assert.deepEqual(audio.map((a) => a.path), [libAudio]);
    assert.deepEqual(audio[0].tags.map((t) => t.name), ['容器继承']);

    const texts = store.listTextAssets();
    assert.deepEqual(texts.find((t) => t.path === workNote)?.inheritedTags?.map((t) => t.name), ['作品继承']);
    assert.deepEqual(texts.find((t) => t.path === libNote)?.inheritedTags?.map((t) => t.name), ['容器继承']);

    const detail = store.getWork(workId)!;
    assert.deepEqual(detail.assets.find((a) => a.path === workAudio)?.inheritedTags?.map((t) => t.name), ['作品继承']);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
