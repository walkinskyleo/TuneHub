import { join } from 'node:path';
import { createApp } from './app.js';
import { DATA_ROOT, WORKSPACE_ROOT, loadConfig, resolveDbPath } from './platform/config.js';
import { Store } from './db/index.js';
import { startIndexEngine } from './index/index.js';
import { registerPlugins } from './plugins/host.js';
import { Prewarmer } from './jobs/prewarm.js';
import { libraryRoots } from './platform/paths.js';
import { runStartup } from './jobs/tasks.js';
import { ThumbCache } from './platform/thumbs.js';
/**
 * 进程入口：只负责生命周期——读配置、开库、组装（createApp）、监听、信号收尾。
 * 具体的路由与静态托管都在 app.ts 里，测试可以直接用 createApp + inject。
 */
const cfg = loadConfig();
const dbFile = resolveDbPath(cfg.dbPath);
const store = new Store(dbFile);
store.seedExtTypes();

// 缩略图缓存只造一份：media 的按需生成与预热任务共用它，才有同一个并发闸门。
const thumbs = new ThumbCache(join(dbFile, '..', 'thumbs'));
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
const app = await createApp({
  store,
  config: cfg,
  thumbs,
  prewarm,
  staticDir: join(WORKSPACE_ROOT, 'web', 'dist'),
});

// 插件：发现 plugins/<id>/plugin.json，托管 UI、挂载 /api/plugins/<id>，并暴露列表与启停接口。
// 单个插件出错只会记录在自己的 error 里，不影响主服务启动。
const plugins = await registerPlugins(app, {
  pluginsDir: join(WORKSPACE_ROOT, 'plugins'),
  dataRoot: DATA_ROOT,
});

let engine: ReturnType<typeof startIndexEngine> | null = null;
let closing = false;

/** 收尾：先停止接收请求，再停索引/预热，最后关库（WAL 在这里落盘） */
async function shutdown(reason: string, code = 0) {
  if (closing) return;
  closing = true;
  console.log(`\n[server] 收到 ${reason}，正在退出…`);
  const force = setTimeout(() => {
    console.error('[server] 退出超时，强制结束');
    process.exit(code || 1);
  }, 3000);
  try {
    await app.close();
    engine?.stop();
    await prewarm.stop().catch(() => undefined);
    try {
      store.db.close();
    } catch {
      /* 已经关过 */
    }
  } catch (e) {
    console.error('[server] 退出时出错:', e instanceof Error ? e.message : e);
    code = code || 1;
  }
  clearTimeout(force);
  process.exit(code);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ port: cfg.port, host: '127.0.0.1' });
const roots = libraryRoots(store);
console.log(`✅ 曲径 TuneHub 已启动: http://127.0.0.1:${cfg.port}`);
console.log(`   曲径通幽，好歌归家`);
console.log(`   资料库: ${roots.length ? roots.join(' | ') : '（未设置，去「文件夹」页标记根目录）'}`);
console.log(`   数据库:   ${dbFile}`);
console.log(`   插件:     ${plugins.list().filter((p) => p.enabled).length} 个启用`);

// 索引引擎：唯一写者。先完成首次对账，再跑启动检测（否则会把「还没写完」误报成新增/消失）。
engine = startIndexEngine(store);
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
    if (closing) return;
    const st = prewarm.start();
    console.log(`   缩略图预热: 后台开始（${st.total} 张图片资产，128/384 两档）`);
  }, 3000);
}
