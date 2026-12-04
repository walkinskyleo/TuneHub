import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';

export function registerText(app: FastifyInstance, store: Store) {
  app.get('/api/text', async (req) => {
    const q = (req.query as { q?: string; limit?: string; offset?: string }) ?? {};
    const search = (q.q || '').toString().trim() || undefined;
    const limit = Math.min(Math.max(parseInt(String(q.limit ?? '100'), 10) || 100, 1), 500);
    const offset = Math.max(parseInt(String(q.offset ?? '0'), 10) || 0, 0);
    return {
      total: store.countTextAssets(search),
      items: store.listTextAssets(search, limit, offset),
    };
  });

  app.get('/api/text/:id', async (req, reply) => {
    const r = store.getAssetText(Number((req.params as { id: string }).id));
    if (!r) return reply.code(404).send({ error: 'not found' });
    return r;
  });

  app.post('/api/text/compare', async (req) => {
    const body = (req.body || {}) as { ids?: unknown[] };
    const ids = Array.isArray(body.ids) ? body.ids : [];
    return ids.map((id) => store.getAssetText(Number(id))).filter(Boolean);
  });
}
