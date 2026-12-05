import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../../src/app.js';
import type { AppConfig } from '../../src/platform/config.js';
import { Store } from '../../src/db/index.js';
import { ThumbCache } from '../../src/platform/thumbs.js';

export interface TestApp {
  app: FastifyInstance;
  store: Store;
  dir: string;
  close(): Promise<void>;
}

/**
 * HTTP 层测试的底座：临时目录 + 真库 + createApp（不监听端口、不跑索引引擎）。
 * 用 `app.inject()` 直接打路由。
 */
export async function makeTestApp(): Promise<TestApp> {
  const dir = await mkdtemp(join(tmpdir(), 'tunehub-http-'));
  const store = new Store(join(dir, 'test.db'));
  store.seedExtTypes();
  const config: AppConfig = {
    port: 0,
    dbPath: 'test.db',
    startup: { autoScan: false, prewarm: false, disabledTasks: [] },
  };
  const app = await createApp({
    store,
    config,
    thumbs: new ThumbCache(join(dir, 'thumbs')),
    staticDir: null,
  });
  await app.ready();
  return {
    app,
    store,
    dir,
    async close() {
      await app.close();
      try {
        store.db.close();
      } catch {
        /* 已关 */
      }
      await rm(dir, { recursive: true, force: true });
    },
  };
}
