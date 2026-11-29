import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';

export function registerLibrary(app: FastifyInstance, store: Store) {
  app.get('/api/works', async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const limit = Math.min(parseInt(q.limit || '500', 10) || 500, 2000);
    const offset = parseInt(q.offset || '0', 10) || 0;
    return {
      total: store.countWorks({ q: q.q, artist: q.artist, status: q.status }),
      items: store.listWorks({ q: q.q, artist: q.artist, status: q.status, limit, offset }),
    };
  });

  app.get('/api/works/:id', async (req, reply) => {
    const w = store.getWork(Number((req.params as { id: string }).id));
    if (!w) return reply.code(404).send({ error: 'not found' });
    return w;
  });

  app.get('/api/artists', async () => store.listArtists());
  app.get('/api/stats', async () => store.stats());
}
