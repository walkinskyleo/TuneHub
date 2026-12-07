import { existsSync } from 'node:fs';
import { openFile, revealFile } from '../../platform/shell.js';
import type { FastifyInstance } from 'fastify';
import type { AssetRow } from '../../db/types.js';
import { Store } from '../../db/index.js';
import { ApiError, badRequest, notFound } from '../../platform/errors.js';
import { bodyIds, pathId, qIdArray, qInt, qText, readBody } from '../../platform/http.js';

/** 素材在系统里的两类动作：默认程序打开、在资源管理器中定位。 */
export function registerAssets(app: FastifyInstance, store: Store) {
  /** 素材必须先在库里，且磁盘上真的还在；否则抛 404 */
  function locate(id: number): AssetRow {
    const a = store.getAsset(id);
    if (!a) throw notFound('资产不存在（可能已被删除，重新扫描一下）');
    if (!existsSync(a.path)) throw notFound(`文件已不在磁盘上：${a.path}`);
    return a;
  }

  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

  /** 资产列表：默认所有资产；source=work/category/loose 只看作品内 / 自定义分类 / 零散。 */
  app.get('/api/assets', async (req) => {
    const q = req.query as Record<string, unknown>;
    const sourceRaw = qText(q.source);
    const source: 'all' | 'asset' | 'work' | 'category' | 'loose' =
      sourceRaw === 'asset' || sourceRaw === 'work' || sourceRaw === 'category' || sourceRaw === 'loose'
        ? sourceRaw
        : 'all';
    const categoryId = qInt(q.categoryId, 0, 0) || undefined;
    const filter = {
      q: qText(q.q),
      role: qText(q.role),
      source,
      root: qText(q.root),
      categoryId,
      tagIds: qIdArray(q.tag),
      limit: qInt(q.limit, 100, 1, 2000),
      offset: qInt(q.offset, 0, 0),
    };
    return {
      total: store.countAssets(filter),
      items: store.listAssets(filter),
      roots: store.listAssetRoots(),
    };
  });

  /** 整体替换某个资产的标签；资产按 path 定位，重扫后 id 变化也不影响。 */
  app.put('/api/assets/tags', async (req) => {
    const body = readBody(req);
    const path = typeof body.path === 'string' ? body.path.trim() : '';
    if (!path) throw badRequest('path 必填');
    const tagIds = bodyIds(body.tagIds, 'tagIds');
    try {
      const tags = store.setAssetTags(path, tagIds);
      if (!tags) throw notFound('资产不存在（可能已被删除，重新扫描一下）');
      return { ok: true, tags };
    } catch (e) {
      if (e instanceof Error && e.message === 'tag not found') throw badRequest('标签不存在');
      throw e;
    }
  });

  /** 批量增删资产标签；保留每个资产原有标签。 */
  app.post('/api/assets/batch-tags', async (req) => {
    const body = readBody(req);
    const paths = Array.isArray(body.paths)
      ? [...new Set(body.paths.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))]
      : [];
    const addTagIds = bodyIds(body.addTagIds, 'addTagIds');
    const removeTagIds = bodyIds(body.removeTagIds, 'removeTagIds');
    if (!paths.length) throw badRequest('paths 必填');
    if (!addTagIds.length && !removeTagIds.length) throw badRequest('没有要增删的标签');
    try {
      return { ok: true, ...store.setAssetsTags(paths, addTagIds, removeTagIds) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === 'asset not found') throw notFound('有资产已不在库里，重新扫描一下');
      if (msg === 'tag not found') throw badRequest('标签不存在');
      if (msg === 'tag conflict') throw badRequest('同一个标签不能同时添加和移除');
      throw e;
    }
  });

  /** 播放器队列启动重解析：asset id 会随重扫变化，按 path/旧 id 找回当前行。 */
  app.post('/api/assets/resolve', async (req) => {
    const body = readBody(req);
    const paths = Array.isArray(body.paths)
      ? [...new Set(body.paths.filter((v): v is string => typeof v === 'string' && v.length > 0))]
      : [];
    const ids = bodyIds(body.ids, 'ids');
    if (paths.length + ids.length > 500) throw badRequest('一次最多解析 500 项');
    return { items: store.resolveAssets(paths, ids) };
  });

  app.post('/api/assets/:id/open', async (req) => {
    const a = locate(pathId(req.params));
    let picker = false;
    try {
      // 系统没给这个扩展名配默认程序时，Windows 会弹「打开方式」选择框，不会报错
      picker = (await openFile(a.path)).picker;
    } catch (e) {
      throw new ApiError(422, `打不开这个文件：${why(e)}`);
    }
    return { ok: true, path: a.path, picker };
  });

  app.post('/api/assets/:id/reveal', async (req) => {
    const a = locate(pathId(req.params));
    try {
      await revealFile(a.path);
    } catch (e) {
      throw new ApiError(422, `无法在资源管理器中定位：${why(e)}`);
    }
    return { ok: true, path: a.path };
  });
}
