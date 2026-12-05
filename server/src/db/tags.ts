import { DEFAULT_FILE_GROUPS, DEFAULT_WORK_GROUPS, TAGS_SEED_META, TAGS_SEED_VERSION, isTagTone, type TagTone } from '../core/tags.js';
import { FoldersPart } from './folders.js';
import { chunk, placeholders } from './sql.js';
import type { CategorySummary, Tag, TagClassification, TagGroup, TagRef, TagsData, WorkRow } from './types.js';
/** 标签字典与引用：分类 → 分组 → 标签，引用按 object_type + object_key 存。 */
export abstract class TagsPart extends FoldersPart {
  // ---- 标签：字典 / 引用 ----
  protected refsFor(objectType: string, objectKey: string): TagRef[] {
    return this.db
      .prepare(
        `SELECT t.id, t.name, t.classification_id AS classificationId, t.group_id AS groupId
           FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
          WHERE tr.object_type=? AND tr.object_key=?
          ORDER BY tr.ord, tr.rowid`,
      )
      .all(objectType, objectKey) as TagRef[];
  }

  protected attachTags<T extends WorkRow>(works: T[]): T[] {
    if (!works.length) return works;
    const keys = works.map((w) => w.work_key);
    // 分块查：列表上限 5000，超过 SQLite 变量上限会整体报错
    const rows = chunk(keys).flatMap(
      (batch) =>
        this.db
          .prepare(
            `SELECT tr.object_key AS work_key, t.id, t.name, t.classification_id, t.group_id
               FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
              WHERE tr.object_type='work' AND tr.object_key IN (${placeholders(batch.length)})
              ORDER BY tr.object_key, tr.ord, tr.rowid`,
          )
          .all(...batch) as {
          work_key: string;
          id: number;
          name: string;
          classification_id: number;
          group_id: number | null;
        }[],
    );
    const map = new Map<string, TagRef[]>();
    for (const r of rows) {
      const list = map.get(r.work_key) ?? [];
      list.push({ id: r.id, name: r.name, classificationId: r.classification_id, groupId: r.group_id });
      map.set(r.work_key, list);
    }
    for (const w of works) w.tags = map.get(w.work_key) ?? [];
    return works;
  }

  workTags(workId: number): TagRef[] {
    const row = this.db.prepare('SELECT work_key FROM works WHERE id=?').get(workId) as { work_key: string } | undefined;
    return row ? this.refsFor('work', row.work_key) : [];
  }

  assetTags(path: string): TagRef[] {
    return this.refsFor('asset', path);
  }

