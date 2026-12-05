import { ensureSchema, EXTRACTOR_VERSION, INDEX_EXTRACTOR_VERSION_KEY } from '../db/schema.js';
import { metaCacheFromIndex, reconcileAll } from './reconcile.js';
import { IndexQueue, type IndexProgress, type IndexQueueStatus, type IndexScope } from './queue.js';
import { createIndexWatcher, type WatcherHandle } from './watcher.js';
import { findNestedConflicts } from './extract.js';
import { Store } from '../db/index.js';
export interface EngineStatus {
  mode: 'new';
  started: boolean;
  queue: IndexQueueStatus | null;
  progress: IndexProgress | null;
  conflicts: number;
  error: string | null;
  startedAt: string | null;
}

/**
 * 索引引擎：唯一的启动/调度入口。
 *
 * - 启动时对账全部被标记树（复用库里的音频元数据缓存，不重读文件头）；
 * - 之后文件变化由 watcher 产生 scope，标记动作由路由 enqueue；
 * - 所有写入都走 reconcile（queue 内），引擎自己不直接写表。
 */
class IndexEngine {
  private queue: IndexQueue;
  private watcher: WatcherHandle | null = null;
  private started = false;
  private startPromise: Promise<void> | null = null;
  private conflicts = 0;
  private error: string | null = null;
  private startedAt: string | null = null;
  private progress: IndexProgress | null = null;

  constructor(private readonly store: Store) {
    this.queue = new IndexQueue(store, {
      roots: () => store.rootsFromFolders(),
      levels: () => store.folderMap(),
      ignored: () => store.ignoredFolders(),
      rules: () => store.scanRuleSet(),
      types: store.extTypeMap(),
      cache: () => metaCacheFromIndex(store),
      extractorVersion: EXTRACTOR_VERSION,
      onProgress: (p) => {
        this.progress = p;
      },
      onBatchDone: () => {
        try {
          this.conflicts = findNestedConflicts(this.store.folderMap()).length;
        } catch (e) {
          this.error = e instanceof Error ? e.message : String(e);
        }
      },
    });
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.startedAt = new Date().toISOString();
    this.startPromise = this.doStart();
    await this.startPromise;
  }

  /** 等首次对账完成（启动检测在它之后跑，避免把「还没写完」误报成新增/消失）。 */
  async ready(): Promise<void> {
    if (this.startPromise) await this.startPromise;
  }

  private async doStart(): Promise<void> {
    ensureSchema(this.store.db);
    try {
      await this.initialReconcile();
      this.conflicts = findNestedConflicts(this.store.folderMap()).length;
      this.watcher = createIndexWatcher({
        roots: this.store.rootsFromFolders(),
        levels: () => this.store.folderMap(),
        onScope: (scope) => this.queue.enqueue(scope),
        debounceMs: 300,
        onError: (path, message) => console.error(`[index][watch] ${path}: ${message}`),
      });
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      console.error('[index] 启动失败：', this.error);
    }
  }

  private async initialReconcile(): Promise<void> {
    const roots = this.store.rootsFromFolders();
    const levels = this.store.folderMap();
    await reconcileAll(this.store, {
      roots,
      levels,
      ignored: this.store.ignoredFolders(),
      rules: this.store.scanRuleSet(),
      cache: metaCacheFromIndex(this.store),
      extractorVersion: EXTRACTOR_VERSION,
    });
    this.store.setMeta(INDEX_EXTRACTOR_VERSION_KEY, String(EXTRACTOR_VERSION));
  }

  status(): EngineStatus {
    return {
      mode: 'new',
      started: this.started,
      queue: this.queue.status(),
      progress: this.progress,
      conflicts: this.conflicts,
      error: this.error,
      startedAt: this.startedAt,
    };
  }

  /** 全量重建。`reparseAudio` 时清空资产表，让重建过程重新读文件头与正文。 */
  rebuild(opts: { reparseAudio?: boolean } = {}): void {
    if (opts.reparseAudio) this.store.db.exec('DELETE FROM assets');
    this.queue.enqueue({ kind: 'all' });
  }

  /** 重算被标记目录（标记/取消标记后调用；文件变化由 watcher 处理，不需要它）。 */
  syncRoots(): void {
    this.queue.enqueue({ kind: 'roots', roots: this.store.rootsFromFolders() });
  }

  enqueue(scopes: IndexScope[]): void {
    for (const scope of scopes) this.queue.enqueue(scope);
  }

  async drain(): Promise<void> {
    await this.queue.drain();
  }

  async stop(): Promise<void> {
    this.watcher?.close();
    this.queue.stop();
  }
}

let engine: IndexEngine | null = null;

export function startIndexEngine(store: Store): IndexEngine {
  if (!engine) engine = new IndexEngine(store);
  void engine.start();
  return engine;
}

export function getIndexEngine(): IndexEngine | null {
  return engine;
}

export function getEngineStatus(): EngineStatus | null {
  return engine ? engine.status() : null;
}

/** 供任务/预热判断「索引是否正在写库」。 */
export function isIndexing(): boolean {
  return !!engine?.status().queue?.running;
}
