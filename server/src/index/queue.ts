import { dirname } from 'node:path';
import { isWithin } from '../platform/paths.js';
import { extractWork } from './extract.js';
import { cleanupOrphanTagRefs, filterFilesByRules, indexWorkCount, pathIgnored, metaCacheFromIndex, reconcileAll, reconcileAssetRoots, reconcileTree, reconcileWork, removeAssetRoot, removeIndexWork } from './reconcile.js';
import { ensureSchema, EXTRACTOR_VERSION, INDEX_LAST_RECONCILE_KEY } from '../db/schema.js';
import type { FolderLevel } from '../core/types.js';
import type { ScanRuleSet } from '../db/types.js';
import type { ExtType } from '../core/filetypes.js';
import type { MetaCache } from './extract.js';
import { Store } from '../db/index.js';
/**
 * 调度器：**唯一**决定「何时 reconcile 哪些 scope」的地方。
 *
 * 设计要点：
 * - 单飞：任意时刻只有一个批次在跑，批次之间不并发；
 * - 合并：同一批里较宽的 scope 吞掉较窄的 scope（all > roots > tree > work > remove-work），
 *   避免「先整库扫一遍，再对同一批作品逐个扫一遍」；
 * - 不丢事件：批次运行期间新来的事件留在 pending，当前批次结束后立即接上；
 * - 失败不中断：单作品失败只记录错误，其余作品继续；批次结束统一汇总。
 */

export type IndexScope =
  | { kind: 'all' }
  | { kind: 'roots'; roots: string[] }
  | { kind: 'tree'; dir: string }
  | { kind: 'work'; folderPath: string }
  | { kind: 'remove-work'; folderPath: string }
  | { kind: 'asset-root'; root: string }
  | { kind: 'remove-asset-root'; root: string };

export interface IndexProgress {
  phase: 'reconcile' | 'done';
  done: number;
  total: number;
  current?: string;
}

export interface IndexQueueOptions {
  roots: () => string[];
  levels: () => Record<string, FolderLevel>;
  ignored?: () => Set<string>;
  rules?: () => ScanRuleSet;
  /** 扩展名字典；不传则按旧硬编码规则分类。 */
  types?: Map<string, ExtType>;
  /** 复用库内元数据；不传则每个批次从 index_assets 现读。 */
  cache?: MetaCache | (() => MetaCache);
  extractorVersion?: number;
  onProgress?: (p: IndexProgress) => void;
  onError?: (path: string, message: string) => void;
  /** 每个批次结束后回调（投影到旧表、打影子对账日志等）。 */
  onBatchDone?: () => void;
}

export type QueueStatus = {
  running: boolean;
  pending: number;
  pendingScopes: IndexScope[];
  lastErrors: { path: string; message: string }[];
};
export type IndexQueueStatus = QueueStatus;

export class IndexQueue {
  private pending: IndexScope[] = [];
  private running = false;
  private stopped = false;
  private pumpTimer: NodeJS.Timeout | null = null;
  private waiters: Array<() => void> = [];
  private lastErrors: { path: string; message: string }[] = [];

  constructor(
    private readonly store: Store,
    private readonly options: IndexQueueOptions,
  ) {}

  get isRunning(): boolean {
    return this.running;
  }

  enqueue(scope: IndexScope): void {
    if (this.stopped) return;
    this.pending = mergeScopes(this.pending, scope);
    this.schedulePump();
  }

  status(): QueueStatus {
    return {
      running: this.running,
      pending: this.pending.length,
      pendingScopes: [...this.pending],
      lastErrors: [...this.lastErrors],
    };
  }

