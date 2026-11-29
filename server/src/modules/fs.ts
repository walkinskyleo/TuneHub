import { readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { getExt } from '../core/classify.js';
import type { Store } from '../core/db.js';
import { libraryRoots, withinAnyRoot } from '../core/roots.js';

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.data',
  '.acl-out',
  '$recycle.bin',
  'system volume information',
  '.mm-trash',
]);
const SKIP_FILES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);

/** 只读目录浏览（P0）。写操作在 P1。 */
export function registerFs(app: FastifyInstance, store: Store) {
  app.get('/api/fs/list', async (req, reply) => {
    const q = req.query as { path?: string };
    const target = q.path ? resolve(q.path) : '';
    if (!target) return reply.code(400).send({ error: 'path 必填' });

    const roots = libraryRoots(store);
    // 一个资料库都没有时放开浏览：否则用户永远走不到「标记根目录」那一步。
    const bootstrap = roots.length === 0;
    if (!bootstrap && !withinAnyRoot(target, roots)) {
      return reply.code(400).send({ error: '路径不在已配置的资料库内' });
    }

    const levels = store.folderMap();
    let entries;
    try {
      entries = await readdir(target, { withFileTypes: true });
    } catch {
      return reply.code(404).send({ error: '无法读取目录' });
    }

    const items = [];
    for (const e of entries) {
      if (e.isDirectory() && SKIP_DIRS.has(e.name.toLowerCase())) continue;
      if (e.isFile() && SKIP_FILES.has(e.name.toLowerCase())) continue;
      const full = join(target, e.name);
      let st;
      try {
        st = await stat(full);
      } catch {
        continue;
      }
      const isDir = e.isDirectory();
      items.push({
        name: e.name,
        path: full,
        isDir,
        size: st.size,
        mtime: st.mtimeMs,
        ext: isDir ? '' : getExt(e.name),
        level: isDir ? (levels[full] ?? 'unmarked') : null,
        workId: isDir ? store.workIdByFolder(full) : null,
      });
    }
    items.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name, 'zh') : a.isDir ? -1 : 1));

    const parent = dirname(target);
    const parentAllowed = parent !== target && (bootstrap || withinAnyRoot(parent, roots));
    return { path: target, parent: parentAllowed ? parent : null, roots, bootstrap, entries: items };
  });
}
