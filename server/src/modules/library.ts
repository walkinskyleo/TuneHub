import type { FastifyInstance } from 'fastify';
import { EDITABLE_WORK_FIELDS, type Store, type WorkPatch } from '../core/db.js';

const MAX_FIELD_LEN = 200;

export function registerLibrary(app: FastifyInstance, store: Store) {
  app.get('/api/works', async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const limit = Math.min(parseInt(q.limit || '500', 10) || 500, 2000);
    const offset = parseInt(q.offset || '0', 10) || 0;
    return {
      total: store.countWorks({ q: q.q, artist: q.artist, status: q.status, platform: q.platform }),
      items: store.listWorks({ q: q.q, artist: q.artist, status: q.status, platform: q.platform, limit, offset }),
    };
  });

  /** 编辑页的候选值（库里已有的艺人 / 状态 / 平台去重），不维护配置词典。 */
  app.get('/api/works/options', async () => store.workOptions());

  app.get('/api/works/:id', async (req, reply) => {
    const w = store.getWork(Number((req.params as { id: string }).id));
    if (!w) return reply.code(404).send({ error: 'not found' });
    return w;
  });

  /**
   * 改作品：只接受白名单字段，空字符串按「清空」处理（存 null）。
   * 改过的字段会记在 works.overrides 里，重扫不覆盖。
   */
  app.patch('/api/works/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: WorkPatch = {};
    for (const f of EDITABLE_WORK_FIELDS) {
      if (!(f in body)) continue;
      const raw = body[f];
      if (raw !== null && typeof raw !== 'string') {
        return reply.code(400).send({ error: `${f} 必须是字符串或 null` });
      }
      const v = typeof raw === 'string' ? raw.trim() : null;
      if (v !== null && v.length > MAX_FIELD_LEN) {
        return reply.code(400).send({ error: `${f} 最长 ${MAX_FIELD_LEN} 字符` });
      }
      if (f === 'title' && !v) return reply.code(400).send({ error: '标题不能为空' });
      patch[f] = v || null;
    }
    if (!Object.keys(patch).length) return reply.code(400).send({ error: '没有可改的字段' });
    const row = store.updateWork(id, patch);
    if (!row) return reply.code(404).send({ error: 'not found' });
    return { ok: true, work: row };
  });

  app.get('/api/artists', async () => store.listArtists());
  app.get('/api/stats', async () => store.stats());
}
