import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('音频库：只列音频、搜索过滤、标签交集与统计', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const insertWork = (key: string, title: string, artist: string) =>
      store.db
        .prepare('INSERT INTO works(work_key,title,artist,cover_asset_id,updated_at) VALUES(?,?,?,?,?)')
        .run(key, title, artist, 42, new Date().toISOString());
    insertWork('alpha', 'Alpha', '艺人甲');
    insertWork('beta', 'Beta', '艺人乙');
    const alphaId = (store.db.prepare("SELECT id FROM works WHERE work_key='alpha'").get() as { id: number }).id;
    const betaId = (store.db.prepare("SELECT id FROM works WHERE work_key='beta'").get() as { id: number }).id;

    const insertAsset = (
      workId: number,
      name: string,
      role: string,
      duration: number | null,
      size: number,
      mtime: number,
    ) =>
      store.db
        .prepare(
          `INSERT INTO assets(work_id,path,rel_path,ext,role,stem,master,base_title,size,mtime,duration,sample_rate,bitrate)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          workId,
          join(root, name),
          name,
          '.wav',
          role,
          role === 'audio' && name.includes('stem') ? 1 : 0,
          0,
          name.replace(/\.wav$/, ''),
          size,
          mtime,
          duration,
          48000,
          320,
        );
    insertAsset(alphaId, 'Alpha.wav', 'audio', 10, 1000, 100);
    insertAsset(alphaId, 'Alpha-stem.wav', 'audio', 20, 2000, 200);
    insertAsset(alphaId, 'Alpha.txt', 'lyric', null, 10, 300);
    insertAsset(betaId, 'Beta.wav', 'audio', 30, 3000, 300);

    const workCls = store.tagsData().classifications.find((c) => c.kind === 'work')!;
    const tag = store.createTag(workCls.id, '音频标签', null)!;
    store.setWorkTags(alphaId, [tag.id]);

    const all = store.listAudio();
    assert.equal(all.length, 3);
    assert.equal(all.filter((x) => x.work_id === alphaId).length, 2);
    assert.equal(all.find((x) => x.base_title === 'Beta')?.work_title, 'Beta');
    assert.equal(all.find((x) => x.base_title === 'Beta')?.artist, '艺人乙');
    assert.equal(all.find((x) => x.base_title === 'Beta')?.cover_asset_id, 42);
    assert.deepEqual(
      all.find((x) => x.base_title === 'Alpha')?.tags.map((t) => t.name),
      ['音频标签'],
    );
    assert.equal(all.find((x) => x.base_title === 'Alpha-stem')?.stem, 1);

    assert.equal(store.countAudio(), 3);
    assert.deepEqual(
      store.listAudio({ q: 'Beta' }).map((x) => x.base_title),
      ['Beta'],
    );
    assert.deepEqual(
      store.listAudio({ q: '艺人甲' }).map((x) => x.base_title),
      ['Alpha-stem', 'Alpha'],
    );
    assert.deepEqual(
      store.listAudio({ artist: '艺人乙' }).map((x) => x.base_title),
      ['Beta'],
    );
    assert.deepEqual(
      store.listAudio({ tags: [tag.id] }).map((x) => x.base_title),
      ['Alpha-stem', 'Alpha'],
    );
    assert.deepEqual(
      store.listAudio({ sort: 'duration' }).map((x) => x.base_title),
      ['Beta', 'Alpha-stem', 'Alpha'],
    );
    assert.deepEqual(
      store.listAudio({ sort: 'name' }).map((x) => x.base_title),
      ['Alpha', 'Alpha-stem', 'Beta'],
    );
    assert.deepEqual(
      store.listAudio({ sort: 'duration', dir: 'asc' }).map((x) => x.base_title),
      ['Alpha', 'Alpha-stem', 'Beta'],
    );
    assert.deepEqual(
      store.listAudio({ sort: 'name', dir: 'desc' }).map((x) => x.base_title),
      ['Beta', 'Alpha-stem', 'Alpha'],
    );
    assert.deepEqual(
      store.listAudio({ sort: 'updated', dir: 'asc' }).map((x) => x.base_title),
      ['Alpha', 'Alpha-stem', 'Beta'],
    );

    assert.deepEqual(store.audioStats(), { count: 3, duration: 60, size: 6000, missing: 0, artists: 2 });
    assert.equal(store.countAudio({ q: 'Beta' }), 1);
    assert.equal(store.listAudio({ limit: 1, offset: 0 }).length, 1);
    assert.equal(store.listAudio({ limit: 1, offset: 2 }).length, 1);
    assert.equal(store.listAudio({ limit: 1, offset: 3 }).length, 0);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('resolveAssets：按 path / 旧 id 找回当前资产并带作品上下文', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const insertWork = (key: string, title: string, artist: string, cover: number | null) =>
      store.db
        .prepare('INSERT INTO works(work_key,title,artist,cover_asset_id,updated_at) VALUES(?,?,?,?,?)')
        .run(key, title, artist, cover, new Date().toISOString());
    insertWork('alpha', 'Alpha', '艺人甲', 42);
    insertWork('beta', 'Beta', '艺人乙', null);
    const alphaId = (store.db.prepare("SELECT id FROM works WHERE work_key='alpha'").get() as { id: number }).id;
    const betaId = (store.db.prepare("SELECT id FROM works WHERE work_key='beta'").get() as { id: number }).id;

    const insertAsset = (workId: number, name: string, baseTitle: string, duration: number) =>
      Number(
        store.db
          .prepare(
            `INSERT INTO assets(work_id,path,rel_path,ext,role,base_title,size,mtime,duration)
             VALUES(?,?,?,?,?,?,?,?,?)`,
          )
          .run(workId, join(root, name), name, '.wav', 'audio', baseTitle, 1000, 1, duration).lastInsertRowid,
      );
    const alphaAsset = insertAsset(alphaId, 'Alpha.wav', 'Alpha', 10);
    const betaAsset = insertAsset(betaId, 'Beta.wav', 'Beta', 30);

    const byPath = store.resolveAssets([join(root, 'Alpha.wav')], []);
    assert.equal(byPath.length, 1);
    assert.equal(byPath[0]?.id, alphaAsset);
    assert.equal(byPath[0]?.work_title, 'Alpha');
    assert.equal(byPath[0]?.artist, '艺人甲');
    assert.equal(byPath[0]?.cover_asset_id, 42);
    assert.equal(byPath[0]?.duration, 10);

    const byId = store.resolveAssets([], [betaAsset]);
    assert.equal(byId.length, 1);
    assert.equal(byId[0]?.path, join(root, 'Beta.wav'));
    assert.equal(byId[0]?.work_title, 'Beta');
    assert.equal(byId[0]?.artist, '艺人乙');

    assert.deepEqual(store.resolveAssets([join(root, 'missing.wav')], []), []);
    assert.deepEqual(store.resolveAssets([], []), []);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
