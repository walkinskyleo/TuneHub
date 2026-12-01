import type { FastifyInstance } from 'fastify';
import { EDITABLE_WORK_FIELDS, type Store, type WorkPatch, type WorksSort } from '../core/db.js';
import { getIndexEngine } from '../core/engine.js';
import { statusForWork } from '../core/queue.js';

const MAX_FIELD_LEN = 200;

export function registerLibrary(app: FastifyInstance, store: Store) {
  app.get('/api/works', async (req) => {
    const q = req.query as Record<string, string | string[] | undefined>;
    const limit = Math.min(parseInt(String(q.limit || '500'), 10) || 500, 2000);
    const offset = parseInt(String(q.offset || '0'), 10) || 0;
    const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const sortRaw = text(q.sort);
    const sort: WorksSort =
      sortRaw === 'name' || sortRaw === 'created' || sortRaw === 'assets' ? sortRaw : 'updated';
    const rawTags = q.tag === undefined ? [] : Array.isArray(q.tag) ? q.tag : [q.tag];
    const tags = [
      ...new Set(
        rawTags
          .flatMap((v) => String(v).split(','))
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0),
      ),
    ];
    return {
      total: store.countWorks({
        q: text(q.q),
        artist: text(q.artist),
        status: text(q.status),
        platform: text(q.platform),
        tags,
      }),
      items: store.listWorks({
        q: text(q.q),
        artist: text(q.artist),
        status: text(q.status),
        platform: text(q.platform),
        tags,
        sort,
        limit,
        offset,
      }),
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
   * 只重扫当前作品目录（含所有未标记子目录）。
   *
   * 用 `tree` 而不是 `work`：tree 会走 enrich，重新读取新增/变化音频的元数据与文本；
   * `work` 只换文件清单，会把资产属性写成 null。
   * 同步等待队列排空后再返回，前端拿到的是扫描后的最新作品。
   */
  app.post('/api/works/:id/scan', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });

    const work = store.getWork(id);
    if (!work) return reply.code(404).send({ error: 'not found' });
    const folderPath = work.folder_path ?? work.work_key;
    if (!folderPath) return reply.code(400).send({ error: '作品没有目录' });

    const engine = getIndexEngine();
    if (!engine) return reply.code(503).send({ error: '索引引擎尚未启动' });

    const startedAt = Date.now();
    engine.enqueue([
      { kind: 'tree', dir: folderPath, status: statusForWork(folderPath, store.folderMap()) },
    ]);
    await engine.drain();

    const fresh = store.getWork(id);
    return {
      ok: true,
      work: fresh,
      removed: fresh === null,
      errors: engine.status().queue?.lastErrors.length ?? 0,
      durationMs: Date.now() - startedAt,
      scannedAt: new Date().toISOString(),
    };
  });

  /** 整体替换作品标签（前端每次勾选/取消都提交完整集合）。 */
  app.put('/api/works/:id/tags', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as { tagIds?: unknown };
    if (!Array.isArray(body.tagIds) || body.tagIds.some((v) => !Number.isInteger(v) || (v as number) <= 0)) {
      return reply.code(400).send({ error: 'tagIds 必须是正整数数组' });
    }
    try {
      const tags = store.setWorkTags(id, body.tagIds as number[]);
      if (!tags) return reply.code(404).send({ error: 'not found' });
      return { ok: true, tags };
    } catch (e) {
      if (e instanceof Error && e.message === 'tag not found') return reply.code(400).send({ error: '标签不存在' });
      throw e;
    }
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
