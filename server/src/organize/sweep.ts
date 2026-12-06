import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { SKIP_DIRS, SKIP_FILES } from '../index/extract.js';
import { concurrencyFromEnv, mapLimit } from '../platform/pool.js';
import type { Sweep, SweepDir, SweepFile } from './types.js';

/**
 * 一次遍历，把所有检测器要的磁盘事实一次拿全：
 * 目录（层级 + 有效子项数）、文件（大小 + 时间）、读取错误。
 * 检测器只消费结果，不自己再扫盘。
 */
const DIR_CONCURRENCY = concurrencyFromEnv('TH_DIR_CONCURRENCY', 4, 'MM_DIR_CONCURRENCY');
const STAT_CONCURRENCY = concurrencyFromEnv('TH_STAT_CONCURRENCY', 16, 'MM_STAT_CONCURRENCY');
/** 一次体检最多看这么多条目，防止误选整块硬盘时卡死 */
const MAX_ENTRIES = 100_000;
/** 回收站目录不进体检（S2 建立后也在这里排除） */
const SKIP_EXTRA_DIRS = new Set(['.tunethub-trash']);

interface LevelDir {
  path: string;
  depth: number;
}

export async function buildSweep(roots: string[], ignore: Set<string>): Promise<Sweep> {
  const dirs: SweepDir[] = [];
  const files: SweepFile[] = [];
  const errors: Sweep['errors'] = [];
  let truncated = false;

  let level: LevelDir[] = roots.map((path) => ({ path, depth: 0 }));

  while (level.length > 0) {
    if (dirs.length + files.length >= MAX_ENTRIES) {
      truncated = true;
      break;
    }

    const read = await mapLimit(level, DIR_CONCURRENCY, async (d) => {
      try {
        return { d, entries: await readdir(d.path, { withFileTypes: true }) };
      } catch (e) {
        errors.push({ path: d.path, message: e instanceof Error ? e.message : String(e) });
        return { d, entries: null };
      }
    });

    const next: LevelDir[] = [];
    const pending: string[] = [];

    for (const { d, entries } of read) {
      if (!entries) continue;
      let childCount = 0;
      for (const e of entries) {
        const full = join(d.path, e.name);
        const lower = e.name.toLowerCase();
        if (e.isDirectory()) {
          // 系统 / 工具缓存目录照样算「有内容」，只是不往下走
          childCount++;
          if (SKIP_DIRS.has(lower) || SKIP_EXTRA_DIRS.has(lower) || ignore.has(full)) continue;
          next.push({ path: full, depth: d.depth + 1 });
        } else if (e.isFile()) {
          if (SKIP_FILES.has(lower)) continue;
          childCount++;
          pending.push(full);
        }
      }
      dirs.push({ path: d.path, depth: d.depth, childCount });
    }

    const stats = await mapLimit(pending, STAT_CONCURRENCY, async (path) => {
      try {
        return { path, st: await stat(path) };
      } catch {
        return null;
      }
    });
    for (const r of stats) {
      if (!r) continue;
      files.push({ path: r.path, size: r.st.size, mtime: Math.round(r.st.mtimeMs) });
    }

    level = next;
  }

  return { dirs, files, errors, truncated };
}