  protected attachAssetTags<
    T extends {
      path: string;
      tags?: TagRef[];
      inheritedTags?: TagRef[];
      work_id?: number | null;
      asset_root?: string | null;
    },
  >(rows: T[]): T[] {
    if (!rows.length) return rows;
    const paths = [...new Set(rows.map((r) => r.path))];
    const tagRows = this.db
      .prepare(
        `SELECT tr.object_key AS asset_path, t.id, t.name, t.classification_id, t.group_id
           FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
          WHERE tr.object_type='asset' AND tr.object_key IN (${paths.map(() => '?').join(',')})
          ORDER BY tr.object_key, tr.ord, tr.rowid`,
      )
      .all(...paths) as {
      asset_path: string;
      id: number;
      name: string;
      classification_id: number;
      group_id: number | null;
    }[];
    const map = new Map<string, TagRef[]>();
    for (const r of tagRows) {
      const list = map.get(r.asset_path) ?? [];
      list.push({ id: r.id, name: r.name, classificationId: r.classification_id, groupId: r.group_id });
      map.set(r.asset_path, list);
    }

    const workIds = [...new Set(rows.map((r) => r.work_id).filter((id): id is number => id != null))];
    const workMap = new Map<number, TagRef[]>();
    if (workIds.length) {
      const workRows = this.db
        .prepare(
          `SELECT w.id AS work_id, t.id, t.name, t.classification_id, t.group_id
             FROM tag_refs tr
             JOIN works w ON w.work_key = tr.object_key
             JOIN tags t ON t.id = tr.tag_id
            WHERE tr.object_type='work' AND w.id IN (${workIds.map(() => '?').join(',')})
            ORDER BY w.id, tr.ord, tr.rowid`,
        )
        .all(...workIds) as {
        work_id: number;
        id: number;
        name: string;
        classification_id: number;
        group_id: number | null;
      }[];
      for (const t of workRows) {
        const list = workMap.get(t.work_id) ?? [];
        list.push({ id: t.id, name: t.name, classificationId: t.classification_id, groupId: t.group_id });
        workMap.set(t.work_id, list);
      }
    }

    const roots = [...new Set(rows.map((r) => r.asset_root).filter((p): p is string => !!p))];
    const containerMap = new Map<string, TagRef[]>();
    if (roots.length) {
      const containerRows = this.db
        .prepare(
          `SELECT tr.object_key AS root, t.id, t.name, t.classification_id, t.group_id
             FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
            WHERE tr.object_type='container' AND tr.object_key IN (${roots.map(() => '?').join(',')})
            ORDER BY tr.object_key, tr.ord, tr.rowid`,
        )
        .all(...roots) as {
        root: string;
        id: number;
        name: string;
        classification_id: number;
        group_id: number | null;
      }[];
      for (const t of containerRows) {
        const list = containerMap.get(t.root) ?? [];
        list.push({ id: t.id, name: t.name, classificationId: t.classification_id, groupId: t.group_id });
        containerMap.set(t.root, list);
      }
    }

    for (const r of rows) {
      r.tags = map.get(r.path) ?? [];
      r.inheritedTags =
        (r.work_id != null ? workMap.get(r.work_id) : undefined) ??
        (r.asset_root ? containerMap.get(r.asset_root) : undefined) ??
        [];
    }
    return rows;
  }

