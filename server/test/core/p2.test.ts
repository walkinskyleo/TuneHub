import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { reconcileAll } from '../../src/index/reconcile.js';
import { makeTempRoot, rmTemp, writeFileAt, wavBuffer } from '../helpers/fixture.js';

test('P2：保存视图、扫描规则与分类页聚合', async () => {
  const root = await makeTempRoot();
  await mkdir(join(root, '.data'), { recursive: true });
  const work = join(root, 'Song');
  const lib = join(root, '素材');
  await writeFileAt(work, 'take.wav', wavBuffer());
  await writeFileAt(work, 'drop.mp3', 'fake-mp3');
  await writeFileAt(join(work, 'cache'), 'hidden.wav', wavBuffer());
  await writeFileAt(root, 'loose/keep.wav', wavBuffer());
  await writeFileAt(root, 'loose/drop.mp3', 'fake-mp3');
  await writeFileAt(lib, 'ref.wav', wavBuffer());

  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    const custom = store.createClassification('素材', 'custom')!;
    store.setFolder('work', work, null, null, null);
    store.setFolder('container', lib, null, null, custom.id);

    assert.ok(store.createSavedView('assets', '钢琴素材', JSON.stringify({ q: '钢琴' }), true));
    const second = store.createSavedView('assets', '另一个', JSON.stringify({ q: '另一个' }))!;
    assert.equal(store.createSavedView('assets', '钢琴素材', '{}'), null, '同镜头不允许重名');
    assert.equal(store.listSavedViews('assets').length, 2);
    const promoted = store.updateSavedView(second.id, { isDefault: true })!;
    assert.equal(promoted.isDefault, true);
    assert.equal(store.listSavedViews('assets').find((v) => v.name === '钢琴素材')?.isDefault, false);
    assert.equal(store.updateSavedView(second.id, { name: '另一个视图' })?.name, '另一个视图');
    assert.equal(store.deleteSavedView(second.id), true);

    const extRule = store.createScanRule('exclude_ext', 'mp3')!;
    store.createScanRule('ignore_glob', 'cache');
    const set = store.scanRuleSet();
    assert.equal(set.excludeExts.has('.mp3'), true);
    assert.deepEqual(set.ignoreGlobs, ['cache']);
    assert.equal(store.updateScanRule(extRule.id, { enabled: false })?.enabled, false);
    assert.equal(store.scanRuleSet().excludeExts.has('.mp3'), false);
    assert.equal(store.updateScanRule(extRule.id, { enabled: true })?.enabled, true);

    await reconcileAll(store, {
      roots: [root],
      levels: store.folderMap(),
      rules: store.scanRuleSet(),
      extractorVersion: 2,
    });
    const workPaths = store
      .listAssets({ source: 'work' })
      .map((a) => a.path)
      .sort();
    assert.deepEqual(workPaths, [join(work, 'take.wav')], 'mp3 与 cache 目录都被规则排除');
    const loosePaths = store
      .listAssets({ source: 'loose' })
      .map((a) => a.path)
      .sort();
    assert.deepEqual(loosePaths, [join(root, 'loose/keep.wav')]);

    const summary = store.categorySummary(custom.id)!;
    assert.equal(summary.total, 1);
    assert.deepEqual(summary.containers.map((c) => c.path), [lib]);
    assert.equal(summary.containers[0].count, 1);
    assert.equal(store.categorySummary(999999), null);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('P2：标签级排序与资产批量标签', async () => {
  const root = await makeTempRoot();
  await mkdir(join(root, '.data'), { recursive: true });
  const store = new Store(join(root, '.data', 'tunehub.db'));
  try {
    const cls = store.createClassification('排序测试', 'custom')!;
    const group = store.createTagGroup(cls.id, '一组', 'default')!;
    const a = store.createTag(cls.id, '甲', group.id)!;
    const b = store.createTag(cls.id, '乙', group.id)!;
    const c = store.createTag(cls.id, '丙', group.id)!;
    assert.deepEqual(
      store.listTags().filter((t) => t.classificationId === cls.id).map((t) => t.name),
      ['甲', '乙', '丙'],
    );
    assert.equal(store.moveTag(c.id, -1), true);
    assert.deepEqual(
      store.listTags().filter((t) => t.classificationId === cls.id).map((t) => t.name),
      ['甲', '丙', '乙'],
    );
    assert.equal(store.moveTag(a.id, -1), false, '第一个不能再上移');

    const fileCls = store.tagsData().classifications.find((x) => x.kind === 'file')!;
    const t1 = store.createTag(fileCls.id, '资产甲', null)!;
    const t2 = store.createTag(fileCls.id, '资产乙', null)!;
    const now = new Date().toISOString();
    store.db
      .prepare('INSERT INTO works(work_key,title,asset_count,updated_at,created_at) VALUES(?,?,?,?,?)')
      .run('batch-work', '批量作品', 0, now, now);
    const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='batch-work'").get() as { id: number }).id;
    store.db
      .prepare('INSERT INTO assets(work_id,path,rel_path,ext,role,base_title,size,mtime) VALUES(?,?,?,?,?,?,?,?)')
      .run(workId, join(root, 'a.wav'), 'a.wav', '.wav', 'audio', 'a', 1, 1);
    const path = join(root, 'a.wav');
    store.db
      .prepare('INSERT INTO assets(work_id,path,rel_path,ext,role,base_title,size,mtime) VALUES(?,?,?,?,?,?,?,?)')
      .run(workId, join(root, 'b.wav'), 'b.wav', '.wav', 'audio', 'b', 1, 1);
    const path2 = join(root, 'b.wav');

    store.setAssetTags(path, [t1.id]);
    const res = store.setAssetsTags([path, path2], [t2.id], []);
    assert.deepEqual(res, { updated: 2, added: 2, removed: 0 });
    assert.deepEqual(store.assetTags(path).map((t) => t.name), ['资产甲', '资产乙']);
    assert.deepEqual(store.assetTags(path2).map((t) => t.name), ['资产乙']);
    const res2 = store.setAssetsTags([path, path2], [], [t2.id]);
    assert.deepEqual(res2, { updated: 2, added: 0, removed: 2 });
    assert.deepEqual(store.assetTags(path).map((t) => t.name), ['资产甲']);
    assert.deepEqual(store.assetTags(path2), []);
    assert.throws(() => store.setAssetsTags([path], [t1.id], [t1.id]), /tag conflict/);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
