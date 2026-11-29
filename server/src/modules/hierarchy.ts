import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../core/config.js';
import { saveConfig } from '../core/config.js';
import type { Store } from '../core/db.js';
import { effectiveRoots } from '../core/roots.js';
import type { FolderLevel } from '../core/types.js';

const LEVELS: FolderLevel[] = ['root', 'category', 'song', 'sub', 'unmarked'];

/** 资料库标记变化后同步 config.roots，保持 config.json 与 folders 表一致。 */
function syncRoots(store: Store, cfg: AppConfig) {
  cfg.roots = store.rootsFromFolders();
  saveConfig(cfg);
}

export function registerHierarchy(app: FastifyInstance, store: Store, cfg: AppConfig) {
  app.get('/api/hierarchy', async () => {
    let suggestions: unknown = [];
    try {
      suggestions = JSON.parse(store.getMeta('last_scan_suggestions') || '[]');
    } catch {
      suggestions = [];
    }
    return {
      roots: effectiveRoots(cfg, store).map((path) => ({ path, level: 'root' as FolderLevel })),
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
    let touchedRoot = false;
    for (const it of items) {
      if (!it.path || !LEVELS.includes(it.level as FolderLevel)) continue;
      if (it.level === 'unmarked') {
        const prev = store.listFolders().find((f) => f.path === it.path);
        if (prev?.level === 'root') touchedRoot = true;
        store.deleteFolder(it.path);
      } else {
        if (it.level === 'root') {
          store.setMeta('roots_initialized', '1');
          touchedRoot = true;
        }
        store.setFolder(it.level as FolderLevel, it.path, it.label ?? null, null);
      }
      updated++;
    }
    if (touchedRoot) syncRoots(store, cfg);
    return { ok: true, updated, marks: store.listFolders(), roots: effectiveRoots(cfg, store) };
  });

  app.delete('/api/fs/tag', async (req) => {
    const q = req.query as { path?: string };
    const b = (req.body || {}) as { path?: string };
    const path = b.path || q.path;
    let touchedRoot = false;
    if (path) {
      const prev = store.listFolders().find((f) => f.path === path);
      if (prev?.level === 'root') touchedRoot = true;
      store.deleteFolder(path);
    }
    if (touchedRoot) syncRoots(store, cfg);
    return { ok: true, marks: store.listFolders(), roots: effectiveRoots(cfg, store) };
  });
}
