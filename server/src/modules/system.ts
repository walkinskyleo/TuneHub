import type { FastifyInstance } from 'fastify';
import type { AppConfig, StartupConfig } from '../core/config.js';
import { saveConfig } from '../core/config.js';
import type { Store } from '../core/db.js';
import { scanAndIndexByTags, scanIncremental } from '../core/indexer.js';
import { libraryRoots } from '../core/roots.js';

/**
 * /api/config 只处理「进程级参数」：port / dbPath / startup。
 * 资料库看 /api/hierarchy（folders 表），作品的艺人/状态看 /api/works。
 */
export function registerSystem(app: FastifyInstance, store: Store, cfg: AppConfig) {
  app.get('/api/config', async () => ({
    port: cfg.port,
    dbPath: cfg.dbPath,
    startup: cfg.startup,
  }));

  app.put('/api/config', async (req) => {
    const body = (req.body || {}) as { port?: unknown; startup?: Partial<StartupConfig> };
    let restartRequired = false;
    if (body.port !== undefined) {
      const port = Number(body.port);
      if (Number.isInteger(port) && port > 0 && port < 65536 && port !== cfg.port) {
        cfg.port = port;
        restartRequired = true; // 监听端口在 listen() 时就定了，改完必须重启
      }
    }
    if (body.startup && typeof body.startup === 'object') {
      cfg.startup = { ...cfg.startup, ...body.startup };
    }
    saveConfig(cfg);
    return {
      ok: true,
      restartRequired,
      config: { port: cfg.port, dbPath: cfg.dbPath, startup: cfg.startup },
    };
  });

  app.post('/api/scan', async (req) => {
    const body = (req.body || {}) as { mode?: unknown };
    const mode = body.mode === 'full' ? 'full' : 'incremental';
    const roots = libraryRoots(store);
    const levels = store.folderMap();
    return mode === 'full' ? scanAndIndexByTags(store, roots, levels) : scanIncremental(store, roots, levels);
  });
}
