import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { reconcileAll } from '../../src/index/reconcile.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

test('资产库：独立资产入库、作品不变、取消标记后清理', async () => {
  const root = await makeTempRoot();
  const assetDir = join(root, 'AssetLibrary');
  const audioPath = await writeFileAt(assetDir, 'reference.wav', wavBuffer());
  await mkdir(join(root, '.data'), { recursive: true });
  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    store.setFolder('container', assetDir, null, null, null);
    const levels = store.folderMap();
    await reconcileAll(store, { roots: [root], levels, extractorVersion: 2 });

    assert.equal((store.db.prepare('SELECT COUNT(*) c FROM works').get() as { c: number }).c, 0, '资产库不产生作品');
    const rows = store.listAssets({ source: 'asset' });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.path, audioPath);
    assert.equal(rows[0]?.work_id, null);
    assert.equal(rows[0]?.asset_root, assetDir);
    assert.equal(rows[0]?.source, 'asset');
    const resolved = store.resolveAssets([audioPath], []);
    assert.equal(resolved[0]?.work_id, null, '独立音频可被播放器解析');
    assert.equal(resolved[0]?.work_title, null);

    const tag = store.tagsData().tags[0]!;
    store.setAssetTags(audioPath, [tag.id]);
    await reconcileAll(store, { roots: [root], levels: store.folderMap(), extractorVersion: 2 });
    assert.equal(
      (store.db.prepare("SELECT COUNT(*) c FROM tag_refs WHERE object_type='asset'").get() as { c: number }).c,
      1,
      '重扫保留路径标签',
    );

    store.deleteFolder(assetDir);
    await reconcileAll(store, { roots: [root], levels: store.folderMap(), extractorVersion: 2 });
    assert.equal(store.listAssets({ root: assetDir }).length, 0, '取消容器标记后容器资产清理');
    assert.equal(
      (store.db.prepare("SELECT COUNT(*) c FROM tag_refs WHERE object_type='asset'").get() as { c: number }).c,
      0,
      '资产清理时连带标签',
    );
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
