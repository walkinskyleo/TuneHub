import { DEFAULT_EXT_MAP, normalizeExt } from '../../core/filetypes.js';
import type { AssetRole } from '../../core/types.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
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
    // 这些字段决定分类、播放和媒体类型，改错会让扫描/播放出现难以察觉的错误；只允许改中文名和忽略。
    const readOnly = (['role', 'playable', 'editable', 'mime', 'icon'] as const).find((key) => key in body);
    if (readOnly) return reply.code(400).send({ error: `field is read-only: ${readOnly}` });

    const patch: { label?: string | null; enabled?: number; source?: string } = {};
    if ('label' in body) patch.label = body.label === null ? null : String(body.label);
    if ('enabled' in body) patch.enabled = body.enabled ? 1 : 0;
    patch.source = 'user';
    const item = store.setExtType(ext, patch);
    return { item };
  });

  /** 把库里已出现但字典没有的扩展名收录进来 */
  app.post('/api/ext-types/adopt', async (req, reply) => {
    const body = (req.body ?? {}) as { exts?: unknown; role?: unknown; label?: unknown };
    if (body.role !== undefined && !isRole(body.role)) {
      return reply.code(400).send({ error: 'invalid role' });
    }
    const role: AssetRole = isRole(body.role) ? body.role : 'other';
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) || null : null;
    // 新类型没有内置能力定义：按角色给最小合理默认，避免选了“音频”却无法播放。
    const playable = role === 'audio' ? 1 : 0;
    const editable = role === 'lyric' || role === 'note' ? 1 : 0;
    const list = Array.isArray(body.exts) ? body.exts : [];
    const seen = new Set<string>();
    let updated = 0;
    for (const raw of list) {
      const ext = normalizeExt(String(raw));
      if (!ext || seen.has(ext)) continue;
      seen.add(ext);
      store.setExtType(ext, { role, label, playable, editable, source: 'user' });
      updated++;
    }
    return { ok: true, updated };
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
