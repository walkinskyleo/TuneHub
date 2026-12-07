import { existsSync } from 'node:fs';
import { isWithin, libraryRoots, withinAnyRoot } from '../../platform/paths.js';
import type { FolderLevel } from '../../core/types.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
import { FOLDER_LEVELS, isBoundaryLevel, isMarkableCategory, markOptions } from './folderPolicy.js';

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
      policy: {
        levels: FOLDER_LEVELS,
        markOptions: markOptions(store.listTagCategories()),
      },
    };
  });

  app.get('/api/categories/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'bad id' });
    const summary = store.categorySummary(id);
    if (!summary) return reply.code(404).send({ error: '分类不存在' });
    return summary;
  });

  app.post('/api/fs/tag', async (req, reply) => {
    const body = (req.body || {}) as {
      path?: string;
      level?: string;
      label?: string | null;
      categoryId?: number | null;
      items?: { path: string; level: string; label?: string | null; categoryId?: number | null }[];
    };
    const items =
      body.items ??
      (body.path && body.level
        ? [{ path: body.path, level: body.level, label: body.label ?? null, categoryId: body.categoryId ?? null }]
        : []);

    // 作品和分类都是边界：内部不能再标记别的层级。
    const boundaries = store.listFolders().filter((m) => isBoundaryLevel(m.level));
    for (const it of items) {
      if (!it.path || !FOLDER_LEVELS.includes(it.level as FolderLevel) || it.level === 'unmarked') continue;
      const owner = boundaries.find((s) => isWithin(it.path, s.path) && !isWithin(s.path, it.path));
      if (owner) {
        return reply.code(400).send({
          error: `「${baseName(it.path)}」属于${owner.level === 'category' ? '分类' : '作品'}「${baseName(owner.path)}」的内部，不能再单独标记`,
        });
      }
      // 反向：目录里已经包着作品 / 分类，就不能再把外层标成边界。
      const contained = boundaries.find((s) => isWithin(s.path, it.path) && !isWithin(it.path, s.path));
      if (contained) {
        return reply.code(400).send({
          error: `「${baseName(it.path)}」内部已有${contained.level === 'category' ? '分类' : '作品'}「${baseName(contained.path)}」，不能再标记`,
        });
      }
      if (it.level === 'category') {
        const cid = it.categoryId;
        const category = store.listTagCategories().find((c) => c.id === cid);
        if (!isMarkableCategory(category)) {
          return reply.code(400).send({ error: '标为分类时必须选择一个自定义分类' });
        }
      }
    }

    // 同一批里不能同时标父目录和子目录，否则会直接产生嵌套标记。
    const marking = items.filter(
      (it) => it.path && FOLDER_LEVELS.includes(it.level as FolderLevel) && it.level !== 'unmarked',
    );
    for (const outer of marking) {
      for (const inner of marking) {
        if (outer === inner) continue;
        if (isWithin(inner.path, outer.path) && !isWithin(outer.path, inner.path)) {
          return reply.code(400).send({
            error: `「${baseName(outer.path)}」和「${baseName(inner.path)}」是父子目录，不能同时标记`,
          });
        }
      }
    }

    let updated = 0;
    const workCategoryId = store.listTagCategories().find((c) => c.kind === 'work')?.id ?? null;
    for (const it of items) {
      if (!it.path || !FOLDER_LEVELS.includes(it.level as FolderLevel)) continue;
      if (it.level === 'unmarked') {
        store.deleteFolder(it.path);
      } else {
        const categoryId =
          it.level === 'category' ? (it.categoryId ?? null) : it.level === 'work' ? workCategoryId : null;
        store.setFolder(it.level as FolderLevel, it.path, it.label ?? null, null, categoryId);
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

  /** 忽略/恢复目录：只控制扫描，不是层级标记。 */
  app.post('/api/fs/ignore', async (req, reply) => {
    const body = (req.body || {}) as { path?: string; ignored?: boolean };
    const path = typeof body.path === 'string' ? body.path.trim() : '';
    if (!path) return reply.code(400).send({ error: 'path 必填' });
    const roots = libraryRoots(store);
    if (!withinAnyRoot(path, roots)) return reply.code(400).send({ error: '只能忽略资料库内的目录' });
    const mark = store.listFolders().find((m) => m.path === path);
    if (mark && (mark.level === 'root' || mark.level === 'work' || mark.level === 'category')) {
      return reply.code(400).send({ error: '作品 / 分类 / 资料库目录不能忽略' });
    }
    store.setFolderIgnored(path, body.ignored !== false);
    return { ok: true, marks: store.listFolders() };
  });
}
