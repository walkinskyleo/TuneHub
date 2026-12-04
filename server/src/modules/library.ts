import type { FastifyInstance } from 'fastify';
import { EDITABLE_WORK_FIELDS, type SortDir, type Store, type WorkPatch, type WorksSort } from '../core/db.js';
import { getIndexEngine } from '../core/engine.js';
import { statusForWork } from '../core/queue.js';
import { IMAGE_EXTS } from '../core/thumbs.js';

const MAX_FIELD_LEN = 200;
const MAX_BATCH_WORKS = 2000;

export function registerLibrary(app: FastifyInstance, store: Store) {
  app.get('/api/works', async (req) => {
    const q = req.query as Record<string, string | string[] | undefined>;
    const limit = Math.min(parseInt(String(q.limit || '500'), 10) || 500, 2000);
    const offset = parseInt(String(q.offset || '0'), 10) || 0;
    const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const sortRaw = text(q.sort);
    const sort: WorksSort =
      sortRaw === 'name' || sortRaw === 'created' || sortRaw === 'assets' ? sortRaw : 'updated';
    const dirRaw = text(q.dir);
    const dir: SortDir | undefined = dirRaw === 'asc' || dirRaw === 'desc' ? dirRaw : undefined;
    const rawTags = q.tag === undefined ? [] : Array.isArray(q.tag) ? q.tag : [q.tag];
    const tags = [
      ...new Set(
        rawTags
          .flatMap((v) => String(v).split(','))
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0),
      ),
    ];
    return {
      total: store.countWorks({
        q: text(q.q),
        artist: text(q.artist),
        artistMissing: text(q.artistMissing) === '1',
        status: text(q.status),
        statusMissing: text(q.statusMissing) === '1',
        tags,
      }),
      items: store.listWorks({
        q: text(q.q),
        artist: text(q.artist),
        artistMissing: text(q.artistMissing) === '1',
        status: text(q.status),
        statusMissing: text(q.statusMissing) === '1',
        tags,
        sort,
        dir,
        limit,
        offset,
      }),
    };
  });

  /** 编辑页的候选值（库里已有的艺人 / 状态去重），不维护配置词典。 */
  app.get('/api/works/options', async () => store.workOptions());

  app.get('/api/works/:id', async (req, reply) => {
    const w = store.getWork(Number((req.params as { id: string }).id));
    if (!w) return reply.code(404).send({ error: 'not found' });
    return w;
  });

  /**
   * 只重扫当前作品目录（含所有未标记子目录）。
   *
   * 用 `tree` 而不是 `work`：tree 会走 enrich，重新读取新增/变化音频的元数据与文本；
   * `work` 只换文件清单，会把资产属性写成 null。
   * 同步等待队列排空后再返回，前端拿到的是扫描后的最新作品。
   */
  app.post('/api/works/:id/scan', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });

    const work = store.getWork(id);
    if (!work) return reply.code(404).send({ error: 'not found' });
    const folderPath = work.folder_path ?? work.work_key;
    if (!folderPath) return reply.code(400).send({ error: '作品没有目录' });

    const engine = getIndexEngine();
    if (!engine) return reply.code(503).send({ error: '索引引擎尚未启动' });

    const startedAt = Date.now();
    engine.enqueue([
      { kind: 'tree', dir: folderPath, status: statusForWork(folderPath, store.folderMap()) },
    ]);
    await engine.drain();

    const fresh = store.getWork(id);
    return {
      ok: true,
      work: fresh,
      removed: fresh === null,
      errors: engine.status().queue?.lastErrors.length ?? 0,
      durationMs: Date.now() - startedAt,
      scannedAt: new Date().toISOString(),
    };
  });

  /** 整体替换作品标签（前端每次勾选/取消都提交完整集合）。 */
  app.put('/api/works/:id/tags', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as { tagIds?: unknown };
    if (!Array.isArray(body.tagIds) || body.tagIds.some((v) => !Number.isInteger(v) || (v as number) <= 0)) {
      return reply.code(400).send({ error: 'tagIds 必须是正整数数组' });
    }
    try {
      const tags = store.setWorkTags(id, body.tagIds as number[]);
      if (!tags) return reply.code(404).send({ error: 'not found' });
      return { ok: true, tags };
    } catch (e) {
      if (e instanceof Error && e.message === 'tag not found') return reply.code(400).send({ error: '标签不存在' });
      throw e;
    }
  });

  /**
   * 批量增删标签：只对明确指定的标签操作，保留每个作品原有标签。
   * 前端多选后一次提交，避免逐个作品请求。
   */
  app.post('/api/works/batch-tags', async (req, reply) => {
    const body = (req.body ?? {}) as {
      workIds?: unknown;
      addTagIds?: unknown;
      removeTagIds?: unknown;
    };
    const readIds = (v: unknown): number[] | null => {
      if (v === undefined) return [];
      if (!Array.isArray(v) || v.some((x) => !Number.isInteger(x) || (x as number) <= 0)) return null;
      return [...new Set(v as number[])];
    };
    const workIds = readIds(body.workIds);
    const addTagIds = readIds(body.addTagIds);
    const removeTagIds = readIds(body.removeTagIds);
    if (!workIds || !addTagIds || !removeTagIds) {
      return reply.code(400).send({ error: 'workIds/addTagIds/removeTagIds 必须是正整数数组' });
    }
    if (!workIds.length) return reply.code(400).send({ error: '至少要选一个作品' });
    if (workIds.length > MAX_BATCH_WORKS) {
      return reply.code(400).send({ error: `一次最多编辑 ${MAX_BATCH_WORKS} 个作品` });
    }
    if (!addTagIds.length && !removeTagIds.length) {
      return reply.code(400).send({ error: '没有要修改的标签' });
    }
    if (addTagIds.some((id) => removeTagIds.includes(id))) {
      return reply.code(400).send({ error: '同一个标签不能同时添加和移除' });
    }
    try {
      return { ok: true, ...store.setWorksTags(workIds, addTagIds, removeTagIds) };
    } catch (e) {
      if (e instanceof Error && e.message === 'tag not found') return reply.code(400).send({ error: '标签不存在' });
      if (e instanceof Error && e.message === 'work not found') {
        return reply.code(404).send({ error: '部分作品不存在，请刷新后重试' });
      }
      if (e instanceof Error && e.message === 'no change') return reply.code(400).send({ error: '没有要修改的标签' });
      if (e instanceof Error && e.message === 'tag conflict') {
        return reply.code(400).send({ error: '同一个标签不能同时添加和移除' });
      }
      throw e;
    }
  });

  /** 批量设置艺人；artist 为空表示清空。新名字会自动登记。 */
  app.post('/api/works/batch-artist', async (req, reply) => {
    const body = (req.body ?? {}) as { workIds?: unknown; artist?: unknown };
    const workIds = Array.isArray(body.workIds)
      ? [...new Set(body.workIds.filter((x): x is number => Number.isInteger(x) && (x as number) > 0))]
      : [];
    if (!workIds.length) return reply.code(400).send({ error: '至少要选一个作品' });
    if (workIds.length > MAX_BATCH_WORKS) {
      return reply.code(400).send({ error: `一次最多编辑 ${MAX_BATCH_WORKS} 个作品` });
    }
    if (body.artist !== null && body.artist !== undefined && typeof body.artist !== 'string') {
      return reply.code(400).send({ error: 'artist 必须是字符串或 null' });
    }
    const artist = typeof body.artist === 'string' ? body.artist.trim() : null;
    if (artist && artist.length > MAX_FIELD_LEN) {
      return reply.code(400).send({ error: `艺人名最长 ${MAX_FIELD_LEN} 字符` });
    }
    return { ok: true, ...store.setWorksArtist(workIds, artist || null) };
  });

  /**
   * 改作品：只接受白名单字段，空字符串按「清空」处理（存 null）。
   * 改过的字段会记在 works.overrides 里，重扫不覆盖。
   */
  app.patch('/api/works/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: WorkPatch = {};
    for (const f of EDITABLE_WORK_FIELDS) {
      if (!(f in body)) continue;
      const raw = body[f];
      if (raw !== null && typeof raw !== 'string') {
        return reply.code(400).send({ error: `${f} 必须是字符串或 null` });
      }
      const v = typeof raw === 'string' ? raw.trim() : null;
      if (v !== null && v.length > MAX_FIELD_LEN) {
        return reply.code(400).send({ error: `${f} 最长 ${MAX_FIELD_LEN} 字符` });
      }
      if (f === 'title' && !v) return reply.code(400).send({ error: '标题不能为空' });
      patch[f] = v || null;
    }
    if (!Object.keys(patch).length) return reply.code(400).send({ error: '没有可改的字段' });
    const row = store.updateWork(id, patch);
    if (!row) return reply.code(404).send({ error: 'not found' });
    return { ok: true, work: row };
  });

  /** 手动指定封面：图片必须属于这个作品；选择会按相对路径保存，重扫后仍然有效。 */
  app.put('/api/works/:id/cover', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as { assetId?: unknown };
    const assetId = Number(body.assetId);
    if (!Number.isInteger(assetId) || assetId <= 0) return reply.code(400).send({ error: 'assetId 必须是正整数' });

    const asset = store.getAsset(assetId);
    if (!asset || asset.work_id !== id) return reply.code(404).send({ error: '资产不存在或不属于该作品' });
    if (!IMAGE_EXTS.has(asset.ext.toLowerCase())) return reply.code(400).send({ error: '只能选图片作为封面' });

    const work = store.setWorkCover(id, assetId);
    if (!work) return reply.code(404).send({ error: 'not found' });
    return { ok: true, work };
  });

  app.get('/api/artists', async () => store.listArtists());

  const artistName = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const name = v.trim();
    return name && name.length <= MAX_FIELD_LEN ? name : null;
  };

  app.post('/api/artists', async (req, reply) => {
    const body = (req.body ?? {}) as { name?: unknown };
    const name = artistName(body.name);
    if (!name) return reply.code(400).send({ error: `艺人名需为 1–${MAX_FIELD_LEN} 个字符` });
    const item = store.createArtist(name);
    if (!item) return reply.code(409).send({ error: '艺人已存在' });
    return { ok: true, item };
  });

  app.patch('/api/artists/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as { name?: unknown };
    const name = artistName(body.name);
    if (!name) return reply.code(400).send({ error: `艺人名需为 1–${MAX_FIELD_LEN} 个字符` });
    const current = store.getArtist(id);
    if (!current) return reply.code(404).send({ error: '艺人不存在' });
    const duplicate = store.artistByName(name);
    if (duplicate && duplicate.id !== id) return reply.code(409).send({ error: '艺人已存在' });
    const result = store.updateArtist(id, name);
    if (!result) return reply.code(409).send({ error: '艺人改名失败' });
    return { ok: true, ...result };
  });

  app.delete('/api/artists/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const result = store.deleteArtist(id);
    if (!result) return reply.code(404).send({ error: '艺人不存在' });
    return { ok: true, ...result };
  });

  app.get('/api/stats', async () => store.stats());
}
