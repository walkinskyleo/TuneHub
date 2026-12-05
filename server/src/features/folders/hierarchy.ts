import { existsSync } from 'node:fs';
import { isWithin, libraryRoots, withinAnyRoot } from '../../platform/paths.js';
import type { FolderLevel } from '../../core/types.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
const LEVELS: FolderLevel[] = ['root', 'work', 'container', 'sub', 'unmarked'];

function baseName(p: string): string {
  const m = /[^\\/]+$/.exec(p.replace(/[\\/]+$/, ''));
  return m ? m[0] : p;
}

interface Suggestion {
  path?: string;
  kind?: string;
}

export function registerHierarchy(app: FastifyInstance, store: Store) {
  app.get('/api/hierarchy', async () => {
    const roots = libraryRoots(store);
    const marks = store.listFolders();

    // 标在资料库之外的标记：不会被遍历，用户看到「标了没反应」多半是这种情况
    const orphans = marks
      .filter((m) => !withinAnyRoot(m.path, roots))
      .map((m) => ({ path: m.path, name: baseName(m.path), level: m.level }));

    const invalid = marks
      .filter((m) => !existsSync(m.path))
      .map((m) => ({ path: m.path, name: baseName(m.path), level: m.level }));

    return {
      roots: roots.map((path) => ({ path, level: 'root' as FolderLevel })),
      marks,
      invalid,
      suggestions: [] as Suggestion[],
      orphans,
      categories: [] as { path: string; name: string; works: number; songCandidates: number }[],
    };
  });

  app.post('/api/fs/tag', async (req, reply) => {
    const body = (req.body || {}) as {
      path?: string;
      level?: string;
      label?: string | null;
      classificationId?: number | null;
      items?: { path: string; level: string; label?: string | null; classificationId?: number | null }[];
    };
    const items =
      body.items ??
      (body.path && body.level
        ? [{ path: body.path, level: body.level, label: body.label ?? null, classificationId: body.classificationId ?? null }]
        : []);

    // 作品和容器都是边界：内部不能再标记别的层级。
    const boundaries = store.listFolders().filter((m) => m.level === 'work' || m.level === 'container');
    for (const it of items) {
      if (!it.path || !LEVELS.includes(it.level as FolderLevel) || it.level === 'unmarked') continue;
      const owner = boundaries.find((s) => isWithin(it.path, s.path) && !isWithin(s.path, it.path));
      if (owner) {
        return reply.code(400).send({
          error: `「${baseName(it.path)}」属于${owner.level === 'container' ? '容器' : '作品'}「${baseName(owner.path)}」的内部，不能再单独标记`,
        });
      }
      if (it.level === 'container') {
        const cid = it.classificationId;
        if (!Number.isInteger(cid) || !cid || !store.classificationExists(cid)) {
          return reply.code(400).send({ error: '容器必须指定一个自定义标签分类' });
        }
      }
    }

    let updated = 0;
    for (const it of items) {
      if (!it.path || !LEVELS.includes(it.level as FolderLevel)) continue;
      if (it.level === 'unmarked') {
        store.deleteFolder(it.path);
      } else {
        const classificationId = it.level === 'container' ? (it.classificationId ?? null) : null;
        store.setFolder(it.level as FolderLevel, it.path, it.label ?? null, null, classificationId);
      }
      updated++;
    }
    return { ok: true, updated, marks: store.listFolders(), roots: libraryRoots(store) };
  });

  app.delete('/api/fs/tag', async (req) => {
    const q = req.query as { path?: string };
    const b = (req.body || {}) as { path?: string };
    const path = b.path || q.path;
    if (path) store.deleteFolder(path);
    return { ok: true, marks: store.listFolders(), roots: libraryRoots(store) };
  });

  /** 忽略/恢复目录：只控制扫描，不是分类标记。 */
  app.post('/api/fs/ignore', async (req, reply) => {
    const body = (req.body || {}) as { path?: string; ignored?: boolean };
    const path = typeof body.path === 'string' ? body.path.trim() : '';
    if (!path) return reply.code(400).send({ error: 'path 必填' });
    const roots = libraryRoots(store);
    if (!withinAnyRoot(path, roots)) return reply.code(400).send({ error: '只能忽略资料库内的目录' });
    const mark = store.listFolders().find((m) => m.path === path);
    if (mark && (mark.level === 'root' || mark.level === 'work' || mark.level === 'container')) {
      return reply.code(400).send({ error: '作品 / 容器 / 资料库目录不能忽略' });
    }
    store.setFolderIgnored(path, body.ignored !== false);
    return { ok: true, marks: store.listFolders() };
  });
}
