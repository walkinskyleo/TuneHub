import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('筛选口径：未填艺人与艺人双计数', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const now = new Date().toISOString();
    const insertWork = store.db.prepare(
      `INSERT INTO works(work_key,title,artist,asset_count,updated_at,created_at)
       VALUES(?,?,?,?,?,?)`,
    );
    insertWork.run('w1', '作品一', 'A', 2, now, now);
    insertWork.run('w2', '作品二', 'A', 0, now, now);
    insertWork.run('w3', '作品三', null, 1, now, now);
    insertWork.run('w4', '作品四', '', 0, now, now);
    insertWork.run('w5', '作品五', 'B', 0, now, now);

    const workId = (key: string) =>
      (store.db.prepare('SELECT id FROM works WHERE work_key=?').get(key) as { id: number }).id;
    const insertAsset = store.db.prepare(
      `INSERT INTO assets(work_id,path,rel_path,ext,role,base_title,size,mtime,duration)
       VALUES(?,?,?,?,?,?,?,?,?)`,
    );
    insertAsset.run(workId('w1'), join(root, 'w1-a.wav'), 'w1-a.wav', '.wav', 'audio', 'A1', 1, 1, 10);
    insertAsset.run(workId('w1'), join(root, 'w1-b.wav'), 'w1-b.wav', '.wav', 'audio', 'A2', 1, 1, 20);
    insertAsset.run(workId('w3'), join(root, 'w3-a.wav'), 'w3-a.wav', '.wav', 'audio', 'C1', 1, 1, 30);

    store.createArtist('A');
    store.createArtist('B');
    const artistCounts = store.listArtists().map(({ name, workCount, audioCount }) => ({ name, workCount, audioCount }));
    assert.deepEqual(artistCounts, [
      { name: 'A', workCount: 2, audioCount: 2 },
      { name: 'B', workCount: 1, audioCount: 0 },
    ]);
    assert.ok(store.listArtists().every((a) => a.id > 0));

    assert.equal(store.listWorks({ artist: 'A' }).length, 2);
    assert.equal(store.countWorks({ artist: 'A' }), 2);
    assert.equal(store.listWorks({ artistMissing: true }).length, 2);
    assert.equal(store.countWorks({ artistMissing: true }), 2);
    assert.equal(store.listWorks({ artist: 'A', artistMissing: true }).length, 2, 'missing 优先');

    assert.equal(store.listAudio({ artist: 'A' }).length, 2);
    assert.equal(store.countAudio({ artist: 'A' }), 2);
    assert.equal(store.listAudio({ artistMissing: true }).length, 1);
    assert.equal(store.countAudio({ artistMissing: true }), 1);

    assert.equal(store.stats().artists, 2);
    assert.equal(store.audioStats().artists, 1);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