  /** 等待队列彻底空下来（测试、启动自检、退出前 flush 用）。 */
  async drain(): Promise<void> {
    if (!this.running && this.pending.length === 0) return;
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  stop(): void {
    this.stopped = true;
    if (this.pumpTimer) clearTimeout(this.pumpTimer);
    this.pumpTimer = null;
    this.notifyIdle();
  }

  /**
   * 同一个事件循环里连续到达的 scope 先攒着，等 tick 结束再起批次：
   * 这样「标记一个作品 + 标记它的分类」这类连发只会产生一个批次。
   */
  private schedulePump(): void {
    if (this.running || this.stopped || this.pumpTimer) return;
    this.pumpTimer = setTimeout(() => {
      this.pumpTimer = null;
      this.pump();
    }, 0);
  }

  private pump(): void {
    if (this.running || this.stopped) return;
    if (this.pending.length === 0) {
      this.notifyIdle();
      return;
    }
    this.running = true;
    void this.runBatch()
      .catch((e: unknown) => {
        this.recordError('<queue>', e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        this.running = false;
        if (!this.stopped && this.pending.length > 0) this.pump();
        else this.notifyIdle();
      });
  }

  private notifyIdle(): void {
    if (this.running || this.pending.length > 0) return;
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }

  private recordError(path: string, message: string): void {
    this.lastErrors.push({ path, message });
    this.options.onError?.(path, message);
  }

  private async runBatch(): Promise<void> {
    const batch = this.pending;
    this.pending = [];
    this.lastErrors = [];

    const store = this.store;
    const { roots, levels } = this.options;
    const types = this.options.types ?? new Map<string, ExtType>();
    const extractorVersion = this.options.extractorVersion ?? EXTRACTOR_VERSION;
    ensureSchema(store.db);

    const scopes = sortScopes(batch);
    const cacheOption = this.options.cache;
    const cache = typeof cacheOption === 'function' ? cacheOption() : cacheOption ?? metaCacheFromIndex(store);
    const ignored = this.options.ignored?.() ?? new Set<string>();
    const rules = this.options.rules?.();

    let done = 0;
    const fullKinds = new Set<IndexScope['kind']>(['all', 'roots']);
    let total = 0;
    for (const scope of scopes) {
      if (fullKinds.has(scope.kind) || scope.kind === 'tree' || scope.kind.startsWith('remove-')) {
        total += indexWorkCount(store);
      } else {
        total += 1;
      }
    }

    const report = (current?: string): void => {
      done = total > 0 ? Math.min(done + 1, total) : done + 1;
      this.options.onProgress?.({ phase: 'reconcile', done, total, current });
    };

    try {
      let fullDone = false;
      for (const scope of scopes) {
        if (this.stopped) break;
        // all/roots 才整库；tree/remove-* 只重建对应子树。
        if (fullKinds.has(scope.kind)) {
          if (fullDone) continue;
          fullDone = true;
          await reconcileAll(store, {
            roots: roots(),
            levels: levels(),
            types,
            cache,
            ignored,
            rules,
            extractorVersion,
            onWork: (snapshot) => report(snapshot.folderPath),
          });
          continue;
        }
        switch (scope.kind) {
          case 'tree': {
            await reconcileTree(store, {
              dir: scope.dir,
              levels: levels(),
              types,
              cache,
              ignored,
              rules,
              extractorVersion,
              onWork: (snapshot) => report(snapshot.folderPath),
            });
            break;
          }
          case 'work': {
            await this.reconcileOne(scope.folderPath, levels(), types, ignored, rules, extractorVersion);
            report(scope.folderPath);
            break;
          }
          case 'asset-root': {
            await reconcileAssetRoots(store, {
              roots: [scope.root],
              levels: levels(),
              types,
              cache,
              ignored,
              rules,
              scopeDir: scope.root,
            });
            report(scope.root);
            break;
          }
          case 'remove-work': {
            removeIndexWork(store, scope.folderPath);
            await reconcileTree(store, {
              dir: dirname(scope.folderPath),
              levels: levels(),
              types,
              cache,
              ignored,
              rules,
              extractorVersion,
              onWork: (snapshot) => report(snapshot.folderPath),
            });
            break;
          }
          case 'remove-asset-root': {
            removeAssetRoot(store, scope.root);
            await reconcileTree(store, {
              dir: dirname(scope.root),
              levels: levels(),
              types,
              cache,
              ignored,
              rules,
              extractorVersion,
              onWork: (snapshot) => report(snapshot.folderPath),
            });
            break;
          }
          default:
            break;
        }
      }

      cleanupOrphanTagRefs(store);
      const stamp = new Date().toISOString();
      store.setMeta(INDEX_LAST_RECONCILE_KEY, stamp);
      store.setMeta('last_scan', stamp);
    } finally {
      this.options.onProgress?.({ phase: 'done', done, total: Math.max(total, done) });
      try {
        this.options.onBatchDone?.();
      } catch (e) {
        this.recordError('<batch>', e instanceof Error ? e.message : String(e));
      }
    }
  }

  private async reconcileOne(
    folderPath: string,
    levels: Record<string, FolderLevel>,
    types: Map<string, ExtType>,
    ignored: Set<string>,
    rules: ScanRuleSet | undefined,
    extractorVersion: number,
  ): Promise<void> {
    if (ignored.has(folderPath) || pathIgnored(folderPath, rules?.ignoreGlobs)) {
      removeIndexWork(this.store, folderPath);
      return;
    }
    try {
      const raw = await extractWork(folderPath, types, levels, ignored);
      const snapshot = { ...raw, files: filterFilesByRules(raw.files, rules) };
      reconcileWork(this.store, snapshot, { extractorVersion });
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === 'ENOENT') {
        removeIndexWork(this.store, folderPath);
        return;
      }
      this.recordError(folderPath, err.message);
    }
  }
}

/* ------------------------------------------------------------------ *
 * scope 合并与排序（纯函数，便于单测）
 * ------------------------------------------------------------------ */

export function mergeScopes(list: readonly IndexScope[], next: IndexScope): IndexScope[] {
  if (list.some((s) => s.kind === 'all') || next.kind === 'all') return [{ kind: 'all' }];
  // 已有更宽的 scope 覆盖了 next：什么都不用做
  if (list.some((s) => covers(s, next))) return [...list];

  let kept = list.filter((s) => !covers(next, s));

  if (next.kind === 'roots') {
    const union: string[] = [];
    const rest: IndexScope[] = [];
    for (const s of kept) {
      if (s.kind === 'roots') {
        for (const r of s.roots) if (!union.includes(r)) union.push(r);
      } else rest.push(s);
    }
    for (const r of next.roots) if (!union.includes(r)) union.push(r);
    const merged: IndexScope = { kind: 'roots', roots: union };
    return [merged, ...rest.filter((s) => !covers(merged, s))];
  }

  if (!kept.some((s) => sameScope(s, next))) kept = [...kept, next];
  return kept;
}

function pathOf(scope: IndexScope): string {
  switch (scope.kind) {
    case 'tree':
      return scope.dir;
    case 'work':
    case 'remove-work':
      return scope.folderPath;
    case 'asset-root':
    case 'remove-asset-root':
      return scope.root;
    case 'roots':
      return scope.roots[0] ?? '';
    default:
      return '';
  }
}

function sameScope(a: IndexScope, b: IndexScope): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'all') return true;
  if (a.kind === 'roots' && b.kind === 'roots') {
    return a.roots.length === b.roots.length && a.roots.every((r) => b.roots.includes(r));
  }
  return pathOf(a) === pathOf(b);
}

