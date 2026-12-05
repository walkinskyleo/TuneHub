import { isIndexing } from '../index/index.js';
import { IMAGE_EXTS, type ThumbCache } from '../platform/thumbs.js';
import { Store } from '../db/index.js';
/**
 * 缩略图预热（后台任务，低干扰）。
 *
 * 为什么需要：首页首屏滚到哪张封面就要现场解码哪张，单张原图 4~7MB，
 * 首次滚动必然是「一边压一边等」。这里在没人看图的时候把常用两档先压好。
 *
 * 为什么不用 worker_threads：sharp 的解码/压缩跑在 libvips 的原生线程池里，
 * JS 主线程只做「取一行 + 判断文件在不在」。真正的冲突是 CPU 和磁盘被吃满，
 * 换线程解决不了（同一个 CPU、同一块盘），反而要复制 DB 连接、搬路径、
 * 两个进程争同一个缓存目录。所以做法是「调度让步」，不是「换线程」。
 *
 * 四道闸：
 *   1. 串行调用 ensure()，最多占共享闸门（thumbs.ts 的 4 个槽）里的 1 个；
 *   2. 最近 IDLE_NEED_MS 内有任何图片请求就停下等着（noteImageRequest 打点）；
 *   3. 每批之间让出 PACING_MS，给事件循环和线程池喘口气；
 *   4. 扫描在跑时整段等待，不和写库抢。
 */

/** 预热这两档：128 给播放条，384 给网格/列表/详情相册；768/1280 仍按需生成 */
const PREWARM_SIZES = [128, 384] as const;

/** 一批多少张。批内串行生成，批间让步。 */
const BATCH = 20;
/** 批与批之间的让路时间 */
const PACING_MS = 120;
/** 最近多久没有任何图片请求，才算「用户没在看图」 */
const IDLE_NEED_MS = 600;
/** 等空闲时的轮询间隔 */
const IDLE_POLL_MS = 200;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 最近一次「有人在要图」的时间戳；由 media 模块在 /thumb、/media 里打点 */
let lastImageRequest = 0;

export function noteImageRequest(): void {
  lastImageRequest = Date.now();
}

export type PrewarmState = 'idle' | 'running' | 'done' | 'stopped';

export interface PrewarmStatus {
  state: PrewarmState;
  running: boolean;
  /** 正在等用户空闲（界面上可以显示「等待空闲」而不是「运行中」） */
  waiting: boolean;
  total: number;
  done: number;
  /** 本次新压出来的档位张数 */
  generated: number;
  /** 本次发现已经存在、直接跳过的档位张数 */
  existed: number;
  failed: number;
  elapsedMs: number;
}

export class Prewarmer {
  private state: PrewarmState = 'idle';
  private waiting = false;
  private total = 0;
  private done = 0;
  private generated = 0;
  private existed = 0;
  private failed = 0;
  private startedAt = 0;
  private endedAt = 0;
  private stopFlag = false;
  /** 当前这轮循环的 Promise，stop() 靠它等到真正退出 */
  private runPromise: Promise<void> | null = null;

  constructor(
    private readonly store: Store,
    private readonly cache: ThumbCache,
  ) {}

  /** 幂等：已经在跑就把当前状态原样返回，不会跑出第二条循环 */
  start(): PrewarmStatus {
    if (this.state === 'running') return this.status();
    this.stopFlag = false;
    this.state = 'running';
    this.waiting = false;
    this.total = this.store.countImageAssets();
    this.done = 0;
    this.generated = 0;
    this.existed = 0;
    this.failed = 0;
    this.startedAt = Date.now();
    this.endedAt = 0;
    this.runPromise = this.run().catch((e: unknown) => {
      console.warn('[prewarm] 预热异常终止:', (e as Error).message);
      this.state = 'stopped';
      this.endedAt = Date.now();
    });
    void this.runPromise;
    return this.status();
  }

  /**
   * 停止：落一个停止标记，然后等循环把当前那张做完退出（最多几百毫秒）。
   * 等它真的退出再返回，界面上按「已停止」渲染，不会出现点了停止还在跑的假象。
   * 已生成的缩略图全部保留。
   */
  async stop(): Promise<PrewarmStatus> {
    if (this.state !== 'running') return this.status();
    this.stopFlag = true;
    await this.runPromise;
    this.runPromise = null;
    return this.status();
  }

  status(): PrewarmStatus {
    const end = this.endedAt || (this.state === 'running' ? Date.now() : 0);
    return {
      state: this.state,
      running: this.state === 'running',
      waiting: this.waiting,
      total: this.total,
      done: this.done,
      generated: this.generated,
      existed: this.existed,
      failed: this.failed,
      elapsedMs: this.startedAt ? Math.max(0, end - this.startedAt) : 0,
    };
  }

  private async run(): Promise<void> {
    let afterId = 0;
    for (;;) {
      if (this.stopFlag) break;
      // 扫描写库时整个进程都很忙，等它结束再继续
      if (isIndexing()) {
        await sleep(IDLE_POLL_MS * 2);
        continue;
      }
      const batch = this.store.listImageAssets(afterId, BATCH);
      if (!batch.length) break;
      for (const a of batch) {
        if (this.stopFlag) break;
        await this.waitIdle();
        if (this.stopFlag) break;
        afterId = a.id;
        this.done++;
        // role='image' 已经由 SQL 保证，这里只是再挡一次 sharp 不认识的扩展名
        if (!IMAGE_EXTS.has(a.ext.toLowerCase())) continue;
        for (const size of PREWARM_SIZES) {
          if (this.cache.has(a.id, size, a.mtime)) {
            this.existed++;
            continue;
          }
          try {
            await this.cache.ensure(a.id, a.path, size, a.mtime);
            this.generated++;
          } catch {
            // 源文件被删 / 图片损坏：记一笔继续，不中断整轮
            this.failed++;
          }
        }
      }
      await sleep(PACING_MS);
    }
    this.endedAt = Date.now();
    this.waiting = false;
    this.state = this.stopFlag ? 'stopped' : 'done';
    console.log(
      `[prewarm] ${this.state === 'done' ? '预热完成' : '预热已停止'}：${this.done}/${this.total} 张 · 新生成 ${this.generated} · 已存在 ${this.existed} · 失败 ${this.failed}`,
    );
  }

  /** 有人在要图就让路：最近 IDLE_NEED_MS 内没有任何图片请求才继续 */
  private async waitIdle(): Promise<void> {
    const idleFor = () => Date.now() - lastImageRequest;
    if (idleFor() >= IDLE_NEED_MS) return;
    this.waiting = true;
    try {
      while (!this.stopFlag && idleFor() < IDLE_NEED_MS) await sleep(IDLE_POLL_MS);
    } finally {
      this.waiting = false;
    }
  }
}
