import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../src/db/index.js';
import { makeTempRoot, rmTemp } from '../helpers/fixture.js';

test('标签字典：内置作品/文件分类，默认分组与标签被播种', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const data = store.tagsData();
    const work = data.classifications.find((c) => c.kind === 'work');
    const file = data.classifications.find((c) => c.kind === 'file');
    assert.ok(work && file);
    assert.equal(work!.name, '作品');
    assert.equal(file!.name, '文件');
    assert.ok(data.groups.filter((g) => g.classificationId === work!.id).length >= 7);
    assert.ok(data.tags.length >= 70);
    assert.ok(data.groups.some((g) => g.classificationId === file!.id && g.name === '音色'));

    // 幂等：再开一次不会重复播种
    store.db.close();
    const again = new Store(join(root, 'tunehub.db'));
    try {
      assert.equal(again.tagsData().tags.length, data.tags.length);
    } finally {
      again.db.close();
    }
  } finally {
    try {
      store.db.close();
    } catch {
      /* already closed */
    }
    await rmTemp(root);
  }
});

test('标签字典：分类/分组/标签 CRUD、引用与筛选', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const cls = store.createClassification('测试素材', 'custom', 'info');
    assert.ok(cls);
    assert.equal(store.createClassification('测试素材', 'custom'), null, '分类名应唯一');

    const group = store.createTagGroup(cls!.id, '来源', 'warn');
    assert.ok(group);
    assert.equal(store.createTagGroup(cls!.id, '来源', 'warn'), null, '同分类下分组名应唯一');

    const tag = store.createTag(cls!.id, '外购', group!.id);
    const tag2 = store.createTag(cls!.id, '自制', group!.id);
    assert.ok(tag && tag2);
    assert.equal(store.createTag(cls!.id, '外购', group!.id), null, '同分组下标签名应唯一');
    assert.equal(tag!.classificationId, cls!.id);
    assert.equal(tag!.groupId, group!.id);

    const now = new Date().toISOString();
    store.db
      .prepare('INSERT INTO works(work_key,title,asset_count,updated_at,created_at) VALUES(?,?,?,?,?)')
      .run('tag-work', '标签作品', 0, now, now);
    const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='tag-work'").get() as { id: number }).id;

    const tags = store.setWorkTags(workId, [tag!.id, tag2!.id]);
    assert.deepEqual(tags?.map((t) => t.name), ['外购', '自制']);
    assert.equal(store.listWorks({ tags: [tag!.id] }).length, 1);
    assert.equal(store.listWorks({ tags: [tag!.id, tag2!.id] }).length, 1, '多选标签取交集');
    assert.equal(store.countWorks({ tags: [tag!.id] }), 1);
    assert.deepEqual(store.getWork(workId)?.tags.map((t) => t.name), ['外购', '自制']);

    // 批量增删保留各自原有标签
    const tag3 = store.createTag(cls!.id, '免费', group!.id)!;
    assert.deepEqual(store.setWorksTags([workId], [tag3.id], [tag2!.id]), { updated: 1, added: 1, removed: 1 });
    assert.deepEqual(store.getWork(workId)?.tags.map((t) => t.name), ['外购', '免费']);
    assert.deepEqual(store.setWorksTags([workId], [tag3.id], [tag2!.id]), { updated: 1, added: 0, removed: 0 });

    // 删除分组：标签移到未分组，仍保留分类
    const moved = store.deleteTagGroup(group!.id);
    assert.equal(moved?.movedTags, 3);
    const ungrouped = store.tagsData().tags.find((t) => t.id === tag!.id);
    assert.equal(ungrouped?.groupId, null);
    assert.equal(ungrouped?.classificationId, cls!.id);

    // 删除标签：引用一起清理
    assert.equal(store.deleteTag(tag!.id), true);
    assert.equal(store.getWork(workId)?.tags.some((t) => t.id === tag!.id), false);

    // 删除自定义分类：分组/标签一起清理；内置分类不可删
    const del = store.deleteClassification(cls!.id);
    assert.ok(del);
    const work = store.tagsData().classifications.find((c) => c.kind === 'work')!;
    assert.throws(() => store.deleteClassification(work.id), /builtin/);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('标签合并：同分类引用迁移、源标签删除、跨分类拒绝', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const workCls = store.tagsData().classifications.find((c) => c.kind === 'work')!;
    const fileCls = store.tagsData().classifications.find((c) => c.kind === 'file')!;
    const a = store.createTag(workCls.id, '合并目标', null)!;
    const b = store.createTag(workCls.id, '合并源', null)!;
    const other = store.createTag(fileCls.id, '别的分类', null)!;

    const now = new Date().toISOString();
    store.db
      .prepare('INSERT INTO works(work_key,title,asset_count,updated_at,created_at) VALUES(?,?,?,?,?)')
      .run('merge-work', '合并作品', 0, now, now);
    const workId = (store.db.prepare("SELECT id FROM works WHERE work_key='merge-work'").get() as { id: number }).id;
    store.setWorkTags(workId, [a.id, b.id]);

    assert.equal(store.mergeTag(b.id, other.id), null, '跨分类不能合并');
    assert.equal(store.tagById(b.id)?.name, '合并源');

    const merged = store.mergeTag(b.id, a.id);
    assert.equal(merged?.id, a.id);
    assert.equal(store.tagById(b.id), null);
    assert.deepEqual(store.getWork(workId)?.tags.map((t) => t.name), ['合并目标']);
    assert.equal(store.tagsData().tags.find((t) => t.id === a.id)?.count, 1);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});

test('标签字典：恢复默认只补缺，不覆盖改名', async () => {
  const root = await makeTempRoot();
  const store = new Store(join(root, 'tunehub.db'));
  try {
    const work = store.tagsData().classifications.find((c) => c.kind === 'work')!;
    const group = store.tagsData().groups.find((g) => g.classificationId === work.id)!;
    store.updateTagGroup(group.id, { name: '我改过的分组' });
    const tag = store.tagsData().tags.find((t) => t.groupId === group.id)!;
    const before = store.tagsData().tags.length;
    store.deleteTag(tag.id);
    const restored = store.restoreDefaultTags();
    assert.ok(restored.tagsAdded >= 1);
    assert.equal(store.tagsData().groups.find((g) => g.id === group.id)?.name, '我改过的分组');
    assert.ok(store.tagsData().tags.length >= before);
    const again = store.restoreDefaultTags();
    assert.equal(again.tagsAdded, 0);
    assert.equal(again.groupsAdded, 0);
  } finally {
    store.db.close();
    await rmTemp(root);
  }
});
