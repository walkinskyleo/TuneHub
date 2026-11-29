import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';
import { DEFAULT_EXT_MAP, normalizeExt } from '../core/filetypes.js';
import type { ExtType } from '../core/filetypes.js';
import type { AssetRole } from '../core/types.js';

const ROLES: AssetRole[] = [
  'audio',
  'lyric',
  'note',
  'cover',
  'auth',
  'document',
  'project',
  'video',
  'image',
  'archive',
  'other',
];

function isRole(v: unknown): v is AssetRole {
  return typeof v === 'string' && ROLES.includes(v as AssetRole);
}

/** 扩展名类型字典：查询 / 修改 / 收录新发现 / 删除或恢复默认 */
export function registerFileTypes(app: FastifyInstance, store: Store) {
  app.get('/api/ext-types', async () => {
    const stats = store.extStats();
    const items = store.listExtTypes().map((t) => ({
      ...t,
      builtin: DEFAULT_EXT_MAP.has(t.ext),
      fileCount: stats.get(t.ext)?.fileCount ?? 0,
      bytes: stats.get(t.ext)?.bytes ?? 0,
    }));
    return { items, unknown: store.discoveredExts() };
  });

  app.put('/api/ext-types/:ext', async (req, reply) => {
    const ext = normalizeExt((req.params as { ext: string }).ext);
    if (!ext) return reply.code(400).send({ error: 'invalid ext' });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Partial<Omit<ExtType, 'ext'>> = {};

    if ('role' in body) {
      if (!isRole(body.role)) return reply.code(400).send({ error: 'invalid role' });
      patch.role = body.role;
    }
    if ('label' in body) patch.label = body.label === null ? null : String(body.label);
    if ('mime' in body) patch.mime = body.mime === null ? null : String(body.mime);
    if ('icon' in body) patch.icon = body.icon === null ? null : String(body.icon);
    if ('enabled' in body) patch.enabled = body.enabled ? 1 : 0;
    if ('playable' in body) patch.playable = body.playable ? 1 : 0;
    if ('editable' in body) patch.editable = body.editable ? 1 : 0;

    patch.source = 'user';
    const item = store.setExtType(ext, patch);
    return { item };
  });

  /** 把库里已出现但字典没有的扩展名收录进来 */
  app.post('/api/ext-types/adopt', async (req) => {
    const body = (req.body ?? {}) as { exts?: unknown; role?: unknown };
    const role: AssetRole = isRole(body.role) ? body.role : 'other';
    const list = Array.isArray(body.exts) ? body.exts : [];
    const seen = new Set<string>();
    let updated = 0;
    for (const raw of list) {
      const ext = normalizeExt(String(raw));
      if (!ext || seen.has(ext)) continue;
      seen.add(ext);
      store.setExtType(ext, { role, source: 'user' });
      updated++;
    }
    return { updated };
  });

  app.delete('/api/ext-types/:ext', async (req, reply) => {
    const ext = normalizeExt((req.params as { ext: string }).ext);
    if (!ext) return reply.code(400).send({ error: 'invalid ext' });
    const cur = store.extTypeMap().get(ext);
    if (!cur) return reply.code(404).send({ error: 'not found' });
    // 是否「内置」按种子表判定，而不是 source：编辑过内置行后 source 会变成 user
    if (DEFAULT_EXT_MAP.has(ext)) {
      return { reset: true, item: store.resetExtType(ext) };
    }
    store.deleteExtType(ext);
    return { deleted: true };
  });
}
