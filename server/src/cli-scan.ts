import { loadConfig, resolveDbPath } from './core/config.js';
import { Store } from './core/db.js';
import { scanAndIndexByTags } from './core/indexer.js';

const cfg = loadConfig();
const store = new Store(resolveDbPath(cfg.dbPath));
store.seedRoots(cfg.roots);
store.seedExtTypes();

// 与 /api/scan（full）一致：按「层级标记」扫描，而不是旧的启发式聚合
const marked = store.rootsFromFolders();
const roots = marked.length ? marked : cfg.roots;

console.log(`资料库: ${roots.join(' | ')}`);

scanAndIndexByTags(store, roots, store.folderMap())
  .then((r) => {
    console.log(JSON.stringify(r, null, 2));
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
