import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../core/config.js';
import type { Store } from '../core/db.js';
import { effectiveRoots } from '../core/roots.js';
import { listTaskDefs, recordRun, runStartup, runTask } from '../core/tasks.js';
import type { StartupReport, TaskResult } from '../core/tasks.js';

export function registerTasks(app: FastifyInstance, store: Store, cfg: AppConfig) {
  const ctx = () => ({ store, cfg, roots: effectiveRoots(cfg, store) });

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
