import { isTagTone, type TagTone } from '../../core/tags.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
import { badRequest, conflict, notFound } from '../../platform/errors.js';
import { bodyIds, bodyId, pathId, qText, readBody } from '../../platform/http.js';

const MAX_NAME = 40;

function nameOf(v: unknown, label: string): string {
  if (typeof v !== 'string') throw badRequest(`${label}需为 1–${MAX_NAME} 个字符`);
  const s = v.trim();
  if (!s || s.length > MAX_NAME) throw badRequest(`${label}需为 1–${MAX_NAME} 个字符`);
  return s;
}

function toneOf(v: unknown): TagTone | undefined {
  return isTagTone(v) ? v : undefined;
}

/** 排序值：非负整数 */
function sortOf(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw badRequest('sort 必须是非负整数');
  return n;
}

/** 标签字典：分类 → 分组 → 标签。引用关系由作品/资产接口负责。 */
export function registerTags(app: FastifyInstance, store: Store) {
  app.get('/api/tags', async () => store.tagsData());

  // ---- 分类 ----
  app.post('/api/tag-classifications', async (req) => {
    const body = readBody(req);
    const name = nameOf(body.name, '分类名');
    const item = store.createClassification(name, 'custom', toneOf(body.tone) ?? 'default');
    if (!item) throw conflict('分类名已存在');
    return { ok: true, item };
  });

  app.patch('/api/tag-classifications/:id', async (req) => {
    const id = pathId(req.params);
    if (!store.classificationExists(id)) throw notFound('分类不存在');
    const body = readBody(req);
    const patch: { name?: string; tone?: TagTone; sort?: number } = {};
    if ('name' in body) patch.name = nameOf(body.name, '分类名');
    if ('tone' in body) {
      const tone = toneOf(body.tone);
      if (!tone) throw badRequest('tone 不合法');
      patch.tone = tone;
    }
    if ('sort' in body) patch.sort = sortOf(body.sort);
    if (!Object.keys(patch).length) throw badRequest('没有可改的字段');
    const item = store.updateClassification(id, patch);
    if (!item) throw conflict('内置分类不可改名，或名称已存在');
    return { ok: true, item };
  });

  app.delete('/api/tag-classifications/:id', async (req) => {
    const id = pathId(req.params);
    try {
      const res = store.deleteClassification(id);
      if (!res) throw notFound('分类不存在');
      return { ok: true, ...res };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === 'classification is builtin') throw conflict('内置分类不能删除');
      if (msg === 'classification in use') throw conflict('还有容器使用这个分类，先处理容器');
      throw e;
    }
  });

  // ---- 分组 ----
  app.post('/api/tag-groups', async (req) => {
    const body = readBody(req);
    const name = nameOf(body.name, '分组名');
    const classificationId = bodyId(body.classificationId, 'classificationId');
    if (!store.classificationExists(classificationId)) throw notFound('分类不存在');
    const item = store.createTagGroup(classificationId, name, toneOf(body.tone) ?? 'default');
    if (!item) throw conflict('该分类下已有同名分组');
    return { ok: true, item };
  });

  app.patch('/api/tag-groups/:id', async (req) => {
    const id = pathId(req.params);
    if (!store.groupExists(id)) throw notFound('分组不存在');
    const body = readBody(req);
    const patch: { name?: string; tone?: TagTone; sort?: number } = {};
    if ('name' in body) patch.name = nameOf(body.name, '分组名');
    if ('tone' in body) {
      const tone = toneOf(body.tone);
      if (!tone) throw badRequest('tone 不合法');
      patch.tone = tone;
    }
    if ('sort' in body) patch.sort = sortOf(body.sort);
    if (!Object.keys(patch).length) throw badRequest('没有可改的字段');
    const item = store.updateTagGroup(id, patch);
    if (!item) throw conflict('该分类下已有同名分组');
    return { ok: true, item };
  });

  app.delete('/api/tag-groups/:id', async (req) => {
    const res = store.deleteTagGroup(pathId(req.params));
    if (!res) throw notFound('分组不存在');
    return { ok: true, ...res };
  });

  // ---- 标签 ----
  app.post('/api/tags', async (req) => {
    const body = readBody(req);
    const name = nameOf(body.name, '标签名');
    const classificationId = bodyId(body.classificationId, 'classificationId');
    if (!store.classificationExists(classificationId)) throw notFound('分类不存在');
    const groupId = body.groupId == null ? null : bodyId(body.groupId, 'groupId');
    const item = store.createTag(classificationId, name, groupId);
    if (!item) throw conflict('该分组下已有同名标签');
    return { ok: true, item };
  });

  app.patch('/api/tags/:id', async (req) => {
    const id = pathId(req.params);
    if (!store.tagExists(id)) throw notFound('标签不存在');
    const body = readBody(req);
    const patch: { name?: string; groupId?: number | null } = {};
    if ('name' in body) patch.name = nameOf(body.name, '标签名');
    if ('groupId' in body) patch.groupId = body.groupId == null ? null : bodyId(body.groupId, 'groupId');
    if (!Object.keys(patch).length) throw badRequest('没有可改的字段');
    const item = store.updateTag(id, patch);
    if (!item) throw conflict('该分组下已有同名标签，或分组不属于同一分类');
    return { ok: true, item };
  });

  app.post('/api/tags/:id/move', async (req) => {
    const id = pathId(req.params);
    const dir = Number(readBody(req).dir);
    if (dir !== -1 && dir !== 1) throw badRequest('dir 只能是 -1 或 1');
    if (!store.moveTag(id, dir)) throw badRequest('已经到边界或标签不存在');
    return { ok: true };
  });

  app.post('/api/tags/:id/merge', async (req) => {
    const id = pathId(req.params);
    const targetId = bodyId(readBody(req).targetId, 'targetId');
    if (!store.tagById(id) || !store.tagById(targetId)) throw notFound('标签不存在');
    const item = store.mergeTag(id, targetId);
    if (!item) throw conflict('只能合并同一分类下的标签');
    return { ok: true, item };
  });

  app.delete('/api/tags/:id', async (req) => {
    if (!store.deleteTag(pathId(req.params))) throw notFound('标签不存在');
    return { ok: true };
  });

  app.get('/api/containers/tags', async (req) => {
    const path = qText((req.query as Record<string, unknown>).path);
    if (!path) throw badRequest('path 必填');
    return { path, tags: store.containerTags(path) };
  });

  app.put('/api/containers/tags', async (req) => {
    const body = readBody(req);
    const path = typeof body.path === 'string' ? body.path.trim() : '';
    if (!path) throw badRequest('path 必填');
    const tags = store.setContainerTags(path, bodyIds(body.tagIds, 'tagIds'));
    if (!tags) throw notFound('容器不存在（只能给容器标记的目录打标签）');
    return { ok: true, tags };
  });

  app.post('/api/tags/restore-defaults', async () => {
    const added = store.restoreDefaultTags();
    return { ok: true, ...added, ...store.tagsData() };
  });
}
