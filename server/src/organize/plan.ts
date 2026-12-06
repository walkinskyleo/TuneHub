import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { badRequest, conflict } from '../platform/errors.js';
import { withinAnyRoot } from '../platform/paths.js';
import { exists } from '../platform/fsops.js';
import { getScan } from './engine.js';
import type { OrganizeIssue, OrganizeStep, PlanResult, PlanStep } from './types.js';

/**
 * 计划：把勾选的问题换成「已经复核过磁盘现状」的步骤。
 * 前端只回传 issue key，步骤本身由服务端从上次体检结果里取，避免客户端伪造路径。
 */
const PLAN_TTL_MS = 10 * 60_000;

export interface CachedPlan {
  id: string;
  at: number;
  roots: string[];
  steps: PlanStep[];
}

const plans = new Map<string, CachedPlan>();

export function issueKey(issue: OrganizeIssue): string {
  return `${issue.detector}|${issue.path}`;
}

export function getPlan(id: string): CachedPlan | null {
  const plan = plans.get(id);
  if (!plan) return null;
  if (Date.now() - plan.at > PLAN_TTL_MS) {
    plans.delete(id);
    return null;
  }
  return plan;
}

/** 一份计划只能执行一次 */
export function dropPlan(id: string): void {
  plans.delete(id);
}

/** 复核一步能不能落地；返回原因表示不能 */
async function checkStep(step: PlanStep, roots: string[]): Promise<string | null> {
  const from = step.from;
  if (!from) return '缺少源路径';
  if (!withinAnyRoot(from, roots)) return '不在资料库内';
  if (!(await exists(from))) return '源文件已经不存在';

  if (step.kind === 'rename') {
    if (!step.to) return '缺少目标路径';
    if (!withinAnyRoot(step.to, roots)) return '目标不在资料库内';
    if (await exists(step.to)) return '目标已存在';
  }
  return null;
}

/**
 * 生成计划。
 * @param keep 重复文件组里用户指定的保留项：`{ [groupId]: path }`；没指定就用检测器给的默认值
 */
export async function makePlan(
  scanId: string,
  keys: string[],
  keep: Record<string, string> = {},
): Promise<PlanResult> {
  const scan = getScan(scanId);
  if (!scan) throw conflict('体检结果已过期，请重新体检');

  const wanted = new Set(keys);
  const picked = scan.issues.filter((issue) => wanted.has(issueKey(issue)));
  if (!picked.length) throw badRequest('选中的问题不在这次体检结果里，请重新体检');

  const steps: PlanStep[] = [];
  const conflicts: PlanStep[] = [];
  const seen = new Set<string>();
  const expandedGroups = new Set<string>();
  let seq = 0;

  const addStep = async (step: OrganizeStep, issue: OrganizeIssue): Promise<void> => {
    const dedupe = `${step.kind}|${step.from ?? ''}|${step.to ?? ''}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);

    const item: PlanStep = {
      id: `s${++seq}`,
      kind: step.kind,
      from: step.from,
      to: step.to,
      reason: step.reason,
      detector: issue.detector,
      level: issue.level,
    };
    const problem = await checkStep(item, scan.roots);
    if (problem) {
      item.conflict = problem;
      conflicts.push(item);
    } else {
      steps.push(item);
    }
  };

  for (const issue of picked) {
    const group = issue.group;

    // 一组重复文件只展开一次：留哪份由用户定，没定就用检测器给的默认值
    if (group) {
      if (expandedGroups.has(group.id)) continue;
      expandedGroups.add(group.id);

      const chosen = keep[group.id];
      const keeper = chosen && group.members.includes(chosen) ? chosen : group.keeper;
      for (const member of group.members) {
        if (member === keeper) continue;
        await addStep({ kind: 'trash', from: member, reason: `与「${basename(keeper)}」内容相同` }, issue);
      }
      continue;
    }

    for (const step of issue.steps) await addStep(step, issue);
  }

  // 只保留最近几份计划，避免内存里堆垃圾
  for (const [id, plan] of plans) {
    if (Date.now() - plan.at > PLAN_TTL_MS) plans.delete(id);
  }

  const planId = randomUUID();
  plans.set(planId, { id: planId, at: Date.now(), roots: scan.roots, steps });
  return { planId, steps, conflicts, total: steps.length + conflicts.length };
}
