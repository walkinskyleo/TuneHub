import { watch as fsWatch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { SKIP_DIRS } from './extract.js';
import { stripOrderPrefix } from './normalize.js';
import { isWithin } from './roots.js';
import type { FolderLevel } from './types.js';
import type { IndexScope } from './queue.js';

/**
 * L1 变更监听：只监听「被标记的树」，把磁盘事件翻译成 scope 交给调度器。
 *
 * 不做的事（避免把复杂度长回旧内核）：
 * - 不自己决定「要不要重建」——只产出 scope；
 * - 不做增删改的语义判断——文件变了就交 work scope，目录没了就交 remove/tree；
 * - 不监听未标记目录（严格模式下那里没有作品，监听了也只会产生垃圾事件）。
 */

export interface WatcherOptions {
  roots: string[];
  levels: () => Record<string, FolderLevel>;
  onScope: (scope: IndexScope) => void;
  /** 同一 scope 的合并窗口，默认 300ms。 */
  debounceMs?: number;
  /** 出错回调（权限、句柄耗尽等），默认静默。 */
  onError?: (path: string, message: string) => void;
}

export interface WatcherHandle {
  close(): void;
}

const IGNORED_DIR_PREFIX = '.';

function shouldSkipDir(name: string): boolean {
  return name.startsWith(IGNORED_DIR_PREFIX) || SKIP_DIRS.has(name.toLowerCase());
}

/** 从文件向上找到「最内层」的 song 目录：内层作品拥有自己的文件，外层不包含它。 */
export function innermostSongAncestor(filePath: string, levels: Record<string, FolderLevel>): string | null {
  let p = filePath;
  for (;;) {
    if (levels[p] === 'song') return p;
    const parent = dirname(p);
    if (parent === p) break;
    p = parent;
  }
  return null;
}

function innermostAssetRootAncestor(filePath: string, levels: Record<string, FolderLevel>): string | null {
  let p = filePath;
  for (;;) {
    if (levels[p] === 'asset') return p;
    const parent = dirname(p);
    if (parent === p) break;
    p = parent;
  }
  return null;
}

function statusOfCategory(dir: string): string | null {
  const level = dir.split(sep).pop() ?? '';
  return level ? stripOrderPrefix(level) : null;
}

export function createIndexWatcher(options: WatcherOptions): WatcherHandle {
  const { levels } = options;
  const debounceMs = options.debounceMs ?? 300;
  const watchers = new Map<string, FSWatcher>();
  const pending = new Map<string, IndexScope>();
  let timer: NodeJS.Timeout | null = null;
  let closed = false;

  const scopeKey = (s: IndexScope): string => {
    switch (s.kind) {
      case 'all':
        return 'all';
      case 'roots':
        return `roots:${[...s.roots].sort().join('|')}`;
      case 'tree':
        return `tree:${s.dir}`;
      case 'work':
        return `work:${s.folderPath}`;
      case 'remove-work':
        return `remove:${s.folderPath}`;
      case 'asset-root':
        return `asset:${s.root}`;
      case 'remove-asset-root':
        return `remove-asset:${s.root}`;
    }
  };

  const flush = (): void => {
    timer = null;
    if (closed) return;
    const scopes = [...pending.values()];
    pending.clear();
    for (const s of scopes) options.onScope(s);
  };

  const push = (scope: IndexScope): void => {
    if (closed) return;
    pending.set(scopeKey(scope), scope);
    if (!timer) timer = setTimeout(flush, debounceMs);
  };

  const watchDir = (dir: string): void => {
    if (closed || watchers.has(dir)) return;
    try {
      const watcher = fsWatch(dir, (eventType, filename) => {
        if (!filename) return;
        void handleEvent(join(dir, filename.toString()), eventType).catch((e: unknown) => {
          options.onError?.(dir, e instanceof Error ? e.message : String(e));
        });
      });
      watcher.on('error', (e: Error) => options.onError?.(dir, e.message));
      watchers.set(dir, watcher);
    } catch (e) {
      options.onError?.(dir, e instanceof Error ? e.message : String(e));
    }
  };

  const unwatchUnder = (dir: string): void => {
    for (const [watched, watcher] of watchers) {
      if (watched === dir || isWithin(watched, dir)) {
        try {
          watcher.close();
        } catch {
          /* ignore */
        }
        watchers.delete(watched);
      }
    }
  };

  const watchTree = async (dir: string): Promise<void> => {
    watchDir(dir);
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || shouldSkipDir(e.name)) continue;
      await watchTree(join(dir, e.name));
    }
  };

  const classify = (fullPath: string): void => {
    const lv = levels();
    if (lv[fullPath] === 'asset') {
      push({ kind: 'asset-root', root: fullPath });
      return;
    }
    const assetRoot = innermostAssetRootAncestor(fullPath, lv);
    if (assetRoot) {
      push({ kind: 'asset-root', root: assetRoot });
      return;
    }
    if (lv[fullPath] === 'song') {
      push({ kind: 'work', folderPath: fullPath });
      return;
    }
    const work = innermostSongAncestor(fullPath, lv);
    if (work) {
      push({ kind: 'work', folderPath: work });
      return;
    }
    // 文件直接位于 category/root 下且没有 song/asset 标记：严格模式下不索引，忽略
  };

  const handleEvent = async (fullPath: string, eventType: string): Promise<void> => {
    if (closed) return;
    const lv = levels();
    if (!options.roots.some((r) => isWithin(fullPath, r))) return;
    // 隐藏目录 / 系统目录 / 资料库自身（.data）一律忽略
    if (fullPath.split(sep).some((part) => part && shouldSkipDir(part))) return;

    let st;
    try {
      st = await stat(fullPath);
    } catch {
      // 删除事件：文件或目录已不存在
      if (lv[fullPath] === 'song') {
        push({ kind: 'remove-work', folderPath: fullPath });
        unwatchUnder(fullPath);
        return;
      }
      if (lv[fullPath] === 'asset') {
        push({ kind: 'remove-asset-root', root: fullPath });
        unwatchUnder(fullPath);
        return;
      }
      if (lv[fullPath] === 'category' || lv[fullPath] === 'root') {
        push({ kind: 'tree', dir: fullPath, status: lv[fullPath] === 'category' ? statusOfCategory(fullPath) : null });
        unwatchUnder(fullPath);
        return;
      }
      // 未标记目录消失：没有作品，忽略
      return;
    }

    if (st.isDirectory()) {
      if (eventType === 'rename') {
        // 目录新增：标记过的目录整棵树入队，未标记的不展开
        if (lv[fullPath] === 'song') {
          push({ kind: 'work', folderPath: fullPath });
          await watchTree(fullPath);
        } else if (lv[fullPath] === 'asset') {
          push({ kind: 'asset-root', root: fullPath });
          await watchTree(fullPath);
        } else if (lv[fullPath] === 'category' || lv[fullPath] === 'root') {
          push({ kind: 'tree', dir: fullPath, status: lv[fullPath] === 'category' ? statusOfCategory(fullPath) : null });
          await watchTree(fullPath);
        }
      }
      return;
    }

    classify(fullPath);
  };

  void (async () => {
    for (const root of options.roots) await watchTree(root);
  })().catch((e: unknown) => options.onError?.(options.roots[0] ?? '', e instanceof Error ? e.message : String(e)));

  return {
    close(): void {
      closed = true;
      if (timer) clearTimeout(timer);
      timer = null;
      for (const w of watchers.values()) {
        try {
          w.close();
        } catch {
          /* ignore */
        }
      }
      watchers.clear();
    },
  };
}
