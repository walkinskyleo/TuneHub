import { EDITABLE_WORK_FIELDS, type SortDir, type Store, type WorkPatch, type WorksSort } from '../../db/index.js';
import { getIndexEngine } from '../../index/index.js';
import { IMAGE_EXTS } from '../../platform/thumbs.js';
import { badRequest, conflict, notFound, unavailable } from '../../platform/errors.js';
import { bodyId, bodyIds, bodyText, pathId, qBool, qIdArray, qInt, qText, readBody } from '../../platform/http.js';
import type { FastifyInstance } from 'fastify';
const MAX_FIELD_LEN = 200;
const MAX_BATCH_WORKS = 2000;

/** 一次批量操作的公共校验：数量、上限、非空 */
function checkBatch(ids: number[], what: string): void {
  if (!ids.length) throw badRequest(`至少要选一个${what}`);
  if (ids.length > MAX_BATCH_WORKS) throw badRequest(`一次最多编辑 ${MAX_BATCH_WORKS} 个${what}`);
}

export function registerWorks(app: FastifyInstance, store: Store) {
  app.get('/api/works', async (req) => {
    const tags = qIdArray((req.query as Record<string, unknown>).tag);
    const filter = {
      q: qText((req.query as Record<string, unknown>).q),
      artist: qText((req.query as Record<string, unknown>).artist),
      artistMissing: qBool((req.query as Record<string, unknown>).artistMissing),
      tags,
    };
    const q = req.query as Record<string, unknown>;
    const sortRaw = qText(q.sort);
    const sort: WorksSort = sortRaw === 'name' || sortRaw === 'created' || sortRaw === 'assets' ? sortRaw : 'updated';
    const dirRaw = qText(q.dir);
    const dir: SortDir | undefined = dirRaw === 'asc' || dirRaw === 'desc' ? dirRaw : undefined;
    // 一次查询同时拿到 items 与 total，省掉第二次过滤扫描
    return store.listWorksPage({
      ...filter,
      sort,
      dir,
      limit: qInt(q.limit, 500, 1, 2000),
      offset: qInt(q.offset, 0, 0),
    });
  });

  /** 编辑页的候选值（库里已有的艺人 / 状态去重），不维护配置词典。 */
  app.get('/api/works/options', async () => store.workOptions());

  app.get('/api/works/:id', async (req) => {
    const w = store.getWork(pathId(req.params));
    if (!w) throw notFound();
    return w;
  });

  /**
   * 只重扫当前作品目录（含所有未标记子目录）。
   *
   * 用 `tree` 而不是 `work`：tree 会走 enrich，重新读取新增/变化音频的元数据与文本；
   * `work` 只换文件清单，会把资产属性写成 null。
   * 同步等待队列排空后再返回，前端拿到的是扫描后的最新作品。
   */
  app.post('/api/works/:id/scan', async (req) => {
    const id = pathId(req.params);
    const work = store.getWork(id);
    if (!work) throw notFound();
    const folderPath = work.folder_path ?? work.work_key;
    if (!folderPath) throw badRequest('作品没有目录');

    const engine = getIndexEngine();
    if (!engine) throw unavailable('索引引擎尚未启动');

    const startedAt = Date.now();
    engine.enqueue([{ kind: 'tree', dir: folderPath }]);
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
  app.put('/api/works/:id/tags', async (req) => {
    const id = pathId(req.params);
    const tagIds = bodyIds(readBody(req).tagIds, 'tagIds');
    try {
      const tags = store.setWorkTags(id, tagIds);
      if (!tags) throw notFound();
      return { ok: true, tags };
    } catch (e) {
      if (e instanceof Error && e.message === 'tag not found') throw badRequest('标签不存在');
      throw e;
    }
  });

  /**
   * 批量增删标签：只对明确指定的标签操作，保留每个作品原有标签。
   * 前端多选后一次提交，避免逐个作品请求。
   */
  app.post('/api/works/batch-tags', async (req) => {
    const body = readBody(req);
    const workIds = [...new Set(bodyIds(body.workIds, 'workIds'))];
    const addTagIds = [...new Set(bodyIds(body.addTagIds, 'addTagIds'))];
    const removeTagIds = [...new Set(bodyIds(body.removeTagIds, 'removeTagIds'))];
    checkBatch(workIds, '作品');
    if (!addTagIds.length && !removeTagIds.length) throw badRequest('没有要修改的标签');
    if (addTagIds.some((id) => removeTagIds.includes(id))) throw badRequest('同一个标签不能同时添加和移除');
    try {
      return { ok: true, ...store.setWorksTags(workIds, addTagIds, removeTagIds) };
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      if (e.message === 'tag not found') throw badRequest('标签不存在');
      if (e.message === 'work not found') throw notFound('部分作品不存在，请刷新后重试');
      if (e.message === 'no change') throw badRequest('没有要修改的标签');
      if (e.message === 'tag conflict') throw badRequest('同一个标签不能同时添加和移除');
      throw e;
    }
  });

  /** 批量设置艺人；artist 为空表示清空。新名字会自动登记。 */
  app.post('/api/works/batch-artist', async (req) => {
    const body = readBody(req);
    const workIds = [...new Set(bodyIds(body.workIds, 'workIds'))];
    checkBatch(workIds, '作品');
    if (body.artist !== null && body.artist !== undefined && typeof body.artist !== 'string') {
      throw badRequest('artist 必须是字符串或 null');
    }
    const artist = typeof body.artist === 'string' ? body.artist.trim() : null;
    if (artist && artist.length > MAX_FIELD_LEN) throw badRequest(`艺人名最长 ${MAX_FIELD_LEN} 字符`);
    return { ok: true, ...store.setWorksArtist(workIds, artist || null) };
  });

  /**
   * 改作品：只接受白名单字段，空字符串按「清空」处理（存 null）。
   * 改过的字段会记在 works.overrides 里，重扫不覆盖。
   */
  app.patch('/api/works/:id', async (req) => {
    const id = pathId(req.params);
    const body = readBody(req);
    const patch: WorkPatch = {};
    for (const f of EDITABLE_WORK_FIELDS) {
      if (!(f in body)) continue;
      const raw = body[f];
      if (raw !== null && typeof raw !== 'string') throw badRequest(`${f} 必须是字符串或 null`);
      const v = typeof raw === 'string' ? raw.trim() : null;
      if (v !== null && v.length > MAX_FIELD_LEN) throw badRequest(`${f} 最长 ${MAX_FIELD_LEN} 字符`);
      if (f === 'title' && !v) throw badRequest('标题不能为空');
      patch[f] = v || null;
    }
    if (!Object.keys(patch).length) throw badRequest('没有可改的字段');
    const row = store.updateWork(id, patch);
    if (!row) throw notFound();
    return { ok: true, work: row };
  });

  /** 手动指定封面：图片必须属于这个作品；选择会按相对路径保存，重扫后仍然有效。 */
  app.put('/api/works/:id/cover', async (req) => {
    const id = pathId(req.params);
    const assetId = bodyId(readBody(req).assetId, 'assetId');
    const asset = store.getAsset(assetId);
    if (!asset || asset.work_id !== id) throw notFound('资产不存在或不属于该作品');
    if (!IMAGE_EXTS.has(asset.ext.toLowerCase())) throw badRequest('只能选图片作为封面');
    const work = store.setWorkCover(id, assetId);
    if (!work) throw notFound();
    return { ok: true, work };
  });

  app.get('/api/artists', async () => store.listArtists());

  const artistName = (v: unknown): string => {
    if (typeof v !== 'string') throw badRequest(`艺人名需为 1–${MAX_FIELD_LEN} 个字符`);
    const name = v.trim();
    if (!name || name.length > MAX_FIELD_LEN) throw badRequest(`艺人名需为 1–${MAX_FIELD_LEN} 个字符`);
    return name;
  };

  app.post('/api/artists', async (req) => {
    const name = artistName(readBody(req).name);
    const item = store.createArtist(name);
    if (!item) throw conflict('艺人已存在');
    return { ok: true, item };
  });

  app.patch('/api/artists/:id', async (req) => {
    const id = pathId(req.params);
    const name = artistName(readBody(req).name);
    if (!store.getArtist(id)) throw notFound('艺人不存在');
    const duplicate = store.artistByName(name);
    if (duplicate && duplicate.id !== id) throw conflict('艺人已存在');
    const result = store.updateArtist(id, name);
    if (!result) throw conflict('艺人改名失败');
    return { ok: true, ...result };
  });

  app.delete('/api/artists/:id', async (req) => {
    const result = store.deleteArtist(pathId(req.params));
    if (!result) throw notFound('艺人不存在');
    return { ok: true, ...result };
  });

  app.get('/api/stats', async () => store.stats());
}
