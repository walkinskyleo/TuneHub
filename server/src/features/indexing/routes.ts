import { getEngineStatus, getIndexEngine } from '../../index/index.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
/** 索引引擎的运维入口：查看进度/冲突，或手动全量重建。 */
export function registerIndexing(app: FastifyInstance, _store: Store) {
  app.get('/api/index/status', async () => ({
    mode: 'new',
    engine: getEngineStatus(),
  }));

  app.post('/api/index/rebuild', async (req, reply) => {
    const engine = getIndexEngine();
    if (!engine) {
      return reply.code(503).send({ error: '索引引擎尚未启动' });
    }
    const body = (req.body ?? {}) as { scope?: unknown; roots?: unknown; reparseAudio?: unknown };
    const reparseAudio = body.reparseAudio === true;
    if (body.scope === 'all' || (body.scope !== 'roots' && !Array.isArray(body.roots))) {
      engine.rebuild({ reparseAudio });
      return reply.code(202).send({ accepted: true, scopes: [{ kind: 'all' }], reparseAudio });
    }
    if (Array.isArray(body.roots) && body.roots.every((r) => typeof r === 'string')) {
      engine.enqueue([{ kind: 'roots', roots: body.roots as string[] }]);
      return reply.code(202).send({ accepted: true, scopes: [{ kind: 'roots', roots: body.roots }] });
    }
    return reply.code(400).send({ error: 'scope=all 或 roots:[...]' });
  });
}
