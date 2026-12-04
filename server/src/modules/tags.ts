import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';
import { isTagTone, type TagTone } from '../core/tags.js';

const MAX_NAME = 40;

function nameOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s && s.length <= MAX_NAME ? s : null;
}

function toneOf(v: unknown): TagTone | undefined {
  return isTagTone(v) ? v : undefined;
}

function idOf(v: string): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function registerTags(app: FastifyInstance, store: Store) {
  app.get('/api/tags', async () => store.tagsData());

  app.post('/api/tag-categories', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = nameOf(body.name);
    if (!name) return reply.code(400).send({ error: `标签分组名需为 1–${MAX_NAME} 个字符` });
    const tone = toneOf(body.tone) ?? 'default';
    const item = store.createTagCategory(name, tone);
    if (!item) return reply.code(409).send({ error: '标签分组名已存在' });
    return { ok: true, item };
  });

  app.patch('/api/tag-categories/:id', async (req, reply) => {
    const id = idOf((req.params as { id: string }).id);
    if (!id) return reply.code(400).send({ error: 'bad id' });
    if (!store.categoryExists(id)) return reply.code(404).send({ error: '标签分组不存在' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: { name?: string; tone?: TagTone; sort?: number } = {};
    if ('name' in body) {
      const name = nameOf(body.name);
      if (!name) return reply.code(400).send({ error: `标签分组名需为 1–${MAX_NAME} 个字符` });
      patch.name = name;
    }
    if ('tone' in body) {
      const tone = toneOf(body.tone);
      if (!tone) return reply.code(400).send({ error: 'tone 不合法' });
      patch.tone = tone;
    }
    if ('sort' in body) {
      const sort = Number(body.sort);
      if (!Number.isInteger(sort) || sort < 0) return reply.code(400).send({ error: 'sort 必须是非负整数' });
      patch.sort = sort;
    }
    if (!Object.keys(patch).length) return reply.code(400).send({ error: '没有可改的字段' });
    const item = store.updateTagCategory(id, patch);
    if (!item) return reply.code(409).send({ error: '标签分组名已存在' });
    return { ok: true, item };
  });

  app.delete('/api/tag-categories/:id', async (req, reply) => {
    const id = idOf((req.params as { id: string }).id);
    if (!id) return reply.code(400).send({ error: 'bad id' });
    const res = store.deleteTagCategory(id);
    if (!res) return reply.code(404).send({ error: '标签分组不存在' });
    return { ok: true, ...res };
  });

  app.post('/api/tags', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = nameOf(body.name);
    if (!name) return reply.code(400).send({ error: `标签名需为 1–${MAX_NAME} 个字符` });
    let categoryId: number | null = null;
    if (body.categoryId != null) {
      const n = Number(body.categoryId);
      if (!Number.isInteger(n) || n <= 0) return reply.code(400).send({ error: 'bad categoryId' });
      if (!store.categoryExists(n)) return reply.code(400).send({ error: '标签分组不存在' });
      categoryId = n;
    }
    const item = store.createTag(name, categoryId);
    if (!item) return reply.code(409).send({ error: '该标签分组下已有同名标签' });
    return { ok: true, item };
  });

  app.patch('/api/tags/:id', async (req, reply) => {
    const id = idOf((req.params as { id: string }).id);
    if (!id) return reply.code(400).send({ error: 'bad id' });
    if (!store.tagExists(id)) return reply.code(404).send({ error: '标签不存在' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: { name?: string; categoryId?: number | null } = {};
    if ('name' in body) {
      const name = nameOf(body.name);
      if (!name) return reply.code(400).send({ error: `标签名需为 1–${MAX_NAME} 个字符` });
      patch.name = name;
    }
    if ('categoryId' in body) {
      if (body.categoryId == null) patch.categoryId = null;
      else {
        const n = Number(body.categoryId);
        if (!Number.isInteger(n) || n <= 0) return reply.code(400).send({ error: 'bad categoryId' });
        if (!store.categoryExists(n)) return reply.code(400).send({ error: '标签分组不存在' });
        patch.categoryId = n;
      }
    }
    if (!Object.keys(patch).length) return reply.code(400).send({ error: '没有可改的字段' });
    const item = store.updateTag(id, patch);
    if (!item) return reply.code(409).send({ error: '该标签分组下已有同名标签' });
    return { ok: true, item };
  });

  app.delete('/api/tags/:id', async (req, reply) => {
    const id = idOf((req.params as { id: string }).id);
    if (!id) return reply.code(400).send({ error: 'bad id' });
    if (!store.deleteTag(id)) return reply.code(404).send({ error: '标签不存在' });
    return { ok: true };
  });

  app.post('/api/tags/restore-defaults', async () => {
    const added = store.restoreDefaultTags();
    return { ok: true, ...added, ...store.tagsData() };
  });
}
