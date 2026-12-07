import { TagsPart } from './tags.js';
import { WORK_COLS, likeArg, chunk, placeholders } from './sql.js';
import type { ArtistRow, AssetFilter, AssetListItem, AssetRow, AudioFilter, AudioListItem, AudioStats, ResolvedAsset, SortDir, TagRef, TextHit, TextListItem, WorkPatch, WorkRow, WorksSort } from './types.js';
/** 默认方向：名称升序，其余降序；用户再次选择同一项时显式传 dir 反向。 */
function worksOrderBy(sort: WorksSort | undefined, dirRaw: SortDir | undefined): string {
  const dir = dirRaw === 'asc' ? 'ASC' : dirRaw === 'desc' ? 'DESC' : sort === 'name' ? 'ASC' : 'DESC';
  return sort === 'name'
    ? `COALESCE(manual_title, title) COLLATE NOCASE ${dir}, id ${dir}`
    : sort === 'created'
      ? `COALESCE(created_at, updated_at) ${dir}, id ${dir}`
      : sort === 'assets'
        ? `asset_count ${dir}, updated_at ${dir}`
        : `updated_at ${dir}, id ${dir}`;
}

/** 内容层：作品 / 艺人 / 资产 / 音频 / 文本 / 搜索。 */
export abstract class ContentPart extends TagsPart {
  /** 作品筛选条件：列表与计数共用一份，避免两处逻辑走偏 */
  protected worksWhere(filter: {
    q?: string;
    artist?: string;
    artistMissing?: boolean;
    tag?: number;
    tags?: number[];
  }): { where: string[]; args: (string | number)[] } {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push("(COALESCE(manual_title, title) LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\')");
      args.push(likeArg(filter.q), likeArg(filter.q));
    }
    if (filter.artistMissing) {
      where.push("(artist IS NULL OR artist = '')");
    } else if (filter.artist) {
      where.push('artist = ?');
      args.push(filter.artist);
    }
    // 多选标签取交集：作品必须同时带上所有选中标签
    const tagIds = filter.tags?.length ? filter.tags : filter.tag ? [filter.tag] : [];
    for (const tagId of tagIds) {
      where.push(
        "EXISTS (SELECT 1 FROM tag_refs tr WHERE tr.object_type='work' AND tr.object_key=works.work_key AND tr.tag_id = ?)",
      );
      args.push(tagId);
    }
    return { where, args };
  }

  // ---- works 读 ----
  listWorks(
    filter: {
      q?: string;
      artist?: string;
      artistMissing?: boolean;
      tag?: number;
      tags?: number[];
      sort?: WorksSort;
      dir?: SortDir;
      limit?: number;
      offset?: number;
    } = {},
  ): WorkRow[] {
    const { where, args } = this.worksWhere(filter);
    const limit = Math.min(Math.max(filter.limit ?? 500, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    const sql = `SELECT ${WORK_COLS} FROM works ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${worksOrderBy(filter.sort, filter.dir)} LIMIT ? OFFSET ?`;
    return this.attachTags(this.db.prepare(sql).all(...args, limit, offset) as WorkRow[]);
  }

  /**
   * 列表 + 总数一次查完：`COUNT(*) OVER ()` 让同一次过滤同时给出总行数，
   * 省掉 countWorks 的第二遍扫描（作品/标签过滤都带 EXISTS 子查询，扫两遍不便宜）。
   */
  listWorksPage(
    filter: {
      q?: string;
      artist?: string;
      artistMissing?: boolean;
      tag?: number;
      tags?: number[];
      sort?: WorksSort;
      dir?: SortDir;
      limit?: number;
      offset?: number;
    } = {},
  ): { items: WorkRow[]; total: number } {
    const { where, args } = this.worksWhere(filter);
    const limit = Math.min(Math.max(filter.limit ?? 500, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    const sql = `SELECT ${WORK_COLS}, COUNT(*) OVER () AS __total FROM works ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${worksOrderBy(filter.sort, filter.dir)} LIMIT ? OFFSET ?`;
    const rows = this.db.prepare(sql).all(...args, limit, offset) as (WorkRow & { __total: number })[];
    // 空页（offset 越过末尾）拿不到窗口值，退回一次 count
    const total = rows.length ? rows[0].__total : offset > 0 ? this.countWorks(filter) : 0;
    const items = rows.map(({ __total: _t, ...w }) => w as WorkRow);
    return { items: this.attachTags(items), total };
  }

  countWorks(
    filter: {
      q?: string;
      artist?: string;
      artistMissing?: boolean;
      tag?: number;
      tags?: number[];
    } = {},
  ): number {
    const { where, args } = this.worksWhere(filter);
    const sql = `SELECT COUNT(*) c FROM works ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
    return (this.db.prepare(sql).get(...args) as { c: number }).c;
  }

  // ---- 音频库读 ----
  protected audioWhere(filter: AudioFilter): { where: string[]; args: (string | number)[] } {
    const where = ["a.role = 'audio'"];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push(
        "(a.base_title LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR COALESCE(w.manual_title, w.title) LIKE ? ESCAPE '\\' OR w.artist LIKE ? ESCAPE '\\')",
      );
      const like = likeArg(filter.q);
      args.push(like, like, like, like);
    }
    if (filter.artistMissing) {
      where.push("(w.artist IS NULL OR w.artist = '')");
    } else if (filter.artist) {
      where.push('w.artist = ?');
      args.push(filter.artist);
    }
    const tagIds = filter.tags?.length ? filter.tags : filter.tag ? [filter.tag] : [];
    for (const tagId of tagIds) {
      where.push(
        `(EXISTS (SELECT 1 FROM tag_refs tr WHERE tr.object_type='work' AND tr.object_key=w.work_key AND tr.tag_id = ?)
          OR EXISTS (SELECT 1 FROM tag_refs ar WHERE ar.object_type='asset' AND ar.object_key=a.path AND ar.tag_id = ?)
          OR EXISTS (SELECT 1 FROM tag_refs cr WHERE cr.object_type='category' AND cr.object_key=a.asset_root AND cr.tag_id = ?))`,
      );
      args.push(tagId, tagId, tagId);
    }
    return { where, args };
  }

  listAudio(filter: AudioFilter = {}): AudioListItem[] {
    const { where, args } = this.audioWhere(filter);
    const dir = filter.dir === 'asc' ? 'ASC' : filter.dir === 'desc' ? 'DESC' : filter.sort === 'name' ? 'ASC' : 'DESC';
    const orderBy =
      filter.sort === 'name'
        ? `a.base_title COLLATE NOCASE ${dir}, a.id ${dir}`
        : filter.sort === 'duration'
          ? `a.duration ${dir}, a.id ${dir}`
          : filter.sort === 'size'
            ? `a.size ${dir}, a.id ${dir}`
            : `a.mtime ${dir}, a.id ${dir}`;
    const limit = Math.min(Math.max(filter.limit ?? 2000, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    const rows = this.db
      .prepare(
        `SELECT a.id, a.work_id, a.asset_root, a.path, a.rel_path, a.ext, a.role, a.stem, a.master, a.version_tag,
                a.base_title, a.size, a.mtime, a.sample_rate, a.bit_depth, a.bitrate, a.duration,
                a.codec, a.channels,
                COALESCE(w.manual_title, w.title) AS work_title,
                w.artist, w.cover_asset_id
           FROM assets a LEFT JOIN works w ON w.id = a.work_id
          WHERE ${where.join(' AND ')}
          ORDER BY ${orderBy}
          LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset) as Omit<AudioListItem, 'tags' | 'assetTags'>[];
    return this.attachAudioTags(rows);
  }

  countAudio(filter: AudioFilter = {}): number {
    const { where, args } = this.audioWhere(filter);
    const r = this.db
      .prepare(`SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id = a.work_id WHERE ${where.join(' AND ')}`)
      .get(...args) as { c: number };
    return r.c;
  }

  audioStats(): AudioStats {
    const r = this.db
      .prepare(
        `SELECT COUNT(*) count, COALESCE(SUM(duration), 0) duration, COALESCE(SUM(size), 0) size,
                COALESCE(SUM(CASE WHEN duration IS NULL THEN 1 ELSE 0 END), 0) missing
           FROM assets WHERE role = 'audio'`,
      )
      .get() as { count: number; duration: number; size: number; missing: number };
    const artists = this.db
      .prepare(
        `SELECT COUNT(DISTINCT w.artist) c
           FROM assets a JOIN works w ON w.id = a.work_id
          WHERE a.role = 'audio' AND w.artist IS NOT NULL AND w.artist <> ''`,
      )
      .get() as { c: number };
    return { ...r, missing: Number(r.missing), artists: artists.c };
  }

  protected attachAudioTags(rows: Omit<AudioListItem, 'tags' | 'assetTags'>[]): AudioListItem[] {
    if (!rows.length) return [];
    const workIds = [...new Set(rows.map((r) => r.work_id).filter((id): id is number => id != null))];
    const workMap = new Map<number, TagRef[]>();
    if (workIds.length) {
      const tagRows = this.db
        .prepare(
          `SELECT w.id AS work_id, t.id, t.name, t.category_id, t.group_id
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
        category_id: number;
        group_id: number | null;
      }[];
      for (const t of tagRows) {
        const list = workMap.get(t.work_id) ?? [];
        list.push({ id: t.id, name: t.name, categoryId: t.category_id, groupId: t.group_id });
        workMap.set(t.work_id, list);
      }
    }

    const paths = [...new Set(rows.map((r) => r.path))];
    const assetMap = new Map<string, TagRef[]>();
    const assetRows = this.db
      .prepare(
        `SELECT tr.object_key AS asset_path, t.id, t.name, t.category_id, t.group_id
           FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
          WHERE tr.object_type='asset' AND tr.object_key IN (${paths.map(() => '?').join(',')})
          ORDER BY tr.object_key, tr.ord, tr.rowid`,
      )
      .all(...paths) as {
      asset_path: string;
      id: number;
      name: string;
      category_id: number;
      group_id: number | null;
    }[];
    for (const t of assetRows) {
      const list = assetMap.get(t.asset_path) ?? [];
      list.push({ id: t.id, name: t.name, categoryId: t.category_id, groupId: t.group_id });
      assetMap.set(t.asset_path, list);
    }

    const roots = [...new Set(rows.map((r) => r.asset_root).filter((p): p is string => !!p))];
    const categoryMap = new Map<string, TagRef[]>();
    if (roots.length) {
      const categoryRows = this.db
        .prepare(
          `SELECT tr.object_key AS root, t.id, t.name, t.category_id, t.group_id
             FROM tag_refs tr JOIN tags t ON t.id = tr.tag_id
            WHERE tr.object_type='category' AND tr.object_key IN (${roots.map(() => '?').join(',')})
            ORDER BY tr.object_key, tr.ord, tr.rowid`,
        )
        .all(...roots) as {
        root: string;
        id: number;
        name: string;
        category_id: number;
        group_id: number | null;
      }[];
      for (const t of categoryRows) {
        const list = categoryMap.get(t.root) ?? [];
        list.push({ id: t.id, name: t.name, categoryId: t.category_id, groupId: t.group_id });
        categoryMap.set(t.root, list);
      }
    }

    return rows.map((r) => ({
      ...r,
      tags: r.work_id != null ? (workMap.get(r.work_id) ?? []) : r.asset_root ? (categoryMap.get(r.asset_root) ?? []) : [],
      assetTags: assetMap.get(r.path) ?? [],
    }));
  }

  getWork(id: number): (WorkRow & { assets: AssetRow[] }) | null {
    const w = this.db.prepare(`SELECT ${WORK_COLS} FROM works WHERE id=?`).get(id) as WorkRow | undefined;
    if (!w) return null;
    const assets = this.db.prepare('SELECT * FROM assets WHERE work_id=? ORDER BY role, mtime DESC').all(id) as AssetRow[];
    return { ...this.attachTags([w])[0], assets: this.attachAssetTags(assets) };
  }

  workIdByFolder(folderPath: string): number | null {
    const r = this.db.prepare('SELECT id FROM works WHERE work_key=?').get(folderPath) as { id: number } | undefined;
    return r?.id ?? null;
  }

  listWorkFolders(): { id: number; folder_path: string | null }[] {
    return this.db.prepare(`SELECT id, work_key AS folder_path FROM works`).all() as {
      id: number;
      folder_path: string | null;
    }[];
  }

  /** 编辑页的候选值（库里已有的艺人去重），不维护配置词典。 */
  workOptions(): { artists: string[] } {
    return {
      artists: (this.db.prepare('SELECT name FROM artists ORDER BY name').all() as { name: string }[]).map((r) => r.name),
    };
  }

  getArtist(id: number): ArtistRow | null {
    return (this.db.prepare('SELECT * FROM artists WHERE id=?').get(id) as ArtistRow | undefined) ?? null;
  }

  artistByName(name: string): ArtistRow | null {
    return (
      (this.db.prepare('SELECT * FROM artists WHERE name=? COLLATE NOCASE').get(name) as ArtistRow | undefined) ?? null
    );
  }

  /** 新增艺人；同名（忽略大小写）返回 null。 */
  createArtist(raw: string): ArtistRow | null {
    const name = raw.trim();
    if (!name || this.artistByName(name)) return null;
    const info = this.db
      .prepare("INSERT INTO artists(name, created_at) VALUES(?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
      .run(name);
    return this.getArtist(Number(info.lastInsertRowid));
  }

  /** 作品保存时使用：存在则返回规范名称，不存在则自动登记。 */
  ensureArtist(raw: string): string | null {
    const name = raw.trim();
    if (!name) return null;
    const found = this.artistByName(name);
    if (found) return found.name;
    return this.createArtist(name)?.name ?? name;
  }

  /** 一批目录是不是作品目录（目录浏览用，一次查完，避免逐项 SQL） */
  workIdsByFolders(paths: string[]): Map<string, number> {
    const map = new Map<string, number>();
    for (const batch of chunk(paths)) {
      const rows = this.db
        .prepare(`SELECT id, work_key FROM works WHERE work_key IN (${placeholders(batch.length)})`)
        .all(...batch) as { id: number; work_key: string }[];
      for (const r of rows) map.set(r.work_key, r.id);
    }
    return map;
  }

  /** 艺人改名，并同步所有使用旧名的作品。 */
  updateArtist(id: number, raw: string): { item: ArtistRow; updatedWorks: number } | null {
    const name = raw.trim();
    const current = this.getArtist(id);
    if (!name || !current) return null;
    const duplicate = this.artistByName(name);
    if (duplicate && duplicate.id !== id) return null;
    const tx = this.db.transaction(() => {
      this.db.prepare('UPDATE artists SET name=? WHERE id=?').run(name, id);
      const info = this.db
        .prepare('UPDATE works SET artist=? WHERE artist=? COLLATE NOCASE')
        .run(name, current.name);
      return Number(info.changes);
    });
    const updatedWorks = tx();
    return { item: this.getArtist(id)!, updatedWorks };
  }

  /** 删除艺人并清空使用它的作品；作品本身不删除。 */
  deleteArtist(id: number): { item: ArtistRow; clearedWorks: number } | null {
    const current = this.getArtist(id);
    if (!current) return null;
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM artists WHERE id=?').run(id);
      const info = this.db.prepare('UPDATE works SET artist=NULL WHERE artist=? COLLATE NOCASE').run(current.name);
      return Number(info.changes);
    });
    const clearedWorks = tx();
    return { item: current, clearedWorks };
  }

  listArtists(): { id: number; name: string; workCount: number; audioCount: number }[] {
    return this.db
      .prepare(
        `SELECT ar.id, ar.name,
                COUNT(DISTINCT w.id) workCount,
                COUNT(a.id) audioCount
           FROM artists ar
           LEFT JOIN works w ON w.artist = ar.name
           LEFT JOIN assets a ON a.work_id = w.id AND a.role = 'audio'
          GROUP BY ar.id
          ORDER BY workCount DESC, ar.name`,
      )
      .all() as { id: number; name: string; workCount: number; audioCount: number }[];
  }

  /** 批量设置/清空一组作品的艺人；新名字会自动登记。 */
  setWorksArtist(ids: number[], raw: string | null): { updated: number; artist: string | null } {
    const artist = raw && raw.trim() ? this.ensureArtist(raw) : null;
    let updated = 0;
    const stamp = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      if (!chunk.length) continue;
      const info = this.db
        .prepare(`UPDATE works SET artist=?, updated_at=${stamp} WHERE id IN (${chunk.map(() => '?').join(',')})`)
        .run(artist, ...chunk);
      updated += Number(info.changes);
    }
    return { updated, artist };
  }

  /**
   * 改作品：title 写 manual_title（清空 = 恢复目录名），artist 直接写列。
   * 派生列不会被手填值覆盖，重扫只刷新派生列，因此「改过就丢」的问题不存在。
   */
  updateWork(id: number, patch: WorkPatch): WorkRow | null {
    const exists = this.db.prepare('SELECT 1 FROM works WHERE id=?').get(id);
    if (!exists) return null;
    const sets: string[] = [];
    const vals: (string | null)[] = [];
    if ('title' in patch) {
      sets.push('manual_title = ?');
      vals.push(patch.title ?? null);
    }
    if ('artist' in patch) {
      sets.push('artist = ?');
      vals.push(patch.artist ? this.ensureArtist(patch.artist) : null);
    }
    if (!sets.length) return null;
    sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
    this.db.prepare(`UPDATE works SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    return this.getWork(id);
  }

  /**
   * 手动选封面：记下作品内的相对路径，重扫重建 assets 后再解析成新的 id。
   * assetId 不属于该作品时返回 null（是否图片由 API 层校验）。
   */
  setWorkCover(id: number, assetId: number): (WorkRow & { assets: AssetRow[] }) | null {
    const asset = this.getAsset(assetId);
    if (!asset || asset.work_id !== id) return null;
    const key = asset.rel_path || asset.path;
    this.db
      .prepare(
        `UPDATE works SET cover_asset_id = ?, manual_cover_rel_path = ?,
                          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
      )
      .run(assetId, key, id);
    return this.getWork(id);
  }

  deleteWork(id: number): void {
    const tx = this.db.transaction(() => {
      const work = this.db.prepare('SELECT work_key FROM works WHERE id=?').get(id) as { work_key: string } | undefined;
      if (!work) return;
      const paths = this.db.prepare('SELECT path FROM assets WHERE work_id=?').all(id) as { path: string }[];
      const delAssetRefs = this.db.prepare("DELETE FROM tag_refs WHERE object_type='asset' AND object_key=?");
      for (const p of paths) delAssetRefs.run(p.path);
      this.db.prepare("DELETE FROM tag_refs WHERE object_type='work' AND object_key=?").run(work.work_key);
      this.db.prepare('DELETE FROM assets WHERE work_id=?').run(id);
      this.db.prepare('DELETE FROM works WHERE id=?').run(id);
    });
    tx();
  }

  // ---- assets 读 ----
  getAsset(id: number): AssetRow | null {
    const r = this.db.prepare('SELECT * FROM assets WHERE id=?').get(id) as AssetRow | undefined;
    return r ?? null;
  }

  /** 播放器队列重解析：按 path / 旧 id 找当前 asset，顺带取作品上下文。 */
  resolveAssets(paths: string[], ids: number[]): ResolvedAsset[] {
    const clauses: string[] = [];
    const args: (string | number)[] = [];
    if (paths.length) {
      clauses.push(`a.path IN (${paths.map(() => '?').join(',')})`);
      args.push(...paths);
    }
    if (ids.length) {
      clauses.push(`a.id IN (${ids.map(() => '?').join(',')})`);
      args.push(...ids);
    }
    if (!clauses.length) return [];
    return this.db
      .prepare(
        `SELECT a.id, a.path, a.rel_path, a.base_title, a.duration, a.work_id,
                COALESCE(w.manual_title, w.title) AS work_title, w.artist, w.cover_asset_id
           FROM assets a LEFT JOIN works w ON w.id = a.work_id
          WHERE ${clauses.join(' OR ')}`,
      )
      .all(...args) as ResolvedAsset[];
  }

  getAssetText(id: number): (AssetRow & { work_title: string | null }) | null {
    const r = this.db
      .prepare(
        `SELECT a.*, COALESCE(w.manual_title, w.title) work_title
           FROM assets a LEFT JOIN works w ON w.id = a.work_id WHERE a.id=?`,
      )
      .get(id) as (AssetRow & { work_title: string | null }) | undefined;
    if (!r || r.text_content == null) return null;
    return r;
  }

  listTextAssets(q?: string, limit = 100, offset = 0): TextListItem[] {
    const { where, args } = this.textWhere(q);
    const cols = `SELECT a.id, a.path, a.rel_path, a.base_title, a.ext, a.role, a.size, a.mtime, a.work_id, a.asset_root,
                         length(a.text_content) text_len, COALESCE(w.manual_title, w.title) work_title
                  FROM assets a LEFT JOIN works w ON w.id=a.work_id
                  WHERE ${where.join(' AND ')}
                  ORDER BY a.mtime DESC LIMIT ? OFFSET ?`;
    const rows = this.db
      .prepare(cols)
      .all(...args, Math.min(Math.max(limit, 1), 5000), Math.max(offset, 0)) as TextListItem[];
    return this.attachAssetTags(rows);
  }

  countTextAssets(q?: string): number {
    const { where, args } = this.textWhere(q);
    const r = this.db
      .prepare(`SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id=a.work_id WHERE ${where.join(' AND ')}`)
      .get(...args) as { c: number };
    return r.c;
  }

  protected textWhere(q?: string): { where: string[]; args: (string | number)[] } {
    const where = ['a.text_content IS NOT NULL'];
    const args: (string | number)[] = [];
    if (q) {
      // 也搜正文：前端搜索框写的是「搜索歌词 / 笔记 / 提示词」，只搜路径会让人以为没结果
      where.push(
        `(a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\'
          OR COALESCE(w.manual_title, w.title) LIKE ? ESCAPE '\\' OR a.text_content LIKE ? ESCAPE '\\')`,
      );
      args.push(likeArg(q), likeArg(q), likeArg(q), likeArg(q));
    }
    return { where, args };
  }

  listAssets(filter: AssetFilter = {}): AssetListItem[] {
    const { where, args } = this.assetWhere(filter);
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 5000);
    const offset = Math.max(filter.offset ?? 0, 0);
    const rows = this.db
      .prepare(
        `SELECT a.id, a.work_id, a.asset_root,
                CASE WHEN a.work_id IS NULL THEN 'asset' ELSE 'work' END AS source,
                a.path, a.rel_path, a.ext, a.role, a.stem, a.master, a.version_tag, a.base_title,
                a.size, a.mtime, a.duration,
                COALESCE(w.manual_title, w.title) AS work_title, w.artist, w.cover_asset_id
           FROM assets a LEFT JOIN works w ON w.id = a.work_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY a.mtime DESC, a.id DESC
          LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset) as AssetListItem[];
    return this.attachAssetTags(rows);
  }

  countAssets(filter: AssetFilter = {}): number {
    const { where, args } = this.assetWhere(filter);
    const r = this.db
      .prepare(`SELECT COUNT(*) c FROM assets a LEFT JOIN works w ON w.id = a.work_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`)
      .get(...args) as { c: number };
    return r.c;
  }

  protected assetWhere(filter: AssetFilter): { where: string[]; args: (string | number)[] } {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (filter.q) {
      where.push(
        `(a.path LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\'
          OR COALESCE(w.manual_title, w.title) LIKE ? ESCAPE '\\')`,
      );
      const like = likeArg(filter.q);
      args.push(like, like, like, like);
    }
    if (filter.role) {
      where.push('a.role = ?');
      args.push(filter.role);
    }
    if (filter.source === 'asset') where.push('a.work_id IS NULL');
    else if (filter.source === 'work') where.push('a.work_id IS NOT NULL');
    else if (filter.source === 'category') where.push('a.work_id IS NULL AND a.asset_root IS NOT NULL');
    else if (filter.source === 'loose') where.push('a.work_id IS NULL AND a.asset_root IS NULL');
    if (filter.root) {
      where.push('a.asset_root = ?');
      args.push(filter.root);
    }
    if (filter.categoryId != null) {
      where.push(
        `a.asset_root IN (SELECT path FROM folders WHERE level='category' AND category_id = ?)`,
      );
      args.push(filter.categoryId);
    }
    for (const tagId of filter.tagIds ?? []) {
      where.push(
        `(EXISTS (SELECT 1 FROM tag_refs tr WHERE tr.object_type='asset' AND tr.object_key=a.path AND tr.tag_id = ?)
          OR EXISTS (SELECT 1 FROM tag_refs wr JOIN works w2 ON w2.work_key=wr.object_key
                      WHERE wr.object_type='work' AND w2.id=a.work_id AND wr.tag_id = ?)
          OR EXISTS (SELECT 1 FROM tag_refs cr WHERE cr.object_type='category' AND cr.object_key=a.asset_root AND cr.tag_id = ?))`,
      );
      args.push(tagId, tagId, tagId);
    }
    return { where, args };
  }

  listAssetRoots(): { path: string; count: number }[] {
    return this.db
      .prepare(
        `SELECT asset_root AS path, COUNT(*) count
           FROM assets
          WHERE asset_root IS NOT NULL
          GROUP BY asset_root
          ORDER BY asset_root`,
      )
      .all() as { path: string; count: number }[];
  }

  search(q: string, limit = 100): { works: WorkRow[]; textHits: TextHit[] } {
    const like = likeArg(q);
    const works = this.attachTags(
      this.db
        .prepare(
          `SELECT ${WORK_COLS} FROM works
           WHERE COALESCE(manual_title, title) LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\'
           ORDER BY updated_at DESC LIMIT ?`,
        )
        .all(like, like, limit) as WorkRow[],
    );
    const textHits = this.db
      .prepare(
        `SELECT a.id, a.path, COALESCE(w.manual_title, w.title) work_title, w.artist artist, a.role,
                substr(a.text_content, max(1, instr(a.text_content, ?) - 40), 140) snippet
         FROM assets a LEFT JOIN works w ON w.id = a.work_id
         WHERE a.text_content IS NOT NULL AND (a.text_content LIKE ? ESCAPE '\\' OR a.rel_path LIKE ? ESCAPE '\\' OR a.base_title LIKE ? ESCAPE '\\')
         LIMIT ?`,
      )
      .all(q, like, like, like, limit) as TextHit[];
    return { works, textHits };
  }

  /** 音频元数据缓存：热路径（启动对账）直接复用，不重读文件头。 */
  audioMetaByPath(): Map<string, { size: number; mtime: number; meta: Record<string, number | string | undefined> }> {
    const rows = this.db
      .prepare(
        `SELECT path, size, mtime, sample_rate, bit_depth, bitrate, duration, codec, channels
           FROM assets WHERE role = 'audio'`,
      )
      .all() as {
      path: string;
      size: number;
      mtime: number;
      sample_rate: number | null;
      bit_depth: number | null;
      bitrate: number | null;
      duration: number | null;
      codec: string | null;
      channels: number | null;
    }[];
    const cache = new Map<string, { size: number; mtime: number; meta: Record<string, number | string | undefined> }>();
    for (const r of rows) {
      const hasMeta =
        r.duration != null || r.sample_rate != null || r.bit_depth != null || r.bitrate != null || r.codec != null || r.channels != null;
      if (!hasMeta) continue;
      cache.set(r.path, {
        size: r.size,
        mtime: r.mtime,
        meta: {
          duration: r.duration ?? undefined,
          sampleRate: r.sample_rate ?? undefined,
          bitDepth: r.bit_depth ?? undefined,
          bitrate: r.bitrate ?? undefined,
          codec: r.codec ?? undefined,
          channels: r.channels ?? undefined,
        },
      });
    }
    return cache;
  }

  /** 把作品上的艺人补进注册表，并把大小写/空白归一到同一名称。 */
  protected seedArtists(): void {
    const rows = this.db
      .prepare(
        `SELECT TRIM(artist) name FROM works
          WHERE artist IS NOT NULL AND TRIM(artist) <> ''
          GROUP BY TRIM(artist) COLLATE NOCASE`,
      )
      .all() as { name: string }[];
    if (!rows.length) return;
    const tx = this.db.transaction(() => {
      const ins = this.db.prepare(
        "INSERT OR IGNORE INTO artists(name, created_at) VALUES(?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      );
      for (const r of rows) ins.run(r.name);
      this.db
        .prepare(
          `UPDATE works SET artist = (SELECT a.name FROM artists a WHERE a.name = TRIM(works.artist) COLLATE NOCASE)
            WHERE artist IS NOT NULL AND TRIM(artist) <> ''`,
        )
        .run();
    });
    tx();
  }
}
