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
      reply.code(404).send({ error: '素材不存在（可能已被删除，重新扫描一下）' });
      return null;
    }
    if (!existsSync(a.path)) {
      reply.code(404).send({ error: `文件已不在磁盘上：${a.path}` });
      return null;
    }
    return a;
  }

  const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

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
