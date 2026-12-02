import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/core/db.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('标签：作品内顺序按打标顺序保存，自定义 template_key 为 NULL 不影响恢复默认', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    // 两个不同分类下的自定义标签；template_key 为 NULL
    const catA = store.createTagCategory('顺序分类A', 'info')!;
    const catB = store.createTagCategory('顺序分类B', 'success')!;
    const catC = store.createTagCategory('顺序分类C', 'warn')!;
    const tagA = store.createTag('顺序标签A', catA.id)!;
    const tagB = store.createTag('顺序标签B', catB.id)!;
    const tagC = store.createTag('顺序标签C', catC.id)!;
    assert.ok(catA && catB && catC && tagA && tagB && tagC);
    assert.equal(
      (store.db.prepare('SELECT COUNT(*) c FROM tag_categories WHERE template_key IS NULL').get() as { c: number }).c,
      3,
    );
    assert.equal(
      (store.db.prepare('SELECT COUNT(*) c FROM tags WHERE template_key IS NULL').get() as { c: number }).c,
      3,
    );

    store.db
      .prepare("INSERT INTO works(work_key,title,asset_count,updated_at) VALUES(?,?,?,?)")
      .run('order-work', '顺序作品', 0, new Date().toISOString());
    const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='order-work'").get() as { id: number })
      .id;

    // 按 B、A 的顺序打标
    const ordered = store.setWorkTags(workId, [tagB.id, tagA.id]);
    assert.deepEqual(
      ordered?.map((t) => t.name),
      ['顺序标签B', '顺序标签A'],
    );
    assert.deepEqual(
      store.getWork(workId)?.tags.map((t) => t.name),
      ['顺序标签B', '顺序标签A'],
    );
    assert.deepEqual(
      store.listWorks().find((w) => w.id === workId)?.tags.map((t) => t.name),
      ['顺序标签B', '顺序标签A'],
    );
    assert.deepEqual(
      store.search('顺序作品').works.find((w) => w.id === workId)?.tags.map((t) => t.name),
      ['顺序标签B', '顺序标签A'],
    );

    // 追加到末尾、移除中间项、重复保存都不改变顺序
    assert.deepEqual(
      store.setWorkTags(workId, [tagB.id, tagA.id, tagC.id])?.map((t) => t.name),
      ['顺序标签B', '顺序标签A', '顺序标签C'],
    );
    assert.deepEqual(
      store.setWorkTags(workId, [tagB.id, tagC.id])?.map((t) => t.name),
      ['顺序标签B', '顺序标签C'],
    );
    assert.deepEqual(
      store.setWorkTags(workId, [tagB.id, tagC.id])?.map((t) => t.name),
      ['顺序标签B', '顺序标签C'],
    );

    // 恢复默认不碰自定义 NULL 项，且再次恢复幂等
    const before = store.tagsData().tags.filter((t) => t.id === tagA.id || t.id === tagB.id || t.id === tagC.id);
    store.restoreDefaultTags();
    const after = store.tagsData().tags.filter((t) => t.id === tagA.id || t.id === tagB.id || t.id === tagC.id);
    assert.deepEqual(
      after.map((t) => [t.id, t.name, t.categoryId]),
      before.map((t) => [t.id, t.name, t.categoryId]),
    );
    assert.equal(
      (store.db.prepare('SELECT COUNT(*) c FROM tags WHERE id IN (?,?,?) AND template_key IS NULL').get(
        tagA.id,
        tagB.id,
        tagC.id,
      ) as { c: number }).c,
      3,
    );
    const again = store.restoreDefaultTags();
    assert.equal(again.tagsAdded, 0);
    assert.equal(again.tagsMoved, 0);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('标签：批量增删保留各自原有标签，重复操作幂等，非法输入抛错', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const cat = store.createTagCategory('批量分类', 'info')!;
    const tagA = store.createTag('批量标签A', cat.id)!;
    const tagB = store.createTag('批量标签B', cat.id)!;
    const tagC = store.createTag('批量标签C', cat.id)!;
    const tagD = store.createTag('批量标签D', cat.id)!;
    assert.ok(cat && tagA && tagB && tagC && tagD);

    const now = new Date().toISOString();
    const ins = store.db.prepare('INSERT INTO works(work_key,title,asset_count,updated_at) VALUES(?,?,?,?)');
    ins.run('batch-work-1', '批量作品一', 0, now);
    ins.run('batch-work-2', '批量作品二', 0, now);
    const id1 = (store.db.prepare("SELECT id FROM works WHERE work_key='batch-work-1'").get() as { id: number }).id;
    const id2 = (store.db.prepare("SELECT id FROM works WHERE work_key='batch-work-2'").get() as { id: number }).id;

    store.setWorkTags(id1, [tagA.id, tagB.id]);
    store.setWorkTags(id2, [tagB.id]);

    // 同时给两个作品加 C、移除 B：各自原有标签保留，新增追加到末尾
    const res = store.setWorksTags([id1, id2], [tagC.id], [tagB.id]);
    assert.deepEqual(res, { updated: 2, added: 2, removed: 2 });
    assert.deepEqual(store.getWork(id1)?.tags.map((t) => t.name), ['批量标签A', '批量标签C']);
    assert.deepEqual(store.getWork(id2)?.tags.map((t) => t.name), ['批量标签C']);

    // 重复执行幂等；重复 workId 去重
    assert.deepEqual(store.setWorksTags([id1, id2], [tagC.id], [tagB.id]), {
      updated: 2,
      added: 0,
      removed: 0,
    });
    assert.deepEqual(store.setWorksTags([id1, id1], [tagD.id], []), { updated: 1, added: 1, removed: 0 });
    assert.deepEqual(store.getWork(id1)?.tags.map((t) => t.name), ['批量标签A', '批量标签C', '批量标签D']);

    assert.throws(() => store.setWorksTags([], [tagA.id], []), /work not found/);
    assert.throws(() => store.setWorksTags([999999], [tagA.id], []), /work not found/);
    assert.throws(() => store.setWorksTags([id1], [999999], []), /tag not found/);
    assert.throws(() => store.setWorksTags([id1], [], []), /no change/);
    assert.throws(() => store.setWorksTags([id1], [tagA.id], [tagA.id]), /tag conflict/);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('标签：默认数据、分类/标签 CRUD、作品打标与筛选、恢复默认', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const data = store.tagsData();
    assert.equal(data.categories.length, 7);
    assert.ok(data.tags.length >= 70);
    assert.equal(store.categoryExists(1), true);

    // 默认数据有 JSON 备份，供设置页“恢复默认”使用
    const backup = store.db.prepare("SELECT value FROM meta WHERE key='tags_default_backup'").get() as
      | { value: string }
      | undefined;
    assert.ok(backup?.value);
    assert.doesNotThrow(() => JSON.parse(backup!.value));

    // 分类/标签 CRUD
    const c = store.createTagCategory('测试分类', 'info');
    assert.ok(c);
    assert.equal(store.createTagCategory('测试分类', 'default'), null, '分类名应唯一');

    const t = store.createTag('测试标签', c.id);
    assert.ok(t);
    assert.equal(store.createTag('测试标签', c.id), null, '同分类内标签名应唯一');

    // 打标 + 按标签筛选
    const now = new Date().toISOString();
    store.db
      .prepare("INSERT INTO works(work_key,title,asset_count,updated_at) VALUES(?,?,?,?)")
      .run('test-work', '测试作品', 0, now);
    const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='test-work'").get() as { id: number }).id;
    const t2 = store.createTag('测试标签2', c.id);
    assert.ok(t2);
    const tags = store.setWorkTags(workId, [t.id, t2.id]);
    assert.equal(tags?.length, 2);
    assert.equal(store.listWorks({ tag: t.id }).length, 1);
    assert.equal(store.listWorks({ tags: [t.id, t2.id] }).length, 1, '多选标签取交集');
    assert.equal(store.listWorks({ tags: [t.id, 999999] }).length, 0, '不存在的标签不匹配');
    assert.equal(store.countWorks({ tags: [t.id, t2.id] }), 1);
    assert.equal(store.getWork(workId)?.tags[0]?.name, '测试标签');

    // 删分类时标签不丢，自动落到未分类
    const removed = store.deleteTagCategory(c.id);
    assert.equal(removed?.movedTags, 2);
    assert.equal(store.tagsData().tags.find((x) => x.id === t.id)?.categoryId, null);
    assert.equal(store.deleteTag(t.id), true);
    assert.equal(store.deleteTag(t2.id), true);
    assert.equal(store.getWork(workId)?.tags.length, 0);

    // 删除默认标签后，恢复默认能补回来；再次恢复应为幂等
    const firstDefault = store.tagsData().tags.find((x) => x.name === '原创')!;
    assert.ok(firstDefault);
    store.deleteTag(firstDefault.id);
    const restored = store.restoreDefaultTags();
    assert.ok(restored.tagsAdded >= 1);
    assert.equal(restored.categoriesAdded, 0);
    const again = store.restoreDefaultTags();
    assert.equal(again.tagsAdded, 0);
    assert.equal(again.tagsMoved, 0);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
