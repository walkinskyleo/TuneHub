import type { FastifyInstance } from 'fastify';
import type { Store } from '../core/db.js';
import { isWithin, libraryRoots, withinAnyRoot } from '../core/roots.js';
import type { FolderLevel } from '../core/types.js';

const LEVELS: FolderLevel[] = ['root', 'category', 'song', 'sub', 'asset', 'unmarked'];

/** 目录名去掉前面的排序序号，与扫描时写进作品的分类保持一致 */
function stripOrder(raw: string): string {
  const s = raw.replace(/^\s*\d+\s*[.、_\-]\s*/, '').trim();
  return s || raw.trim();
}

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

    // 每个分类目录下面已经有多少作品（「疑似歌曲」提示随旧内核一起移除）
    const works = store.listWorks({ limit: 2000 });
    const categories = marks
      .filter((m) => m.level === 'category')
      .map((m) => {
        const worksIn = works.filter((w) => w.folder_path && isWithin(w.folder_path, m.path)).length;
        return { path: m.path, name: stripOrder(baseName(m.path)), works: worksIn, songCandidates: 0 };
      });

    return {
      roots: roots.map((path) => ({ path, level: 'root' as FolderLevel })),
      marks,
      suggestions: [] as Suggestion[],
      orphans,
      categories,
    };
  });

  app.post('/api/fs/tag', async (req, reply) => {
    const body = (req.body || {}) as {
      path?: string;
      level?: string;
      label?: string | null;
      items?: { path: string; level: string; label?: string | null }[];
    };
    const items =
      body.items ??
      (body.path && body.level ? [{ path: body.path, level: body.level, label: body.label ?? null }] : []);

    // 作品和资产库都是边界：内部不能再标记别的层级。
    const boundaries = store.listFolders().filter((m) => m.level === 'song' || m.level === 'asset');
    for (const it of items) {
      if (!it.path || !LEVELS.includes(it.level as FolderLevel) || it.level === 'unmarked') continue;
      const owner = boundaries.find((s) => isWithin(it.path, s.path) && !isWithin(s.path, it.path));
      if (owner) {
        return reply.code(400).send({
          error: `「${baseName(it.path)}」属于${owner.level === 'asset' ? '资产库' : '作品'}「${baseName(owner.path)}」的内部，不能再单独标记`,
        });
      }
    }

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
