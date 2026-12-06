import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { ApiError } from './platform/errors.js';
import { registerAssets } from './features/assets/index.js';
import { registerAudio } from './features/audio/index.js';
import { registerFileTypes } from './features/filetypes/index.js';
import { registerHealth } from './features/health/index.js';
import { registerIndexing } from './features/indexing/index.js';
import { registerWorks } from './features/works/index.js';
import { registerMedia } from './features/media/index.js';
import { registerOrganize } from './features/organize/index.js';
import { registerSearch } from './features/search/index.js';
import { registerFolders } from './features/folders/index.js';
import { registerHierarchy } from './features/folders/index.js';
import { registerSystem } from './features/system/index.js';
import { registerTags } from './features/tags/index.js';
import { registerSavedViews } from './features/saved-views/index.js';
import { registerScanRules } from './features/scan-rules/index.js';
import { registerTasks } from './features/tasks/index.js';
import { registerText } from './features/text/index.js';
import { Store } from './db/index.js';
import type { AppConfig } from './platform/config.js';
import { ThumbCache } from './platform/thumbs.js';
import { Prewarmer } from './jobs/prewarm.js';
import type { FastifyInstance } from 'fastify';
export interface AppDeps {
  store: Store;
  config: AppConfig;
  /** 缩略图缓存：media 的按需生成与预热共用同一个实例 */
  thumbs: ThumbCache;
  prewarm?: Prewarmer;
  /** 前端构建产物目录；测试传 null 跳过静态托管 */
  staticDir?: string | null;
  loggerLevel?: string;
}

/**
 * 组合入口：把 Fastify、静态资源、错误契约和所有功能模块装在一起。
 *
 * 只做组装，不启动进程（listen / 索引引擎 / 信号处理都在 main.ts）。
 * 测试可以直接拿它 + `app.inject()`，不需要真的监听端口。
 */
export async function createApp(deps: AppDeps): Promise<FastifyInstance> {
  const { store, config, thumbs, prewarm } = deps;
  const app = Fastify({
    logger: { level: deps.loggerLevel ?? process.env.TH_LOG_LEVEL ?? 'warn' },
  });

  await app.register(cors, { origin: true });

  const dist = deps.staticDir;
  if (dist && existsSync(dist)) {
    await app.register(fastifyStatic, {
      root: dist,
      prefix: '/',
      // 交给下面的 setHeaders 全权决定，否则 @fastify/static 会用自己的 public, max-age=0 盖掉
      cacheControl: false,
      // 构建产物文件名自带 hash，可以放心长缓存；index.html/图标这类入口文件必须每次回源校验，
      // 否则升级后用户会一直用旧壳子（之前每次发版都得让人手动 Ctrl+F5）。
      setHeaders(res, filePath) {
        const rel = relative(dist, filePath).split(sep).join('/');
        res.setHeader('Cache-Control', rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/media') && !req.url.startsWith('/thumb') && !req.url.startsWith('/plugin-ui')) {
        reply.header('Cache-Control', 'no-cache');
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'not found' });
    });
  }

  // 统一错误契约：可预期的 ApiError 直接映射状态码，其余记日志后 500。
  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.statusCode).send({ error: err.message });
    }
    const code = typeof (err as { statusCode?: unknown }).statusCode === 'number' ? (err as { statusCode: number }).statusCode : 500;
    if (code >= 500) req.log.error({ err }, 'unhandled error');
    const message = err instanceof Error ? err.message : 'internal error';
    return reply.code(code).send({ error: code >= 500 ? 'internal error' : message });
  });

  // 模块注册表：新增功能 = 新增一个 registerXxx 并在此登记，不改动既有模块。
  registerSystem(app, store, config, prewarm);
  registerTasks(app, store, config, prewarm);
  registerHierarchy(app, store);
  registerFolders(app, store);
  registerOrganize(app, store);
  registerWorks(app, store);
  registerAudio(app, store);
  registerTags(app, store);
  registerSavedViews(app, store);
  registerScanRules(app, store);
  registerSearch(app, store);
  registerText(app, store);
  registerAssets(app, store);
  registerMedia(app, store, thumbs);
  registerFileTypes(app, store);
  registerIndexing(app, store);
  registerHealth(app, store);

  return app;
}
