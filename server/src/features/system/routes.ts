import { saveConfig } from '../../platform/config.js';
import { getIndexEngine } from '../../index/index.js';
import { libraryRoots } from '../../platform/paths.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
import type { AppConfig, StartupConfig } from '../../platform/config.js';
import { Prewarmer } from '../../jobs/prewarm.js';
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

  /** 扫描进度：映射调度队列的进度，界面轮询它显示「卡在哪一步」。 */
  app.get('/api/scan/progress', async () => {
    const st = getIndexEngine()?.status();
    const running = !!st?.queue?.running;
    return {
      phase: running ? ('write' as const) : ('done' as const),
      done: st?.progress?.done ?? 0,
      total: st?.progress?.total ?? 0,
      elapsedMs: 0,
      running,
    };
  });

  /**
   * 扫描：全量 = scope:all（重建），增量 = 重算被标记目录（文件级变化由 watcher 负责）。
   * 现有界面（ScanDialog / 设置页 / 标记后自动刷新）仍调这两个接口，语义不变。
   */
  app.post('/api/scan', async (req) => {
    const body = (req.body || {}) as { mode?: unknown; reparseAudio?: unknown };
    const mode = body.mode === 'full' ? 'full' : 'incremental';
    const reparseAudio = body.reparseAudio === true;
    const startedAt = Date.now();

    const engine = getIndexEngine();
    if (engine) {
      if (mode === 'full' || reparseAudio) engine.rebuild({ reparseAudio });
      else engine.syncRoots();
      await engine.drain();
    }
    if (cfg.startup.prewarm !== false) prewarm?.start();

    const stats = store.stats();
    const audioWithMeta = (
      store.db.prepare('SELECT COUNT(*) AS n FROM assets WHERE duration IS NOT NULL').get() as { n: number }
    ).n;
    const st = engine?.status();
    return {
      rootsScanned: libraryRoots(store),
      files: stats.assets,
      works: stats.works,
      audioWithMeta,
      textIndexed: stats.textAssets,
      errors: st?.queue?.lastErrors.length ?? 0,
      durationMs: Date.now() - startedAt,
      scannedAt: new Date().toISOString(),
      mode,
      conflicts: st?.conflicts ?? 0,
    };
  });
}
