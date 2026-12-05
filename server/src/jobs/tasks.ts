import { existsSync, statSync } from 'node:fs';
import { discoverWorkDirs } from '../index/extract.js';
import { Store } from '../db/index.js';
import type { AppConfig } from '../platform/config.js';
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
    name: '检测新增 / 消失',
    description:
      '对比磁盘上的作品目录与数据库：新增了哪些被标记的作品目录、哪些作品目录已经不见了，以及还有多少嵌套标记。',
    phase: 'startup',
    async run({ store, roots }) {
      const disc = await discoverWorkDirs(roots, store.folderMap(), store.extTypeMap());
      const alive = new Set(disc.works.map((w) => w.dir));
      const added = [...alive].filter((dir) => store.workIdByFolder(dir) == null);
      const missing: string[] = [];
      for (const w of store.listWorkFolders()) {
        if (w.folder_path && !alive.has(w.folder_path)) missing.push(w.folder_path);
      }

      const dirty = added.length + missing.length;
      const severity: TaskSeverity = disc.errors.length > 0 || dirty > 0 ? 'warn' : 'ok';

      return {
        ok: true,
        severity,
        summary: `新增 ${added.length} · 消失 ${missing.length} · 嵌套标记 ${disc.conflicts.length} · 读取错误 ${disc.errors.length}`,
        details: {
          dirty,
          added: added.slice(0, 50),
          missing: missing.slice(0, 50),
          nested: disc.conflicts.length,
          unmarked: 0,
          worksOnDisk: disc.works.length,
          worksInDb: store.stats().works,
          dirs: disc.dirs,
          errors: disc.errors.slice(0, 20),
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
    description: 'SQLite integrity_check，并检查是否存在没有归属作品或资产库的孤立资产。',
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

/** 启动检测：按顺序跑所有 phase='startup' 的任务。索引对账由 engine 在它之前完成。 */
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

  const report: StartupReport = { ranAt, results };
  ctx.store.setMeta('startup_report', JSON.stringify(report));
  return report;
}