/** broader 是否完全覆盖 narrow（同一目录也算覆盖）。 */
export function covers(broader: IndexScope, narrow: IndexScope): boolean {
  if (broader.kind === 'all') return true;
  if (narrow.kind === 'all') return false;

  if (broader.kind === 'roots') {
    if (narrow.kind === 'roots') return narrow.roots.every((r) => broader.roots.some((x) => isWithin(r, x)));
    return broader.roots.some((r) => isWithin(pathOf(narrow), r));
  }
  if (broader.kind === 'tree') {
    return narrow.kind !== 'roots' && isWithin(pathOf(narrow), broader.dir);
  }
  if (broader.kind === 'work') {
    return (narrow.kind === 'work' || narrow.kind === 'remove-work') && narrow.folderPath === broader.folderPath;
  }
  if (broader.kind === 'asset-root') {
    return (
      (narrow.kind === 'asset-root' || narrow.kind === 'remove-asset-root') && narrow.root === broader.root
    );
  }
  return false;
}

/** 宽 scope 先执行，窄 scope 后执行；同宽按路径排序，保证批次内顺序稳定。 */
export function sortScopes(scopes: readonly IndexScope[]): IndexScope[] {
  const rank = { all: 0, roots: 1, tree: 2, work: 3, 'asset-root': 3, 'remove-work': 4, 'remove-asset-root': 4 } as const;
  return [...scopes].sort((a, b) => {
    if (rank[a.kind] !== rank[b.kind]) return rank[a.kind] - rank[b.kind];
    return pathOf(a).localeCompare(pathOf(b));
  });
}
