import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { loadConfig, DATA_ROOT, resolveDbPath, WORKSPACE_ROOT } from './core/config.js';
import { registerPlugins } from './core/plugins.js';
import { Store } from './core/db.js';
import { Prewarmer } from './core/prewarm.js';
import { libraryRoots } from './core/roots.js';
import { runStartup } from './core/tasks.js';
import { ThumbCache } from './core/thumbs.js';
import { startIndexEngine } from './core/engine.js';
import { registerAssets } from './modules/assets.js';
import { registerAudio } from './modules/audio.js';
import { registerFileTypes } from './modules/filetypes.js';
import { registerIndex } from './modules/index.js';
import { registerLibrary } from './modules/library.js';
import { registerMedia } from './modules/media.js';
import { registerSearch } from './modules/search.js';
import { registerFs } from './modules/fs.js';
import { registerHierarchy } from './modules/hierarchy.js';
import { registerSystem } from './modules/system.js';
import { registerTags } from './modules/tags.js';
import { registerTasks } from './modules/tasks.js';
import { registerText } from './modules/text.js';

const cfg = loadConfig();
const store = new Store(resolveDbPath(cfg.dbPath));
store.seedExtTypes();
const app = Fastify({ logger: { level: 'warn' } });

await app.register(cors, { origin: true });

const dist = join(WORKSPACE_ROOT, 'web', 'dist');
if (existsSync(dist)) {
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

// 模块注册表：新增功能 = 新增一个 registerXxx 并在此登记，不改动既有模块。
// 缩略图缓存只造一份：media 的按需生成与预热任务共用它，才有同一个并发闸门。
const thumbs = new ThumbCache(join(resolveDbPath(cfg.dbPath), '..', 'thumbs'));
// 启动时回收一次：源图换过/删掉的旧缩略图只能靠这里清，否则目录只增不减
try {
  const swept = thumbs.sweep();
  if (swept.removed) {
    console.log(`[thumbs] 清理 ${swept.removed} 张旧缓存，保留 ${swept.kept} 张 / ${Math.round(swept.bytes / 1048576)}MB`);
  }
} catch (e) {
  console.warn('[thumbs] 清理失败（不影响使用）:', e);
}
const prewarm = new Prewarmer(store, thumbs);

registerSystem(app, store, cfg, prewarm);
registerTasks(app, store, cfg, prewarm);
registerHierarchy(app, store);
registerFs(app, store);
registerLibrary(app, store);
registerAudio(app, store);
registerTags(app, store);
registerSearch(app, store);
registerText(app, store);
registerAssets(app, store);
registerMedia(app, store, thumbs);
registerFileTypes(app, store);
registerIndex(app, store);

// 插件：发现 plugins/<id>/plugin.json，托管 UI、挂载 /api/plugins/<id>，并暴露列表与启停接口。
// 单个插件出错只会记录在自己的 error 里，不影响主服务启动。
const plugins = await registerPlugins(app, {
  pluginsDir: join(WORKSPACE_ROOT, 'plugins'),
  dataRoot: DATA_ROOT,
});

await app.listen({ port: cfg.port, host: '127.0.0.1' });
const roots = libraryRoots(store);
console.log(`✅ 曲径 TuneHub 已启动: http://127.0.0.1:${cfg.port}`);
console.log(`   曲径通幽，好歌归家`);
console.log(`   资料库: ${roots.length ? roots.join(' | ') : '（未设置，去「文件夹」页标记根目录）'}`);
console.log(`   数据库:   ${resolveDbPath(cfg.dbPath)}`);
console.log(`   插件:     ${plugins.list().filter((p) => p.enabled).length} 个启用`);

// 索引引擎：唯一写者。先完成首次对账，再跑启动检测（否则会把「还没写完」误报成新增/消失）。
const engine = startIndexEngine(store);
console.log(`   索引引擎: new（GET /api/index/status 查看进度与冲突）`);

// 启动检测流程：端口起来之后执行，失败也不影响服务可用。
try {
  await engine.ready();
  const report = await runStartup({ store, cfg, roots });
  const attention = report.results.filter((r) => r.severity === 'warn' || r.severity === 'error');
  console.log(`   启动检测: ${report.results.length} 项任务，${attention.length} 项需关注`);
  for (const r of report.results) {
    const mark = r.severity === 'error' ? '✗' : r.severity === 'warn' ? '!' : '·';
    console.log(`     ${mark} ${r.name} — ${r.summary}`);
  }
} catch (e) {
  console.error('   启动检测失败:', (e as Error).message);
}

// 缩略图预热：延后 3 秒，先让首屏交互跑完；之后是纯后台活，用户一滚动就让路。
if (cfg.startup.prewarm !== false) {
  setTimeout(() => {
    const st = prewarm.start();
    console.log(`   缩略图预热: 后台开始（${st.total} 张图片素材，128/384 两档）`);
  }, 3000);
}
