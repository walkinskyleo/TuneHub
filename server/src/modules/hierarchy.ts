import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';
import { libraryRoots } from '../core/roots.js';
import type { FolderLevel } from '../core/types.js';

const LEVELS: FolderLevel[] = ['root', 'category', 'song', 'sub', 'unmarked'];

export function registerHierarchy(app: FastifyInstance, store: Store) {
  app.get('/api/hierarchy', async () => {
    let suggestions: unknown = [];
    try {
      suggestions = JSON.parse(store.getMeta('last_scan_suggestions') || '[]');
    } catch {
      suggestions = [];
    }
    return {
      roots: libraryRoots(store).map((path) => ({ path, level: 'root' as FolderLevel })),
      marks: store.listFolders(),
      suggestions,
    };
  });

  app.post('/api/fs/tag', async (req) => {
    const body = (req.body || {}) as {
      path?: string;
      level?: string;
      label?: string | null;
      items?: { path: string; level: string; label?: string | null }[];
    };
    const items =
      body.items ??
      (body.path && body.level ? [{ path: body.path, level: body.level, label: body.label ?? null }] : []);
    let updated = 0;
    for (const it of items) {
      if (!it.path || !LEVELS.includes(it.level as FolderLevel)) continue;
      if (it.level === 'unmarked') {
        store.deleteFolder(it.path);
      } else {
        store.setFolder(it.level as FolderLevel, it.path, it.label ?? null, null);
      }
      updated++;
    }
    // 资料库 = folders 里的 root 标记，标记变完直接返回新列表，无需再同步 config.json
    return { ok: true, updated, marks: store.listFolders(), roots: libraryRoots(store) };
  });

  app.delete('/api/fs/tag', async (req) => {
    const q = req.query as { path?: string };
    const b = (req.body || {}) as { path?: string };
    const path = b.path || q.path;
    if (path) store.deleteFolder(path);
    return { ok: true, marks: store.listFolders(), roots: libraryRoots(store) };
  });
}
