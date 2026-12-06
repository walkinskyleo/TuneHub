import { randomUUID } from 'node:crypto';
import { lstat, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { conflict } from '../platform/errors.js';
import { exists, movePath } from '../platform/fsops.js';
import { SKIP_FILES } from '../index/extract.js';
import { isWithin } from '../platform/paths.js';
import { getIndexEngine } from '../index/index.js';
import { dropPlan, getPlan } from './plan.js';
import type { Store } from '../db/index.js';
import type { ApplyResult, PlanStep } from './types.js';

/** 回收站目录名，和 sweep 里的排除清单保持一致 */
const TRASH_DIR = '.tunethub-trash';
/** 同一时刻只允许一批在跑：写操作必须串行 */
let running = false;

/** 是否有整理批次正在执行（回收站收尾时避免和它抢目录） */
export function isApplying(): boolean {
  return running;
}

export function makeBatchId(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return `${stamp}-${randomUUID().slice(0, 4)}`;
}

function rootOf(roots: string[], path: string): string | null {
  return [...roots].filter((r) => isWithin(path, r)).sort((a, b) => b.length - a.length)[0] ?? null;
}

async function executeStep(
  store: Store,
  batchId: string,
  step: PlanStep,
  roots: string[],
  touched: Set<string>,
): Promise<void> {
  const from = step.from;
  if (!from) throw new Error('缺少源路径');
  const root = rootOf(roots, from);
  if (!root) throw new Error('不在资料库内');

  if (step.kind === 'trash') {
    // 体检到现在可能过了几分钟：删之前再确认一次「它还是空的」
    const st = await lstat(from);
    if (st.isDirectory()) {
      const entries = await readdir(from);
      const meaningful = entries.filter((name) => !SKIP_FILES.has(name.toLowerCase()));
      if (meaningful.length) throw new Error('目录里已经有内容了，跳过');
    } else if (step.detector === 'empty-file' && st.size > 0) {
      throw new Error('文件已经不为空，跳过');
    }

    const rel = relative(root, from);
    if (!rel || rel.startsWith('..')) throw new Error('无法计算回收站位置');
    const to = join(root, TRASH_DIR, batchId, rel);
    if (await exists(to)) throw new Error('回收站里已有同名文件');
    await movePath(from, to);
    store.addOperation({ batchId, kind: 'trash', fromPath: from, toPath: to });
    touched.add(root);
    return;
  }

  if (step.kind === 'rename') {
    const to = step.to;
    if (!to) throw new Error('缺少目标路径');
    if (!isWithin(to, root)) throw new Error('目标不在同一个资料库内');
    if (await exists(to)) throw new Error('目标已存在');
    await movePath(from, to);
    store.moveAssetTags(from, to);
    store.addOperation({ batchId, kind: 'rename', fromPath: from, toPath: to });
    touched.add(root);
    return;
  }

  throw new Error(`暂不支持的步骤：${step.kind}`);
}

/**
 * 执行一份计划：串行、逐条记账、单条失败不中断。
 * 执行前先等索引队列空下来，执行后把涉及的资料库重新入队。
 */
export async function applyPlan(store: Store, planId: string): Promise<ApplyResult> {
  if (running) throw conflict('还有一批整理正在执行，等它结束');
  const plan = getPlan(planId);
  if (!plan) throw conflict('计划已过期，请重新预览');

  running = true;
  const engine = getIndexEngine();
  try {
    if (engine) await engine.drain();

    const batchId = makeBatchId();
    const result: ApplyResult = { batchId, done: 0, failed: 0, trashed: 0, errors: [] };
    const touched = new Set<string>();

    for (const step of plan.steps) {
      try {
        await executeStep(store, batchId, step, plan.roots, touched);
        result.done += 1;
        if (step.kind === 'trash') result.trashed += 1;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        result.failed += 1;
        result.errors.push({ path: step.from ?? step.id, message });
        store.addOperation({
          batchId,
          kind: step.kind,
          fromPath: step.from ?? null,
          toPath: step.to ?? null,
          status: 'failed',
          error: message,
        });
      }
    }

    if (engine && touched.size) {
      engine.enqueue([...touched].map((root) => ({ kind: 'roots' as const, roots: [root] })));
    }
    dropPlan(planId);
    return result;
  } finally {
    running = false;
  }
}
