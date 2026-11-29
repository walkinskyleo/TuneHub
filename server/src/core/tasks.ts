import { existsSync, statSync } from 'node:fs';
import type { AppConfig } from './config.js';
import type { Store } from './db.js';
import { collectByTags } from './hierarchy.js';
import { scanIncremental } from './indexer.js';
import type { ScanResult } from './indexer.js';

export type TaskSeverity = 'ok' | 'info' | 'warn' | 'error';

export interface TaskResult {
  id: string;
  name: string;
  ok: boolean;
  severity: TaskSeverity;
  summary: string;
  details: Record<string, unknown>;
  durationMs: number;
  ranAt: string;
}

export interface TaskCtx {
  store: Store;
  cfg: AppConfig;
  roots: string[];
}

type TaskPayload = Omit<TaskResult, 'id' | 'name' | 'durationMs' | 'ranAt'>;

export interface TaskDef {
  id: string;
  name: string;
  description: string;
  phase: 'startup' | 'manual';
  run(ctx: TaskCtx): Promise<TaskPayload>;
}

export interface StartupReport {
  ranAt: string;
  results: TaskResult[];
  scan?: Pick<ScanResult, 'mode' | 'works' | 'changed' | 'reused' | 'removed' | 'durationMs'>;
}

/** 与库内数据比对签名：路径集合一致、且每个文件大小与修改时间一致才算「未变化」。 */
function sameSig(
  assets: { path: string; size: number; mtime: number }[],
  files: { path: string; size: number; mtime: number }[],
): boolean {
  if (assets.length !== files.length) return false;
  const byPath = new Map(assets.map((a) => [a.path, a]));
  for (const f of files) {
    const a = byPath.get(f.path);
    if (!a || a.size !== f.size || a.mtime !== Math.round(f.mtime)) return false;
  }
  return true;
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

const TASKS: TaskDef[] = [
  {
    id: 'detect-changes',
    name: '检测新增 / 变更 / 消失',
    description:
      '对比磁盘与数据库：新增了哪些歌曲目录、哪些作品的文件改动过、哪些作品目录已经不见了，以及还有多少未标记目录。',
    phase: 'startup',
    async run({ store, roots }) {
      const res = await collectByTags(roots, store.folderMap());
      const alive = new Set<string>();
      const added: string[] = [];
      const changed: string[] = [];
      let unchanged = 0;

      for (const g of res.works) {
        alive.add(g.folderPath);
        const id = store.workIdByFolder(g.folderPath);
        if (id == null) {
          added.push(g.folderPath);
          continue;
        }
        const row = store.getWork(id);
        if (row && sameSig(row.assets, g.files)) unchanged++;
        else changed.push(g.folderPath);
      }

      const missing: string[] = [];
      for (const w of store.listWorkFolders()) {
        if (!w.folder_path || !alive.has(w.folder_path)) missing.push(w.folder_path ?? `work#${w.id}`);
      }

      const dirty = added.length + changed.length + missing.length;
      const severity: TaskSeverity = dirty > 0 ? 'warn' : res.suggestions.length > 0 ? 'info' : 'ok';

      return {
        ok: true,
        severity,
        summary: `新增 ${added.length} · 变更 ${changed.length} · 消失 ${missing.length} · 未标记 ${res.suggestions.length}`,
        details: {
          dirty,
          added: added.slice(0, 50),
          changed: changed.slice(0, 50),
          missing: missing.slice(0, 50),
          unmarked: res.suggestions.length,
          unchanged,
          worksOnDisk: res.works.length,
          worksInDb: store.stats().works,
          files: res.stats.files,
          dirs: res.stats.dirs,
        },
      };
    },
  },
  {
    id: 'check-roots',
    name: '资料库可达性',
    description: '逐个检查资料库目录是否存在、是否还是目录（移动硬盘没插、路径改名都会在这里暴露）。',
    phase: 'startup',
    async run({ roots }) {
      const missing = roots.filter((r) => !existsSync(r));
      const notDir = roots.filter((r) => existsSync(r) && !isDir(r));
      const bad = missing.length + notDir.length;
      return {
        ok: bad === 0,
        severity: missing.length > 0 ? 'error' : bad > 0 ? 'warn' : 'ok',
        summary: bad === 0 ? `${roots.length} 个资料库全部可达` : `缺失 ${missing.length} 个 · 非目录 ${notDir.length} 个`,
        details: { roots, missing, notDir },
      };
    },
  },
  {
    id: 'check-db',
    name: '数据库完整性',
    description: 'SQLite integrity_check，并检查是否存在没有归属作品的孤立资产。',
    phase: 'startup',
    async run({ store }) {
      const integrity = store.integrityCheck();
      const orphans = store.countOrphanAssets();
      const ok = integrity === 'ok' && orphans === 0;
      return {
        ok,
        severity: ok ? 'ok' : 'error',
        summary: `完整性 ${integrity} · 孤立资产 ${orphans}`,
        details: { integrity, orphanAssets: orphans },
      };
    },
  },
  {
    id: 'check-meta',
    name: '音频元数据缺口',
    description: '统计入库音频中读不到时长/码率的比例，用于发现损坏或不受支持的音频。',
    phase: 'startup',
    async run({ store }) {
      const { total, missing } = store.countAudioWithoutMeta();
      const rate = total === 0 ? 0 : Math.round((missing / total) * 100);
      return {
        ok: true,
        severity: missing > 0 ? 'warn' : 'ok',
        summary: `音频 ${total} 个 · 无元数据 ${missing} 个（${rate}%）`,
        details: { total, missing, rate },
      };
    },
  },
  {
    id: 'check-tags',
    name: '层级标记有效性',
    description: '检查 folders 表里标记的目录是否还存在，防止「标记指向已删除目录」的残留。',
    phase: 'startup',
    async run({ store }) {
      const marks = store.listFolders();
      const gone = marks.filter((m) => !existsSync(m.path)).map((m) => m.path);
      return {
        ok: gone.length === 0,
        severity: gone.length > 0 ? 'warn' : 'ok',
        summary: `标记 ${marks.length} 条 · 指向已不存在的目录 ${gone.length} 条`,
        details: { marks: marks.length, gone: gone.slice(0, 50) },
      };
    },
  },
];

export function listTaskDefs() {
  return TASKS.map(({ id, name, description, phase }) => ({ id, name, description, phase }));
}

export async function runTask(id: string, ctx: TaskCtx): Promise<TaskResult | null> {
  const def = TASKS.find((t) => t.id === id);
  if (!def) return null;
  const ranAt = new Date().toISOString();
  const t0 = Date.now();
  try {
    const payload = await def.run(ctx);
    return { id: def.id, name: def.name, durationMs: Date.now() - t0, ranAt, ...payload };
  } catch (e) {
    return {
      id: def.id,
      name: def.name,
      ok: false,
      severity: 'error',
      summary: `任务异常：${(e as Error).message}`,
      details: {},
      durationMs: Date.now() - t0,
      ranAt,
    };
  }
}

export function recordRun(store: Store, r: TaskResult) {
  let map: Record<string, TaskResult> = {};
  try {
    map = JSON.parse(store.getMeta('task_last_runs') || '{}') as Record<string, TaskResult>;
  } catch {
    map = {};
  }
  map[r.id] = r;
  store.setMeta('task_last_runs', JSON.stringify(map));
}

/**
 * 启动检测流程：按顺序跑所有 phase='startup' 的任务；
 * 若「检测新增/变更」发现脏数据且 cfg.startup.autoScan 未关闭，则自动跑一次增量扫描。
 */
export async function runStartup(ctx: TaskCtx): Promise<StartupReport> {
  const ranAt = new Date().toISOString();
  const disabled = new Set(ctx.cfg.startup?.disabledTasks ?? []);
  const results: TaskResult[] = [];

  for (const def of TASKS) {
    if (def.phase !== 'startup' || disabled.has(def.id)) continue;
    const r = await runTask(def.id, ctx);
    if (r) {
      results.push(r);
      recordRun(ctx.store, r);
    }
  }

  let scan: StartupReport['scan'];
  const det = results.find((r) => r.id === 'detect-changes');
  const dirty = det ? Number((det.details as { dirty?: number }).dirty ?? 0) : 0;
  if (dirty > 0 && ctx.cfg.startup?.autoScan !== false) {
    try {
      const s = await scanIncremental(ctx.store, ctx.roots, ctx.store.folderMap());
      scan = {
        mode: s.mode,
        works: s.works,
        changed: s.changed ?? 0,
        reused: s.reused ?? 0,
        removed: s.removed ?? 0,
        durationMs: s.durationMs,
      };
    } catch {
      /* 自动扫描失败不影响启动 */
    }
  }

  const report: StartupReport = { ranAt, results, scan };
  ctx.store.setMeta('startup_report', JSON.stringify(report));
  return report;
}