  protected replaceRefs(objectType: string, objectKey: string, tagIds: number[]): void {
    const ids = [...new Set(tagIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!this.tagsExist(ids)) throw new Error('tag not found');
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM tag_refs WHERE object_type=? AND object_key=?').run(objectType, objectKey);
      const ins = this.db.prepare(
        'INSERT INTO tag_refs(object_type, object_key, tag_id, ord, created_at) VALUES(?,?,?,?,?)',
      );
      const now = new Date().toISOString();
      ids.forEach((id, i) => ins.run(objectType, objectKey, id, i, now));
    });
    tx();
  }

  /** 整体替换资产标签；资产不存在返回 null。 */
  setAssetTags(path: string, tagIds: number[]): TagRef[] | null {
    if (!this.db.prepare('SELECT 1 FROM assets WHERE path=?').get(path)) return null;
    this.replaceRefs('asset', path, tagIds);
    return this.assetTags(path);
  }

  /** 容器的标签引用；容器不存在或不是 container 标记时返回空。 */
  containerTags(path: string): TagRef[] {
    const rows = this.db
      .prepare(
        `SELECT t.id, t.name, t.classification_id AS classificationId, t.group_id AS groupId
           FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
          WHERE tr.object_type='container' AND tr.object_key=?
          ORDER BY tr.ord, tr.rowid`,
      )
      .all(path) as TagRef[];
    return rows;
  }

  setContainerTags(path: string, tagIds: number[]): TagRef[] | null {
    const mark = this.db
      .prepare("SELECT 1 FROM folders WHERE path=? AND level='container'")
      .get(path);
    if (!mark) return null;
    this.replaceRefs('container', path, tagIds);
    return this.containerTags(path);
  }

  tagById(id: number): Tag | null {
    return this.tagsData().tags.find((t) => t.id === id) ?? null;
  }

  /** 合并标签：引用迁到 target，source 删除；必须同一分类。 */
  mergeTag(sourceId: number, targetId: number): Tag | null {
    if (sourceId === targetId) return this.tagById(targetId);
    const source = this.tagById(sourceId);
    const target = this.tagById(targetId);
    if (!source || !target || source.classificationId !== target.classificationId) return null;
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO tag_refs(object_type, object_key, tag_id, ord, created_at)
           SELECT object_type, object_key, ?, ord, created_at FROM tag_refs WHERE tag_id=?`,
        )
        .run(targetId, sourceId);
      this.db.prepare('DELETE FROM tag_refs WHERE tag_id=?').run(sourceId);
      this.db.prepare('DELETE FROM tags WHERE id=?').run(sourceId);
    });
    tx();
    return this.tagById(targetId);
  }

  listTagClassifications(): TagClassification[] {
    const rows = this.db
      .prepare(
        `SELECT c.id, c.name, c.kind, c.tone, c.sort,
                (SELECT COUNT(*) FROM tags t WHERE t.classification_id = c.id) count
           FROM tag_classifications c
          ORDER BY c.sort, c.id`,
      )
      .all() as { id: number; name: string; kind: string; tone: string; sort: number; count: number }[];
    return rows.map((r) => ({
      ...r,
      kind: (r.kind === 'work' || r.kind === 'file' ? r.kind : 'custom') as TagClassification['kind'],
      tone: isTagTone(r.tone) ? r.tone : 'default',
    }));
  }

  listTagGroups(classificationId?: number): TagGroup[] {
    const where = classificationId != null ? 'WHERE g.classification_id = ?' : '';
    const rows = this.db
      .prepare(
        `SELECT g.id, g.classification_id AS classificationId, g.name, g.tone, g.sort,
                (SELECT COUNT(*) FROM tags t WHERE t.group_id = g.id) count
           FROM tag_groups g ${where}
          ORDER BY g.sort, g.id`,
      )
      .all(...(classificationId != null ? [classificationId] : [])) as {
      id: number;
      classificationId: number;
      name: string;
      tone: string;
      sort: number;
      count: number;
    }[];
    return rows.map((r) => ({ ...r, tone: isTagTone(r.tone) ? r.tone : 'default' }));
  }

  listTags(): Tag[] {
    return this.db
      .prepare(
        `SELECT t.id, t.name, t.classification_id AS classificationId, t.group_id AS groupId, t.sort,
                (SELECT COUNT(*) FROM tag_refs tr WHERE tr.tag_id = t.id AND tr.object_type = 'work') count,
                (SELECT COUNT(*) FROM tag_refs tr WHERE tr.tag_id = t.id AND tr.object_type = 'asset') assetCount
           FROM tags t
           LEFT JOIN tag_groups g ON g.id = t.group_id
           LEFT JOIN tag_classifications c ON c.id = t.classification_id
          ORDER BY c.sort, g.sort, t.sort, t.name COLLATE NOCASE`,
      )
      .all() as Tag[];
  }

  tagsData(): TagsData {
    return { classifications: this.listTagClassifications(), groups: this.listTagGroups(), tags: this.listTags() };
  }

  /* ---- 保存视图 ---- */

  categorySummary(classificationId: number): CategorySummary | null {
    const classification = this.listTagClassifications().find((c) => c.id === classificationId);
    if (!classification) return null;
    const rows = this.db
      .prepare(
        `SELECT f.path, f.label, COUNT(a.id) count
           FROM folders f LEFT JOIN assets a ON a.asset_root = f.path
          WHERE f.level='container' AND f.classification_id = ?
          GROUP BY f.path
          ORDER BY COALESCE(f.ord, 0), f.path`,
      )
      .all(classificationId) as { path: string; label: string | null; count: number }[];
    const containers = rows.map((r) => ({
      path: r.path,
      name: r.label?.trim() || /[^\\/]+$/.exec(r.path.replace(/[\\/]+$/, ''))?.[0] || r.path,
      count: Number(r.count),
    }));
    return { classification, containers, total: containers.reduce((s, c) => s + c.count, 0) };
  }

  classificationExists(id: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM tag_classifications WHERE id=?').get(id);
  }

  groupExists(id: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM tag_groups WHERE id=?').get(id);
  }

  tagExists(id: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM tags WHERE id=?').get(id);
  }

  tagsExist(ids: number[]): boolean {
    if (!ids.length) return true;
    const rows = this.db.prepare(`SELECT id FROM tags WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as {
      id: number;
    }[];
    return rows.length === new Set(ids).size;
  }

  createClassification(name: string, kind: 'work' | 'file' | 'custom' = 'custom', tone: TagTone = 'default'): TagClassification | null {
    if (this.db.prepare('SELECT 1 FROM tag_classifications WHERE name=? COLLATE NOCASE').get(name)) return null;
    const sort = (this.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 v FROM tag_classifications').get() as { v: number }).v;
    const r = this.db
      .prepare(
        "INSERT INTO tag_classifications(name, kind, tone, sort, created_at) VALUES(?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      )
      .run(name, kind, tone, sort);
    return this.listTagClassifications().find((c) => c.id === Number(r.lastInsertRowid)) ?? null;
  }

  updateClassification(
    id: number,
    patch: { name?: string; tone?: TagTone; sort?: number },
  ): TagClassification | null {
    const cur = this.db.prepare('SELECT * FROM tag_classifications WHERE id=?').get(id) as
      | { id: number; name: string; kind: string; tone: string; sort: number }
      | undefined;
    if (!cur) return null;
    const name = patch.name ?? cur.name;
    if (name.toLowerCase() !== cur.name.toLowerCase()) {
      if (cur.kind !== 'custom') return null;
      const dup = this.db.prepare('SELECT 1 FROM tag_classifications WHERE id<>? AND name=? COLLATE NOCASE').get(id, name);
      if (dup) return null;
    }
    const tone = patch.tone ?? (isTagTone(cur.tone) ? cur.tone : 'default');
    const sort = patch.sort ?? cur.sort;
    this.db.prepare('UPDATE tag_classifications SET name=?, tone=?, sort=? WHERE id=?').run(name, tone, sort, id);
    return this.listTagClassifications().find((c) => c.id === id) ?? null;
  }

  /** 删除自定义分类；有容器引用时拒绝。返回被删的分组/标签数。 */
  deleteClassification(id: number): { groups: number; tags: number } | null {
    const cur = this.db.prepare('SELECT * FROM tag_classifications WHERE id=?').get(id) as
      | { id: number; kind: string }
      | undefined;
    if (!cur) return null;
    if (cur.kind !== 'custom') throw new Error('classification is builtin');
    const containers = this.db.prepare('SELECT COUNT(*) c FROM folders WHERE classification_id=?').get(id) as {
      c: number;
    };
    if (containers.c) throw new Error('classification in use');
    const groups = this.db.prepare('SELECT COUNT(*) c FROM tag_groups WHERE classification_id=?').get(id) as {
      c: number;
    };
    const tags = this.db.prepare('SELECT COUNT(*) c FROM tags WHERE classification_id=?').get(id) as { c: number };
    const tx = this.db.transaction(() => {
      this.db
        .prepare('DELETE FROM tag_refs WHERE tag_id IN (SELECT id FROM tags WHERE classification_id=?)')
        .run(id);
      this.db.prepare('DELETE FROM tags WHERE classification_id=?').run(id);
      this.db.prepare('DELETE FROM tag_groups WHERE classification_id=?').run(id);
      this.db.prepare('DELETE FROM tag_classifications WHERE id=?').run(id);
    });
    tx();
    return { groups: groups.c, tags: tags.c };
  }

  createTagGroup(classificationId: number, name: string, tone: TagTone = 'default'): TagGroup | null {
    if (!this.classificationExists(classificationId)) return null;
    if (
      this.db.prepare('SELECT 1 FROM tag_groups WHERE classification_id=? AND name=? COLLATE NOCASE').get(
        classificationId,
        name,
      )
    ) {
      return null;
    }
    const sort = (
      this.db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 v FROM tag_groups WHERE classification_id=?').get(
        classificationId,
      ) as { v: number }
    ).v;
    const r = this.db
      .prepare(
        "INSERT INTO tag_groups(classification_id, name, tone, sort, created_at) VALUES(?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      )
      .run(classificationId, name, tone, sort);
    return this.listTagGroups(classificationId).find((g) => g.id === Number(r.lastInsertRowid)) ?? null;
  }

  updateTagGroup(id: number, patch: { name?: string; tone?: TagTone; sort?: number }): TagGroup | null {
    const cur = this.db.prepare('SELECT * FROM tag_groups WHERE id=?').get(id) as
      | { id: number; classification_id: number; name: string; tone: string; sort: number }
      | undefined;
    if (!cur) return null;
    const name = patch.name ?? cur.name;
    if (name.toLowerCase() !== cur.name.toLowerCase()) {
      const dup = this.db
        .prepare('SELECT 1 FROM tag_groups WHERE id<>? AND classification_id=? AND name=? COLLATE NOCASE')
        .get(id, cur.classification_id, name);
      if (dup) return null;
    }
    const tone = patch.tone ?? (isTagTone(cur.tone) ? cur.tone : 'default');
    const sort = patch.sort ?? cur.sort;
    this.db.prepare('UPDATE tag_groups SET name=?, tone=?, sort=? WHERE id=?').run(name, tone, sort, id);
    return this.listTagGroups(cur.classification_id).find((g) => g.id === id) ?? null;
  }

  /** 删除分组：标签移到该分类的「未分组」桶（group_id = NULL）。 */
  deleteTagGroup(id: number): { movedTags: number } | null {
    const cur = this.db.prepare('SELECT classification_id FROM tag_groups WHERE id=?').get(id) as
      | { classification_id: number }
      | undefined;
    if (!cur) return null;
    const moved = this.db.prepare('SELECT COUNT(*) c FROM tags WHERE group_id=?').get(id) as { c: number };
    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE tags SET group_id=NULL WHERE group_id=?').run(id);
      this.db.prepare('DELETE FROM tag_groups WHERE id=?').run(id);
    });
    tx();
    return { movedTags: moved.c };
  }

  createTag(classificationId: number, name: string, groupId: number | null = null): Tag | null {
    if (!this.classificationExists(classificationId)) return null;
    if (groupId != null) {
      const g = this.db.prepare('SELECT classification_id FROM tag_groups WHERE id=?').get(groupId) as
        | { classification_id: number }
        | undefined;
      if (!g || g.classification_id !== classificationId) return null;
    }
    if (
      this.db
        .prepare('SELECT 1 FROM tags WHERE classification_id=? AND IFNULL(group_id,0)=? AND name=? COLLATE NOCASE')
        .get(classificationId, groupId ?? 0, name)
    ) {
      return null;
    }
    const r = this.db
      .prepare(
        `INSERT INTO tags(classification_id, group_id, name, sort, created_at)
         VALUES(?, ?, ?, (SELECT COALESCE(MAX(sort),0)+1 FROM tags WHERE classification_id=? AND IFNULL(group_id,0)=?),
                 strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,
      )
      .run(classificationId, groupId, name, classificationId, groupId ?? 0);
    return this.listTags().find((t) => t.id === Number(r.lastInsertRowid)) ?? null;
  }

  /** 在同分组内上移/下移；按当前显示顺序重排，兼容旧的 sort=0。 */
  moveTag(id: number, dir: -1 | 1): boolean {
    const cur = this.db
      .prepare('SELECT classification_id, group_id FROM tags WHERE id=?')
      .get(id) as { classification_id: number; group_id: number | null } | undefined;
    if (!cur) return false;
    const siblings = this.db
      .prepare(
        `SELECT id FROM tags
          WHERE classification_id=? AND IFNULL(group_id,0)=?
          ORDER BY sort, name COLLATE NOCASE`,
      )
      .all(cur.classification_id, cur.group_id ?? 0) as { id: number }[];
    const i = siblings.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= siblings.length) return false;
    [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
    const tx = this.db.transaction(() => {
      const upd = this.db.prepare('UPDATE tags SET sort=? WHERE id=?');
      siblings.forEach((s, idx) => upd.run(idx, s.id));
    });
    tx();
    return true;
  }

  updateTag(id: number, patch: { name?: string; groupId?: number | null }): Tag | null {
    const cur = this.db.prepare('SELECT * FROM tags WHERE id=?').get(id) as
      | { id: number; classification_id: number; group_id: number | null; name: string }
      | undefined;
    if (!cur) return null;
    const name = patch.name ?? cur.name;
    const groupId = patch.groupId !== undefined ? patch.groupId : cur.group_id;
    if (groupId != null) {
      const g = this.db.prepare('SELECT classification_id FROM tag_groups WHERE id=?').get(groupId) as
        | { classification_id: number }
        | undefined;
      if (!g || g.classification_id !== cur.classification_id) return null;
    }
    const dup = this.db
      .prepare(
        'SELECT 1 FROM tags WHERE id<>? AND classification_id=? AND IFNULL(group_id,0)=? AND name=? COLLATE NOCASE',
      )
      .get(id, cur.classification_id, groupId ?? 0, name);
    if (dup) return null;
    this.db.prepare('UPDATE tags SET name=?, group_id=? WHERE id=?').run(name, groupId, id);
    return this.listTags().find((t) => t.id === id) ?? null;
  }

  deleteTag(id: number): boolean {
    const cur = this.db.prepare('SELECT 1 FROM tags WHERE id=?').get(id);
    if (!cur) return false;
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM tag_refs WHERE tag_id=?').run(id);
      this.db.prepare('DELETE FROM tags WHERE id=?').run(id);
    });
    tx();
    return true;
  }

  /** 整体替换作品标签；返回最新标签，作品不存在返回 null。 */
  setWorkTags(workId: number, tagIds: number[]): TagRef[] | null {
    const row = this.db.prepare('SELECT work_key FROM works WHERE id=?').get(workId) as
      | { work_key: string }
      | undefined;
    if (!row) return null;
    this.replaceRefs('work', row.work_key, tagIds);
    this.db.prepare("UPDATE works SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(workId);
    return this.workTags(workId);
  }

  /**
   * 批量增删作品标签：保留每个作品原有标签，只对 add/remove 指定的标签操作。
   * 全事务执行；返回实际新增/删除的引用对数。
   */
  setAssetsTags(
    paths: string[],
    addTagIds: number[],
    removeTagIds: number[],
  ): { updated: number; added: number; removed: number } {
    const ps = [...new Set(paths.filter((p) => typeof p === 'string' && p.trim()))];
    const addIds = [...new Set(addTagIds)].filter((id) => Number.isInteger(id) && id > 0);
    const removeIds = [...new Set(removeTagIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!ps.length) throw new Error('asset not found');
    if (!addIds.length && !removeIds.length) throw new Error('no change');
    if (!this.tagsExist(addIds) || !this.tagsExist(removeIds)) throw new Error('tag not found');
    if (addIds.some((id) => removeIds.includes(id))) throw new Error('tag conflict');
    const placeholders = ps.map(() => '?').join(',');
    const rows = this.db.prepare(`SELECT path FROM assets WHERE path IN (${placeholders})`).all(...ps) as {
      path: string;
    }[];
    if (rows.length !== ps.length) throw new Error('asset not found');
    let added = 0;
    let removed = 0;
    const tx = this.db.transaction(() => {
      for (const p of ps) {
        const current = this.assetTags(p).map((t) => t.id);
        const next = current.filter((id) => !removeIds.includes(id));
        for (const id of addIds) if (!next.includes(id)) next.push(id);
        removed += current.filter((id) => removeIds.includes(id)).length;
        added += next.filter((id) => !current.includes(id)).length;
        this.replaceRefs('asset', p, next);
      }
    });
    tx();
    return { updated: ps.length, added, removed };
  }

  setWorksTags(
    workIds: number[],
    addTagIds: number[],
    removeTagIds: number[],
  ): { updated: number; added: number; removed: number } {
    const ids = [...new Set(workIds)].filter((id) => Number.isInteger(id) && id > 0);
    const addIds = [...new Set(addTagIds)].filter((id) => Number.isInteger(id) && id > 0);
    const removeIds = [...new Set(removeTagIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!ids.length) throw new Error('work not found');
    if (!addIds.length && !removeIds.length) throw new Error('no change');
    if (!this.tagsExist(addIds) || !this.tagsExist(removeIds)) throw new Error('tag not found');
    if (addIds.some((id) => removeIds.includes(id))) throw new Error('tag conflict');
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.db.prepare(`SELECT id, work_key FROM works WHERE id IN (${placeholders})`).all(...ids) as {
      id: number;
      work_key: string;
    }[];
    if (rows.length !== ids.length) throw new Error('work not found');

    let added = 0;
    let removed = 0;
    const tx = this.db.transaction(() => {
      const ins = this.db.prepare(
        'INSERT OR IGNORE INTO tag_refs(object_type, object_key, tag_id, ord, created_at) VALUES(?, ?, ?, ?, ?)',
      );
      const del = this.db.prepare("DELETE FROM tag_refs WHERE object_type='work' AND object_key=? AND tag_id=?");
      const maxOrd = this.db.prepare(
        "SELECT COALESCE(MAX(ord), -1) v FROM tag_refs WHERE object_type='work' AND object_key=?",
      );
      const touch = this.db.prepare("UPDATE works SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?");
      const now = new Date().toISOString();
      for (const r of rows) {
        let ord = (maxOrd.get(r.work_key) as { v: number }).v + 1;
        for (const tagId of addIds) {
          added += ins.run('work', r.work_key, tagId, ord, now).changes;
          ord++;
        }
        for (const tagId of removeIds) removed += del.run(r.work_key, tagId).changes;
        touch.run(r.id);
      }
    });
    tx();
    return { updated: ids.length, added, removed };
  }

  protected ensureClassificationRow(
    name: string,
    kind: 'work' | 'file' | 'custom',
    tone: TagTone,
    sort: number,
    templateKey: string,
  ): number {
    const byKey = this.db.prepare('SELECT id FROM tag_classifications WHERE template_key=?').get(templateKey) as
      | { id: number }
      | undefined;
    if (byKey) return byKey.id;
    const byName = this.db.prepare('SELECT id FROM tag_classifications WHERE name=? COLLATE NOCASE').get(name) as
      | { id: number }
      | undefined;
    if (byName) {
      this.db
        .prepare('UPDATE tag_classifications SET kind=?, tone=?, sort=?, template_key=? WHERE id=?')
        .run(kind, tone, sort, templateKey, byName.id);
      return byName.id;
    }
    const info = this.db
      .prepare(
        "INSERT INTO tag_classifications(name, kind, tone, sort, template_key, created_at) VALUES(?,?,?,?,?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      )
      .run(name, kind, tone, sort, templateKey);
    return Number(info.lastInsertRowid);
  }

  protected ensureGroupRow(
    classificationId: number,
    name: string,
    tone: TagTone,
    sort: number,
    templateKey: string,
  ): number {
    const byKey = this.db.prepare('SELECT id FROM tag_groups WHERE template_key=?').get(templateKey) as
      | { id: number }
      | undefined;
    if (byKey) return byKey.id;
    const byName = this.db
      .prepare('SELECT id FROM tag_groups WHERE classification_id=? AND name=? COLLATE NOCASE')
      .get(classificationId, name) as { id: number } | undefined;
    if (byName) {
      this.db.prepare('UPDATE tag_groups SET template_key=? WHERE id=?').run(templateKey, byName.id);
      return byName.id;
    }
    const info = this.db
      .prepare(
        "INSERT INTO tag_groups(classification_id, name, tone, sort, template_key, created_at) VALUES(?,?,?,?,?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      )
      .run(classificationId, name, tone, sort, templateKey);
    return Number(info.lastInsertRowid);
  }

  protected ensureTagRow(
    classificationId: number,
    groupId: number | null,
    name: string,
    templateKey: string,
  ): number {
    const byKey = this.db.prepare('SELECT id FROM tags WHERE template_key=?').get(templateKey) as
      | { id: number }
      | undefined;
    if (byKey) return byKey.id;
    const byName = this.db
      .prepare(
        'SELECT id FROM tags WHERE classification_id=? AND IFNULL(group_id,0)=? AND name=? COLLATE NOCASE',
      )
      .get(classificationId, groupId ?? 0, name) as { id: number } | undefined;
    if (byName) {
      this.db.prepare('UPDATE tags SET template_key=? WHERE id=?').run(templateKey, byName.id);
      return byName.id;
    }
    const info = this.db
      .prepare(
        "INSERT INTO tags(classification_id, group_id, name, template_key, created_at) VALUES(?,?,?,?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      )
      .run(classificationId, groupId, name, templateKey);
    return Number(info.lastInsertRowid);
  }

  /** 首次启动播种默认分类/分组/标签；文件分类的分组每次启动都会补齐。 */
  protected seedTags(): void {
    const workId = this.ensureClassificationRow('作品', 'work', 'default', 0, 'work');
    const fileId = this.ensureClassificationRow('文件', 'file', 'info', 1, 'file');
    DEFAULT_FILE_GROUPS.forEach((g, i) => this.ensureGroupRow(fileId, g.name, g.tone, i, `file:${g.key}`));
    if (this.getMeta(TAGS_SEED_META)) return;
    const tx = this.db.transaction(() => {
      DEFAULT_WORK_GROUPS.forEach((g, i) => {
        const groupId = this.ensureGroupRow(workId, g.name, g.tone, i, `work:${g.key}`);
        for (const name of g.tags) this.ensureTagRow(workId, groupId, name, `work:${g.key}:${name}`);
      });
      this.setMeta(TAGS_SEED_META, String(TAGS_SEED_VERSION));
    });
    tx();
  }

  /** 非破坏性恢复默认：补齐内置分类/分组/标签，不覆盖用户改名或删除的自定义内容。 */
  restoreDefaultTags(): { classificationsAdded: number; groupsAdded: number; tagsAdded: number } {
    const countOf = (table: string) =>
      (this.db.prepare(`SELECT COUNT(*) c FROM ${table}`).get() as { c: number }).c;
    const before = { c: countOf('tag_classifications'), g: countOf('tag_groups'), t: countOf('tags') };
    const tx = this.db.transaction(() => {
      const workId = this.ensureClassificationRow('作品', 'work', 'default', 0, 'work');
      const fileId = this.ensureClassificationRow('文件', 'file', 'info', 1, 'file');
      DEFAULT_FILE_GROUPS.forEach((g, i) => this.ensureGroupRow(fileId, g.name, g.tone, i, `file:${g.key}`));
      DEFAULT_WORK_GROUPS.forEach((g, i) => {
        const groupId = this.ensureGroupRow(workId, g.name, g.tone, i, `work:${g.key}`);
        for (const name of g.tags) this.ensureTagRow(workId, groupId, name, `work:${g.key}:${name}`);
      });
    });
    tx();
    const after = { c: countOf('tag_classifications'), g: countOf('tag_groups'), t: countOf('tags') };
    return {
      classificationsAdded: after.c - before.c,
      groupsAdded: after.g - before.g,
      tagsAdded: after.t - before.t,
    };
  }
}
