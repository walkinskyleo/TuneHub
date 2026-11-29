import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';

export function registerSearch(app: FastifyInstance, store: Store) {
  app.get('/api/search', async (req) => {
    const q = ((req.query as Record<string, string | undefined>).q || '').toString().trim();
    if (!q) return { works: [], textHits: [] };
    return store.search(q);
  });
}
