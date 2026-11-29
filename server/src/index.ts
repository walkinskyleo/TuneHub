import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { loadConfig, resolveDbPath, WORKSPACE_ROOT } from './core/config.js';
import { Store } from './core/db.js';
import { libraryRoots } from './core/roots.js';
import { runStartup } from './core/tasks.js';
import { registerAssets } from './modules/assets.js';
import { registerLibrary } from './modules/library.js';
import { registerMedia } from './modules/media.js';
import { registerSearch } from './modules/search.js';
import { registerFs } from './modules/fs.js';
import { registerFileTypes } from './modules/filetypes.js';
import { registerHierarchy } from './modules/hierarchy.js';
import { registerSystem } from './modules/system.js';
import { registerTasks } from './modules/tasks.js';
import { registerText } from './modules/text.js';

const cfg = loadConfig();
const store = new Store(resolveDbPath(cfg.dbPath));
store.seedExtTypes();
const app = Fastify({ logger: { level: 'warn' } });

await app.register(cors, { origin: true });

const dist = join(WORKSPACE_ROOT, 'web', 'dist');
if (existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist, prefix: '/' });
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/media')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'not found' });
  });
}

// 模块注册表：新增功能 = 新增一个 registerXxx 并在此登记，不改动既有模块。
registerSystem(app, store, cfg);
registerTasks(app, store, cfg);
registerHierarchy(app, store);
registerFs(app, store);
registerLibrary(app, store);
registerSearch(app, store);
registerText(app, store);
registerAssets(app, store);
registerMedia(app, store);
registerFileTypes(app, store);

await app.listen({ port: cfg.port, host: '127.0.0.1' });
const roots = libraryRoots(store);
console.log(`✅ 曲匣 TuneBox 已启动: http://127.0.0.1:${cfg.port}`);
console.log(`   一首歌，一只匣，母带歌词封面都回家`);
console.log(`   资料库: ${roots.length ? roots.join(' | ') : '（未设置，去「文件夹」页标记根目录）'}`);
console.log(`   数据库:   ${resolveDbPath(cfg.dbPath)}`);

// 启动检测流程：端口起来之后执行，失败也不影响服务可用。
try {
  const report = await runStartup({ store, cfg, roots });
  const attention = report.results.filter((r) => r.severity === 'warn' || r.severity === 'error');
  console.log(`   启动检测: ${report.results.length} 项任务，${attention.length} 项需关注`);
  for (const r of report.results) {
    const mark = r.severity === 'error' ? '✗' : r.severity === 'warn' ? '!' : '·';
    console.log(`     ${mark} ${r.name} — ${r.summary}`);
  }
  if (report.scan) {
    console.log(
      `   自动增量扫描: 作品 ${report.scan.works} · 变更 ${report.scan.changed} · 移除 ${report.scan.removed} · 复用 ${report.scan.reused} · ${report.scan.durationMs}ms`,
    );
  }
} catch (e) {
  console.error('   启动检测失败:', (e as Error).message);
}
