
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
export function registerSearch(app: FastifyInstance, store: Store) {
  app.get('/api/search', async (req) => {
    const q = ((req.query as Record<string, string | undefined>).q || '').toString().trim();
    if (!q) return { works: [], textHits: [] };
    return store.search(q);
  });
}
