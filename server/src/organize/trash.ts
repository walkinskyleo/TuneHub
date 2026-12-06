import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { badRequest, errorText, ApiError } from '../platform/errors.js';
import { ensureDir, exists, movePath, pruneEmptyDirs } from '../platform/fsops.js';
import { isWithin } from '../platform/paths.js';
import { mapLimit } from '../platform/pool.js';
import { trashToOsRecycleBin } from '../platform/shell.js';
import type { TrashFailure } from '../platform/shell.js';
import { getIndexEngine } from '../index/index.js';
import { isApplying } from './apply.js';
import type { Store } from '../db/index.js';
import type { OperationRow } from '../db/types.js';
import type { EmptyResult, TrashBatch, TrashItem, TrashList, TrashResult } from './types.js';

/** 回收站目录名，和 sweep / apply 里的保持一致 */
const TRASH_DIR = '.tunethub-trash';

function rootOf(roots: string[], path: string): string | null {
  return [...roots].filter((r) => isWithin(path, r)).sort((a, b) => b.length - a.length)[0] ?? null;
}

/** 回收站里还活着的条目的路径（小写）：收尾时这些连同子树都不能删 */
function keepSet(ops: OperationRow[]): Set<string> {
  const set = new Set<string>();
  for (const op of ops) if (op.toPath) set.add(op.toPath.toLowerCase());
  return set;
}

async function describe(op: OperationRow): Promise<TrashItem | null> {
  if (!op.toPath || !op.fromPath) return null;
  const present = await exists(op.toPath);
  let size = 0;
  if (present) {
    try {
      const st = await stat(op.toPath);
      size = st.isFile() ? st.size : 0;
    } catch {
      /* 刚被删掉：当作不在 */
    }
  }
  return {
    id: op.id,
    batchId: op.batchId,
    fromPath: op.fromPath,
    toPath: op.toPath,
    exists: present,
    size,
    createdAt: op.createdAt,
  };
}

/** 回收站清单：按整理批次分组，新的在前 */
export async function listTrash(store: Store): Promise<TrashList> {
  const ops = store.listTrashOperations();
  const rows = await mapLimit(ops, 8, async (op) => ({ op, item: await describe(op) }));

  const batches: TrashBatch[] = [];
  const index = new Map<string, TrashBatch>();
  for (const { op, item } of rows) {
    if (!item) continue;
    let batch = index.get(op.batchId);
    if (!batch) {
      batch = { batchId: op.batchId, createdAt: item.createdAt, size: 0, items: [] };
      index.set(op.batchId, batch);
      batches.push(batch);
    }
    batch.items.push(item);
    batch.size += item.size;
  }

  // 顺手把历史遗留的空目录收掉；回收站里的条目本身不许动
  if (!isApplying()) {
    const keep = keepSet(ops);
    for (const root of store.rootsFromFolders()) await pruneEmptyDirs(join(root, TRASH_DIR), keep);
  }

  return {
    batches,
    total: batches.reduce((n, b) => n + b.items.length, 0),
    size: batches.reduce((n, b) => n + b.size, 0),
  };
}

/**
 * 还原 / 清空之后，把回收站里空掉的目录收干净：
 * 先删空的子目录，再删空的批次目录，最后连 `.tunethub-trash` 本身也删掉。
 * 还在回收站里的条目（包括被删的空目录本身）一律不动。
 */
export async function pruneTrashDirs(store: Store, roots: string[], ops: OperationRow[]): Promise<void> {
  const batchDirs = new Set<string>();
  const trashRoots = new Set<string>();

  for (const op of ops) {
    if (op.kind !== 'trash') continue;
    const target = op.toPath ?? op.fromPath;
    if (!target) continue;
    const root = rootOf(roots, target);
    if (!root) continue;
    batchDirs.add(join(root, TRASH_DIR, op.batchId));
    trashRoots.add(join(root, TRASH_DIR));
  }

  const keep = keepSet(store.listTrashOperations());
  for (const dir of batchDirs) await pruneEmptyDirs(dir, keep);
  for (const dir of trashRoots) await pruneEmptyDirs(dir, keep);
}

/** 还原选中的几条：原位置被占用、文件不在回收站，都只跳过并报告 */
export async function restoreItems(store: Store, ids: number[]): Promise<TrashResult> {
  if (!ids.length) throw badRequest('没有选中要还原的文件');

  const engine = getIndexEngine();
  if (engine) await engine.drain();

  const roots = store.rootsFromFolders();
  const result: TrashResult = { done: 0, failed: 0, errors: [] };
  const restored: OperationRow[] = [];
  const touched = new Set<string>();

  for (const id of ids) {
    const op = store.getOperation(id);
    const from = op?.fromPath ?? null;
    const to = op?.toPath ?? null;
    try {
      if (!op || op.kind !== 'trash' || op.status !== 'success' || !from || !to) {
        throw new Error('这条记录不能再还原');
      }
      if (!(await exists(to))) throw new Error('文件已经不在回收站里');
      if (await exists(from)) throw new Error('原位置已被占用');
      await ensureDir(dirname(from));
      await movePath(to, from);
      store.markOperationUndone(op.id);
      restored.push(op);
      result.done += 1;
      const root = rootOf(roots, from);
      if (root) touched.add(root);
    } catch (e) {
      result.failed += 1;
      result.errors.push({ path: from ?? String(id), message: errorText(e) });
    }
  }

  await pruneTrashDirs(store, roots, restored);

  if (engine && touched.size) {
    engine.enqueue([...touched].map((root) => ({ kind: 'roots' as const, roots: [root] })));
  }
  return result;
}

/**
 * 清空回收站：文件交给系统回收站（不是直接删），对应记录标成 emptied。
 * 个别文件送不进去（被占用等）就留在应用内回收站，可以再试一次。
 */
export async function emptyTrash(store: Store, batchId?: string): Promise<EmptyResult> {
  const ops = store.listTrashOperations().filter((op) => (batchId ? op.batchId === batchId : true));
  if (!ops.length) throw badRequest('回收站里没有可清空的内容');

  const present: OperationRow[] = [];
  for (const op of ops) {
    if (op.toPath && (await exists(op.toPath))) present.push(op);
  }

  let failures: TrashFailure[] = [];
  if (present.length) {
    try {
      failures = await trashToOsRecycleBin(present.map((op) => op.toPath!));
    } catch (e) {
      // 调用系统回收站失败：明确告诉用户原因，不要变成没头没尾的 500
      throw new ApiError(422, `移到系统回收站失败：${errorText(e)}`);
    }
  }

  const failedPaths = new Set(failures.map((f) => f.path.toLowerCase()));
  for (const op of ops) {
    if (op.toPath && failedPaths.has(op.toPath.toLowerCase())) continue;
    store.markOperationEmptied(op.id);
  }

  await pruneTrashDirs(store, store.rootsFromFolders(), ops);

  return {
    removed: present.length - failures.length,
    failed: failures.length,
    errors: failures.slice(0, 5),
    batches: new Set(ops.map((op) => op.batchId)).size,
  };
}
