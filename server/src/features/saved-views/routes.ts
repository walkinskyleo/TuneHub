
import type { SavedViewScope } from '../../db/types.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
const SCOPES: SavedViewScope[] = ['works', 'assets', 'audio', 'text'];
const MAX_NAME = 40;
const MAX_CONFIG = 20_000;

function scopeOf(v: unknown): SavedViewScope | null {
  return typeof v === 'string' && (SCOPES as string[]).includes(v) ? (v as SavedViewScope) : null;
}

function nameOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s && s.length <= MAX_NAME ? s : null;
}

function configOf(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > MAX_CONFIG) return null;
  try {
    const parsed = JSON.parse(v);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? JSON.stringify(parsed) : null;
  } catch {
    return null;
  }
}

/** 保存视图：只保存筛选/排序配置，不保存任何内容归属。 */
export function registerSavedViews(app: FastifyInstance, store: Store) {
  app.get('/api/saved-views', async (req) => {
    const q = req.query as { scope?: string };
    const scope = scopeOf(q.scope);
    return { items: store.listSavedViews(scope ?? undefined) };
  });

  app.post('/api/saved-views', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = scopeOf(body.scope);
    const name = nameOf(body.name);
    const config = configOf(body.config);
    if (!scope) return reply.code(400).send({ error: 'scope 不合法' });
    if (!name) return reply.code(400).send({ error: `视图名需为 1–${MAX_NAME} 个字符` });
    if (!config) return reply.code(400).send({ error: 'config 必须是 JSON 对象字符串' });
    const item = store.createSavedView(scope, name, config, body.isDefault === true);
    if (!item) return reply.code(409).send({ error: '同一镜头下已有同名视图' });
    return { ok: true, item };
  });

  app.patch('/api/saved-views/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: { name?: string; config?: string; isDefault?: boolean; sort?: number } = {};
    if ('name' in body) {
      const name = nameOf(body.name);
      if (!name) return reply.code(400).send({ error: `视图名需为 1–${MAX_NAME} 个字符` });
      patch.name = name;
    }
    if ('config' in body) {
      const config = configOf(body.config);
      if (!config) return reply.code(400).send({ error: 'config 必须是 JSON 对象字符串' });
      patch.config = config;
    }
    if ('isDefault' in body) patch.isDefault = body.isDefault === true;
    if ('sort' in body) {
      const sort = Number(body.sort);
      if (!Number.isInteger(sort)) return reply.code(400).send({ error: 'sort 不合法' });
      patch.sort = sort;
    }
    const item = store.updateSavedView(id, patch);
    if (!item) return reply.code(409).send({ error: '视图不存在或名称重复' });
    return { ok: true, item };
  });

  app.delete('/api/saved-views/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    if (!store.deleteSavedView(id)) return reply.code(404).send({ error: '视图不存在' });
    return { ok: true };
  });
}
