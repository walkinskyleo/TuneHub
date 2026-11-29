import type { FastifyInstance } from 'fastify';
import type { AppConfig, StartupConfig } from '../core/config.js';
import { saveConfig } from '../core/config.js';
import type { Store } from '../core/db.js';
import { isScanRunning, scanAndIndexByTags, scanIncremental, scanProgress } from '../core/indexer.js';
import type { Prewarmer } from '../core/prewarm.js';
import { libraryRoots } from '../core/roots.js';

/**
 * /api/config 只处理「进程级参数」：port / dbPath / startup。
 * 资料库看 /api/hierarchy（folders 表），作品的艺人/状态看 /api/works。
 */
export function registerSystem(app: FastifyInstance, store: Store, cfg: AppConfig, prewarm?: Prewarmer) {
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

  /**
   * 扫描进度。界面在扫描期间轮询它，把「卡在哪一步」显示在遮罩里。
   * 只读、几十字节，单线程服务端上可以随便打（扫描本身在同步写库阶段仍会阻塞它）。
   */
  app.get('/api/scan/progress', async () => scanProgress());

  app.post('/api/scan', async (req, reply) => {
    const body = (req.body || {}) as { mode?: unknown; reparseAudio?: unknown };
    const mode = body.mode === 'full' ? 'full' : 'incremental';
    // 并发扫描只会互相拖死（同一个库、单线程），直接拒绝第二个
    if (isScanRunning()) {
      return reply.code(409).send({ error: '扫描正在进行，请等它结束' });
    }
    const opts = { reparseAudio: body.reparseAudio === true };
    const roots = libraryRoots(store);
    const levels = store.folderMap();
    const res =
      mode === 'full'
        ? await scanAndIndexByTags(store, roots, levels, opts)
        : await scanIncremental(store, roots, levels, opts);
    // 扫描会带来新封面：顺手在后台把缩略图补上（预热自己是低优先级的，不会卡住这次响应）
    if (cfg.startup.prewarm !== false) prewarm?.start();
    return res;
  });
}
