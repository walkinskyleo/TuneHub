import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

/**
 * 缩略图磁盘缓存。
 *
 * 为什么要它：资料库里的封面原图动辄 3000px / 4~7MB（一次滚动能拉几百 MB），
 * 让浏览器把原图解到 190px 的格子里是首页卡顿的唯一来源。这里按固定档位
 * 生成正方形 JPEG，只解码一次、落盘复用。
 *
 * 缓存文件名带源文件 mtime：换掉封面图（同一 asset id、内容是新的）会自动换名，
 * 不需要手动清缓存，也不会把旧图端出去。
 */

/**
 * 只认这几档宽度：既覆盖 44/50/172/190/384 这些小图，也给「详情页看大图」
 * 留一档 1280（原图常常 3000px、几 MB，只是为了在窗口里看一眼，没必要拉原图）。
 * 档位固定，?w= 就撑不爆缓存。
 */
const SIZES = [128, 384, 768, 1280] as const;

/**
 * sharp 能解码、值得压成缩略图的扩展名（含点、小写）。
 * 单一真相源：media.ts 的 /thumb 与 prewarm 的筛选都从这里取，避免两处各写一份后慢慢走偏。
 */
export const IMAGE_EXTS: ReadonlySet<string> = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);

/** 同时最多几个 sharp 任务：一次滚动会瞬间涌进二三十个新封面，全放进去会 CPU 打满 */
const MAX_CONCURRENCY = 4;

let running = 0;
const queue: (() => void)[] = [];

function takeSlot(): Promise<void> {
  if (running < MAX_CONCURRENCY) {
    running++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => queue.push(resolve));
}

function releaseSlot(): void {
  const next = queue.shift();
  if (next) next();
  else running--;
}

/** 把任意请求宽度收拢到最近的档位（向下取，别放大浪费） */
export function thumbSizeFor(width: number | undefined): number {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return SIZES[1];
  return SIZES.find((s) => s >= w) ?? SIZES[SIZES.length - 1];
}

export function isThumbSize(size: number): boolean {
  return (SIZES as readonly number[]).includes(size);
}

/** 缓存总预算：超过就按「最久没被写过」删，回到目标以下 */
const BUDGET_BYTES = 512 * 1024 * 1024;
/** 多久没被重新生成的缩略图算过期（源文件改名/删掉后留在这里的孤儿） */
const MAX_AGE_MS = 120 * 24 * 60 * 60 * 1000;

export class ThumbCache {
  private readonly dir: string;
  private readonly inFlight = new Map<string, Promise<string>>();

  constructor(dir: string) {
    this.dir = dir;
  }

  private pathFor(assetId: number, size: number, mtimeMs: number): string {
    return join(this.dir, `${assetId}-${size}-${Math.round(mtimeMs)}.jpg`);
  }

  /** 这一档是不是已经在盘上了（预热用它统计「已存在」，不必发起生成） */
  has(assetId: number, size: number, mtimeMs: number): boolean {
    return existsSync(this.pathFor(assetId, size, mtimeMs));
  }

  /**
   * 清缓存：只做「删」，不参与请求路径。启动时跑一次即可 ——
   * 文件名带源 mtime，源图一换就是新名字，旧图只能靠这里回收。
   * 半截的 .tmp（上次进程被杀）和超过 MAX_AGE_MS 的老图先删，再按预算删最旧的。
   */
  sweep(): { removed: number; kept: number; bytes: number } {
    if (!existsSync(this.dir)) return { removed: 0, kept: 0, bytes: 0 };
    const now = Date.now();
    const files: { path: string; size: number; mtime: number }[] = [];
    let removed = 0;
    for (const name of readdirSync(this.dir)) {
      const path = join(this.dir, name);
      let st;
      try {
        st = statSync(path);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      if (name.endsWith('.tmp') || now - st.mtimeMs > MAX_AGE_MS) {
        try {
          rmSync(path, { force: true });
          removed++;
        } catch {
          /* 另一个进程正在用就当没看见 */
        }
        continue;
      }
      files.push({ path, size: st.size, mtime: st.mtimeMs });
    }

    let bytes = files.reduce((n, f) => n + f.size, 0);
    if (bytes > BUDGET_BYTES) {
      // 最旧的先删（mtime 是「上次生成时间」，等价于 LRU 的访问时间）
      files.sort((a, b) => a.mtime - b.mtime);
      for (const f of files) {
        if (bytes <= BUDGET_BYTES) break;
        try {
          rmSync(f.path, { force: true });
          bytes -= f.size;
          removed++;
        } catch {
          /* ignore */
        }
      }
    }
    return { removed, kept: files.length, bytes };
  }

  /** 返回可直接 sendFile 的缩略图绝对路径；同一个 (id,size,mtime) 并发只做一次 */
  async ensure(assetId: number, srcPath: string, size: number, mtimeMs: number): Promise<string> {
    const out = this.pathFor(assetId, size, mtimeMs);
    if (existsSync(out)) return out;

    const pending = this.inFlight.get(out);
    if (pending) return pending;

    const job = (async () => {
      await takeSlot();
      try {
        mkdirSync(this.dir, { recursive: true });
        const tmp = `${out}.${process.pid}.tmp`;
        await sharp(srcPath)
          .rotate() // 按 EXIF 摆正，否则手机拍的封面会躺着
          .resize({ width: size, height: size, fit: 'cover', position: 'centre', withoutEnlargement: true })
          .jpeg({ quality: 82, chromaSubsampling: '4:2:0' })
          .toFile(tmp);
        renameSync(tmp, out); // 原子替换：别让半个文件被读到
        return out;
      } finally {
        releaseSlot();
      }
    })().finally(() => this.inFlight.delete(out));

    this.inFlight.set(out, job);
    return job;
  }
}
