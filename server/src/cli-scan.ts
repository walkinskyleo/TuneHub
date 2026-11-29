import { loadConfig, resolveDbPath } from './core/config.js';
import { Store } from './core/db.js';
import { scanAndIndexByTags } from './core/indexer.js';
import { libraryRoots } from './core/roots.js';

const cfg = loadConfig();
const store = new Store(resolveDbPath(cfg.dbPath));
store.seedExtTypes();

// 与 /api/scan（full）一致：只扫 folders 里标记为 root 的资料库
const roots = libraryRoots(store);
if (!roots.length) {
  console.error('没有资料库：先在应用里「文件夹」页标记根目录，或直接操作 folders 表');
  process.exit(1);
}

console.log(`资料库: ${roots.join(' | ')}`);

scanAndIndexByTags(store, roots, store.folderMap())
  .then((r) => {
    console.log(JSON.stringify(r, null, 2));
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
