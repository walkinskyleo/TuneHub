import { cp, lstat, mkdir, readdir, rename, rm, rmdir, stat, utimes } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { conflict } from './errors.js';

/**
 * 文件操作的唯一出口。业务代码不要直接调 fs.rename / fs.rm。
 *
 * 这里统一处理四件容易出错的事：
 * - 同名绝不覆盖（先 lstat 目标）；
 * - 同盘用 rename（原子），跨盘退回复制 + 保留时间 + 删源；
 * - Windows 上杀毒/索引器短暂占用（EPERM/EBUSY）重试三次；
 * - 删目录/文件一律用 rm 显式带 recursive，不做「顺手清空」。
 */

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
/** 退出码类错误重试 3 次，间隔 60/120ms */
const RETRY_TIMES = 3;

function codeOf(e: unknown): string {
  return (e as NodeJS.ErrnoException)?.code ?? '';
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < RETRY_TIMES; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (!RETRY_CODES.has(codeOf(e)) || i === RETRY_TIMES - 1) break;
      await new Promise((r) => setTimeout(r, 60 * (i + 1)));
    }
  }
  throw last;
}

export async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

/**
 * 移动文件或目录。同盘 rename，跨盘复制后删源。
 * 目标已存在时直接报冲突，绝不覆盖。
 */
export async function movePath(from: string, to: string): Promise<'renamed' | 'copied'> {
  if (from === to) return 'renamed';
  await ensureDir(dirname(to));
  if (await exists(to)) throw conflict(`目标已存在：${to}`);

  try {
    await withRetry(() => rename(from, to));
    return 'renamed';
  } catch (e) {
    if (codeOf(e) !== 'EXDEV') throw e;
  }

  // 跨盘：复制 → 保留修改时间（索引按 path+size+mtime 判变化）→ 删源
  const st = await stat(from);
  await withRetry(() =>
    cp(from, to, { recursive: true, force: false, errorOnExist: true, preserveTimestamps: true }),
  );
  if (st.isFile()) await utimes(to, st.atime, st.mtime).catch(() => {});
  await rm(from, { recursive: true, force: false });
  return 'copied';
}

export async function removePath(path: string): Promise<void> {
  await withRetry(() => rm(path, { recursive: true, force: false }));
}

/**
 * 自下而上删掉空目录（含自身）。非空 / 不存在都直接停手，返回删掉的目录数。
 * `keep` 里的路径（小写）连同整棵子树都不动——回收站里被删的条目本身就是空目录，
 * 不排除掉就会被当成「空壳」删没。
 */
export async function pruneEmptyDirs(dir: string, keep?: Set<string>): Promise<number> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }

  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = join(dir, entry.name);
    if (keep?.has(full.toLowerCase())) continue;
    removed += await pruneEmptyDirs(full, keep);
  }

  try {
    await rmdir(dir);
    return removed + 1;
  } catch {
    // ENOTEMPTY：里面还有文件（或被 keep 保住的条目），保留
    return removed;
  }
}
