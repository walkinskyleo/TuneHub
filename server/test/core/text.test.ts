import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('文本：getAssetText 返回完整素材字段与正文', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    store.db
      .prepare('INSERT INTO works(work_key,title,updated_at) VALUES(?,?,?)')
      .run('text-work', '文本作品', new Date().toISOString());
    const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='text-work'").get() as { id: number }).id;

    store.db
      .prepare(
        `INSERT INTO assets(work_id,path,rel_path,ext,role,base_title,size,mtime,text_content)
         VALUES(?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        workId,
        join(root, '歌词', '作品.txt'),
        '歌词/作品.txt',
        '.txt',
        'lyric',
        '作品',
        12,
        Date.now(),
        '第一行\n第二行',
      );
    const assetId = (store.db.prepare("SELECT id FROM assets WHERE work_id=?").get(workId) as { id: number }).id;

    const row = store.getAssetText(assetId);
    assert.ok(row);
    assert.equal(row.base_title, '作品');
    assert.equal(row.rel_path, '歌词/作品.txt');
    assert.equal(row.role, 'lyric');
    assert.equal(row.text_content, '第一行\n第二行');
    assert.equal(row.work_title, '文本作品');
    assert.equal(store.countTextAssets(), 1);
    assert.equal(store.listTextAssets(undefined, 1, 0).length, 1);
    assert.equal(store.listTextAssets(undefined, 1, 1).length, 0);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
