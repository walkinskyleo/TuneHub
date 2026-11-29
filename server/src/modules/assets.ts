import { existsSync } from 'node:fs';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { openFile, revealFile } from '../core/shell.js';
import type { AssetRow, Store } from '../core/db.js';

/** 资产在系统里的两类动作：默认程序打开、在资源管理器中定位。 */
export function registerAssets(app: FastifyInstance, store: Store) {
  /** 资产必须先在库里，且磁盘上真的还在；否则回一句能看懂的话 */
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

  app.post('/api/assets/:id/open', async (req, reply) => {
    const a = locate(Number((req.params as { id: string }).id), reply);
    if (!a) return reply;
    openFile(a.path);
    return { ok: true, path: a.path };
  });

  app.post('/api/assets/:id/reveal', async (req, reply) => {
    const a = locate(Number((req.params as { id: string }).id), reply);
    if (!a) return reply;
    revealFile(a.path);
    return { ok: true, path: a.path };
  });
}
