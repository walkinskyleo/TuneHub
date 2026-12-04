import { existsSync } from 'node:fs';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { openFile, revealFile } from '../core/shell.js';
import type { AssetRow, Store } from '../core/db.js';

/** 素材在系统里的两类动作：默认程序打开、在资源管理器中定位。 */
export function registerAssets(app: FastifyInstance, store: Store) {
  /** 素材必须先在库里，且磁盘上真的还在；否则回一句能看懂的话 */
  function locate(id: number, reply: FastifyReply): AssetRow | null {
    const a = store.getAsset(id);
    if (!a) {
      reply.code(404).send({ error: '资产不存在（可能已被删除，重新扫描一下）' });
      return null;
    }
    if (!existsSync(a.path)) {
      reply.code(404).send({ error: `文件已不在磁盘上：${a.path}` });
      return null;
    }
    return a;
  }

  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

  /** 资产库列表：默认所有资产；source=asset/work 只看独立资产/作品内资产。 */
  app.get('/api/assets', async (req) => {
    const q = req.query as Record<string, string | string[] | undefined>;
    const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const sourceRaw = text(q.source);
    const source: 'all' | 'asset' | 'work' =
      sourceRaw === 'asset' || sourceRaw === 'work' ? sourceRaw : 'all';
    const role = text(q.role)?.trim() || undefined;
    const root = text(q.root)?.trim() || undefined;
    const rawTags = q.tag === undefined ? [] : Array.isArray(q.tag) ? q.tag : [q.tag];
    const tagIds = [
      ...new Set(
        rawTags
          .flatMap((v) => String(v).split(','))
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0),
      ),
    ];
    const limit = Math.min(Math.max(parseInt(String(q.limit ?? '100'), 10) || 100, 1), 2000);
    const offset = Math.max(parseInt(String(q.offset ?? '0'), 10) || 0, 0);
    const filter = {
      q: text(q.q)?.trim() || undefined,
      role,
      source,
      root,
      tagIds,
      limit,
      offset,
    };
    return {
      total: store.countAssets(filter),
      items: store.listAssets(filter),
      roots: store.listAssetRoots(),
    };
  });

  /** 整体替换某个资产的标签；资产按 path 定位，重扫后 id 变化也不影响。 */
  app.put('/api/assets/tags', async (req, reply) => {
    const body = (req.body ?? {}) as { path?: unknown; tagIds?: unknown };
    const path = typeof body.path === 'string' ? body.path.trim() : '';
    if (!path) return reply.code(400).send({ error: 'path 必填' });
    if (!Array.isArray(body.tagIds) || body.tagIds.some((v) => !Number.isInteger(v) || (v as number) <= 0)) {
      return reply.code(400).send({ error: 'tagIds 必须是正整数数组' });
    }
    try {
      const tags = store.setAssetTags(path, body.tagIds as number[]);
      if (!tags) return reply.code(404).send({ error: '资产不存在（可能已被删除，重新扫描一下）' });
      return { ok: true, tags };
    } catch (e) {
      if (e instanceof Error && e.message === 'tag not found') return reply.code(400).send({ error: '标签不存在' });
      throw e;
    }
  });

  /** 播放器队列启动重解析：asset id 会随重扫变化，按 path/旧 id 找回当前行。 */
  app.post('/api/assets/resolve', async (req, reply) => {
    const body = (req.body ?? {}) as { paths?: unknown; ids?: unknown };
    const paths = Array.isArray(body.paths)
      ? [...new Set(body.paths.filter((v): v is string => typeof v === 'string' && v.length > 0))]
      : [];
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];
    if (paths.length + ids.length > 500) return reply.code(400).send({ error: '一次最多解析 500 项' });
    return { items: store.resolveAssets(paths, ids) };
  });

  app.post('/api/assets/:id/open', async (req, reply) => {
    const a = locate(Number((req.params as { id: string }).id), reply);
    if (!a) return reply;
    let picker = false;
    try {
      // 系统没给这个扩展名配默认程序时，Windows 会弹「打开方式」选择框，不会报错
      picker = (await openFile(a.path)).picker;
    } catch (e) {
      return reply.code(422).send({ error: `打不开这个文件：${why(e)}` });
    }
    return { ok: true, path: a.path, picker };
  });

  app.post('/api/assets/:id/reveal', async (req, reply) => {
    const a = locate(Number((req.params as { id: string }).id), reply);
    if (!a) return reply;
    try {
      await revealFile(a.path);
    } catch (e) {
      return reply.code(422).send({ error: `无法在资源管理器中定位：${why(e)}` });
    }
    return { ok: true, path: a.path };
  });
}
