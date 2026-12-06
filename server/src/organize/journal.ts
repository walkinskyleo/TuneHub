import { dirname } from 'node:path';
import { badRequest, conflict } from '../platform/errors.js';
import { ensureDir, exists, movePath } from '../platform/fsops.js';
import { isWithin } from '../platform/paths.js';
import { getIndexEngine } from '../index/index.js';
import { pruneTrashDirs } from './trash.js';
import type { Store } from '../db/index.js';
import type { OperationRow } from '../db/types.js';
import type { UndoResult } from './types.js';

let undoing = false;

/**
 * 撤销一整批：按日志倒着走，把每个操作反过来做。
 * 原位置被占用、回收站里的文件不在了，都只跳过并报告，不改名、不覆盖。
 */
export async function undoBatch(store: Store, batchId: string): Promise<UndoResult> {
  if (undoing) throw conflict('还有一批撤销正在执行，等它结束');

  const roots = store.rootsFromFolders();
  const ops = store
    .listBatchOperations(batchId)
    .filter((op) => op.status === 'success' && op.fromPath && op.toPath);
  if (!ops.length) throw badRequest('这一批没有可撤销的操作');

  undoing = true;
  const engine = getIndexEngine();
  try {
    if (engine) await engine.drain();

    const result: UndoResult = { batchId, done: 0, failed: 0, errors: [] };
    const restored: OperationRow[] = [];
    for (const op of [...ops].reverse()) {
      const from = op.fromPath!;
      const to = op.toPath!;
      try {
        if (!(await exists(to))) throw new Error('文件已不在原处（回收站被清过了？）');
        if (await exists(from)) throw new Error('原位置已被占用');
        await ensureDir(dirname(from));
        await movePath(to, from);
        store.markOperationUndone(op.id);
        restored.push(op);
        result.done += 1;
      } catch (e) {
        result.failed += 1;
        result.errors.push({ path: from, message: e instanceof Error ? e.message : String(e) });
      }
    }

    // 搬空了的回收站目录要收掉，别在资料库里留空壳
    await pruneTrashDirs(store, roots, restored);

    const touched = new Set(roots.filter((r) => ops.some((op) => op.fromPath && isWithin(op.fromPath, r))));
    if (engine && touched.size) {
      engine.enqueue([...touched].map((root) => ({ kind: 'roots' as const, roots: [root] })));
    }
    return result;
  } finally {
    undoing = false;
  }
}
