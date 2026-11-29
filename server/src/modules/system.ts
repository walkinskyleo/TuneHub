import type { FastifyInstance } from 'fastify';
import type { AppConfig, ClassificationConfig, StartupConfig } from '../core/config.js';
import { saveConfig } from '../core/config.js';
import type { Store } from '../core/db.js';
import { scanAndIndexByTags, scanIncremental } from '../core/indexer.js';
import { effectiveRoots } from '../core/roots.js';

export function registerSystem(app: FastifyInstance, store: Store, cfg: AppConfig) {
  app.get('/api/config', async () => ({
    port: cfg.port,
    roots: effectiveRoots(cfg, store),
    dbPath: cfg.dbPath,
    classification: cfg.classification,
    startup: cfg.startup,
  }));

  app.put('/api/config', async (req) => {
    const body = (req.body || {}) as {
      roots?: unknown[];
      port?: unknown;
      classification?: Partial<ClassificationConfig>;
      startup?: Partial<StartupConfig>;
    };
    if (Array.isArray(body.roots)) {
      cfg.roots = body.roots.map((r) => String(r)).filter(Boolean);
      store.replaceRoots(cfg.roots);
    }
    if (body.port) cfg.port = Number(body.port);
    if (body.classification && typeof body.classification === 'object') {
      cfg.classification = { ...cfg.classification, ...body.classification };
    }
    if (body.startup && typeof body.startup === 'object') {
      cfg.startup = { ...cfg.startup, ...body.startup };
    }
    saveConfig(cfg);
    return {
      ok: true,
      config: {
        port: cfg.port,
        roots: effectiveRoots(cfg, store),
        classification: cfg.classification,
        startup: cfg.startup,
      },
    };
  });

  app.post('/api/scan', async (req) => {
    const body = (req.body || {}) as { mode?: unknown };
    const mode = body.mode === 'full' ? 'full' : 'incremental';
    const roots = effectiveRoots(cfg, store);
    const levels = store.folderMap();
    return mode === 'full' ? scanAndIndexByTags(store, roots, levels) : scanIncremental(store, roots, levels);
  });
}
