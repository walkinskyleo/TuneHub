import { randomUUID } from 'node:crypto';
import { badRequest } from '../platform/errors.js';
import { libraryRoots, withinAnyRoot } from '../platform/paths.js';
import { DETECTORS } from './detectors/index.js';
import { readProfile } from './profile.js';
import { buildSweep } from './sweep.js';
import type { Store } from '../db/index.js';
import type { DetectorId, IssueLevel, OrganizeIssue, ScanResult, ScanStats } from './types.js';

/** 一次最多返回这么多条，超出的只计数（界面另有按检测器统计） */
const MAX_ISSUES = 1000;
/** 体检结果留多久：超过就得重新体检，避免拿旧结果去动已经变了的盘 */
const SCAN_TTL_MS = 10 * 60_000;

export interface ScanInput {
  roots?: string[];
  detectors?: DetectorId[];
}

export interface CachedScan {
  id: string;
  at: number;
  /** 全量问题（不截断），做计划时按 key 取 */
  issues: OrganizeIssue[];
  roots: string[];
}

let lastScan: CachedScan | null = null;

/** 按 scanId 取回一次体检的结果；过期或不认识就返回 null */
export function getScan(id: string): CachedScan | null {
  if (!lastScan || lastScan.id !== id) return null;
  if (Date.now() - lastScan.at > SCAN_TTL_MS) {
    lastScan = null;
    return null;
  }
  return lastScan;
}

const LEVEL_ORDER: Record<IssueLevel, number> = { auto: 0, check: 1, info: 2 };

/**
 * 体检：只读。扫一遍盘 → 跑检测器 → 汇总。
 * 不写数据库、不动磁盘，返回前先把计数算完，再按上限截断列表。
 */
export async function scan(store: Store, input: ScanInput = {}): Promise<ScanResult> {
  const started = Date.now();
  const library = libraryRoots(store);
  const roots = input.roots?.length ? input.roots.map((r) => r.trim()).filter(Boolean) : library;

  for (const root of roots) {
    if (!withinAnyRoot(root, library)) throw badRequest(`路径不在资料库内：${root}`);
  }

  const stats: ScanStats = {
    roots,
    dirs: 0,
    files: 0,
    issues: 0,
    shown: 0,
    truncated: 0,
    durationMs: 0,
    byDetector: {},
    byLevel: { auto: 0, check: 0, info: 0 },
    errors: [],
  };

  const scanId = randomUUID();
  if (!roots.length) {
    stats.durationMs = Date.now() - started;
    lastScan = { id: scanId, at: Date.now(), issues: [], roots };
    return { issues: [], stats: { ...stats, durationMs: Date.now() - started }, scanId };
  }

  const profile = readProfile(store);
  const sweep = await buildSweep(roots, store.ignoredFolders());
  stats.dirs = sweep.dirs.length;
  stats.files = sweep.files.length;
  stats.errors = sweep.errors.slice(0, 20);
  if (sweep.truncated) stats.errors.push({ path: '<sweep>', message: '条目太多，只检查了一部分' });

  const picked = input.detectors?.length
    ? DETECTORS.filter((d) => input.detectors!.includes(d.id))
    : DETECTORS;

  const issues: OrganizeIssue[] = [];
  for (const detector of picked) {
    try {
      issues.push(...(await detector.detect({ roots, profile, sweep })));
    } catch (e) {
      stats.errors.push({ path: detector.id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  issues.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.path.localeCompare(b.path));

  stats.issues = issues.length;
  for (const issue of issues) {
    stats.byDetector[issue.detector] = (stats.byDetector[issue.detector] ?? 0) + 1;
    stats.byLevel[issue.level] += 1;
  }

  const shown = issues.slice(0, MAX_ISSUES);
  stats.shown = shown.length;
  stats.truncated = issues.length - shown.length;
  stats.durationMs = Date.now() - started;

  lastScan = { id: scanId, at: Date.now(), issues, roots };
  return { issues: shown, stats, scanId };
}
