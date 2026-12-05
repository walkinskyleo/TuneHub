import { getEngineStatus } from '../../index/index.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
/**
 * 轻量健康检查：给桌面壳/脚本探活，也方便排查「服务在、库打不开」。
 * `?deep=1` 才跑 integrity_check（整库校验，别在轮询里用）。
 */
export function registerHealth(app: FastifyInstance, store: Store) {
  app.get('/api/health', async (req) => {
    const deep = (req.query as { deep?: string } | undefined)?.deep === '1';
    let db = 'ok';
    if (deep) {
      try {
        db = store.integrityCheck();
      } catch {
        db = 'unavailable';
      }
    }
    const status = getEngineStatus();
    return {
      ok: db === 'ok',
      db,
      indexing: status?.queue?.running ?? false,
      uptime: Math.round(process.uptime()),
      version: process.env.npm_package_version ?? null,
    };
  });
}
