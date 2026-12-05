
import type { ScanRuleKind } from '../../db/types.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
const KINDS: ScanRuleKind[] = ['exclude_ext', 'ignore_glob'];

function kindOf(v: unknown): ScanRuleKind | null {
  return typeof v === 'string' && (KINDS as string[]).includes(v) ? (v as ScanRuleKind) : null;
}

function patternOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s && s.length <= 200 ? s : null;
}

/** 扫描规则：不索引扩展名 + 目录 glob。 */
export function registerScanRules(app: FastifyInstance, store: Store) {
  app.get('/api/scan-rules', async () => ({ items: store.listScanRules() }));

  app.post('/api/scan-rules', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = kindOf(body.kind);
    const pattern = patternOf(body.pattern);
    if (!kind) return reply.code(400).send({ error: 'kind 不合法' });
    if (!pattern) return reply.code(400).send({ error: '规则内容需为 1–200 个字符' });
    const item = store.createScanRule(kind, pattern, body.enabled !== false);
    if (!item) return reply.code(409).send({ error: '同样的规则已存在' });
    return { ok: true, item };
  });

  app.patch('/api/scan-rules/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: { enabled?: boolean; pattern?: string } = {};
    if ('enabled' in body) patch.enabled = body.enabled === true;
    if ('pattern' in body) {
      const pattern = patternOf(body.pattern);
      if (!pattern) return reply.code(400).send({ error: '规则内容需为 1–200 个字符' });
      patch.pattern = pattern;
    }
    const item = store.updateScanRule(id, patch);
    if (!item) return reply.code(409).send({ error: '规则不存在或重复' });
    return { ok: true, item };
  });

  app.delete('/api/scan-rules/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    if (!store.deleteScanRule(id)) return reply.code(404).send({ error: '规则不存在' });
    return { ok: true };
  });

  app.get('/api/categories/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const summary = store.categorySummary(id);
    if (!summary) return reply.code(404).send({ error: '分类不存在' });
    return summary;
  });
}
