import { libraryRoots } from '../../platform/paths.js';
import { listTaskDefs, recordRun, runStartup, runTask } from '../../jobs/tasks.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
import type { AppConfig } from '../../platform/config.js';
import { Prewarmer } from '../../jobs/prewarm.js';
import type { StartupReport, TaskResult } from '../../jobs/tasks.js';
export function registerTasks(app: FastifyInstance, store: Store, cfg: AppConfig, prewarm?: Prewarmer) {
  const ctx = () => ({ store, cfg, roots: libraryRoots(store) });

  app.get('/api/tasks', async () => {
    let last: Record<string, TaskResult> = {};
    try {
      last = JSON.parse(store.getMeta('task_last_runs') || '{}') as Record<string, TaskResult>;
    } catch {
      last = {};
    }
    let startup: StartupReport | null = null;
    try {
      startup = JSON.parse(store.getMeta('startup_report') || 'null') as StartupReport | null;
    } catch {
      startup = null;
    }
    return { tasks: listTaskDefs(), last, startup };
  });

  app.post('/api/tasks/run-startup', async () => runStartup(ctx()));

  /**
   * 缩略图预热：后台任务，不是「检测任务」，所以不进 TASKS 表、也不记录 last_runs。
   * 前端在任务页轮询这个状态画进度条。
   */
  app.get('/api/tasks/prewarm', async () => {
    if (!prewarm) return { state: 'idle', running: false, waiting: false, total: 0, done: 0, generated: 0, existed: 0, failed: 0, elapsedMs: 0 };
    return prewarm.status();
  });

  app.post('/api/tasks/prewarm', async () => {
    if (!prewarm) return { error: 'prewarm unavailable' };
    return prewarm.start();
  });

  app.post('/api/tasks/prewarm/stop', async () => {
    if (!prewarm) return { error: 'prewarm unavailable' };
    return prewarm.stop();
  });

  app.post('/api/tasks/:id/run', async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await runTask(id, ctx());
    if (!r) {
      reply.code(404);
      return { error: 'task not found', id };
    }
    recordRun(store, r);
    return r;
  });
}
