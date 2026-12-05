import { loadConfig, resolveDbPath } from '../platform/config.js';
import { Store } from '../db/index.js';
import { libraryRoots } from '../platform/paths.js';
import { buildOracle, formatOracleSummary, indexFromStore } from '../index/oracle.js';
import { diffIndexes, formatDiff } from '../index/snapshot.js';
/**
 * 基线比对：数据库里「现在认为的样子」 vs 磁盘「实际的样子」。
 *
 * 它只读不写，用来回答两个问题：
 * 1. 现库有没有陈旧 / 错漏（P3 的数据修复依据）；
 * 2. 新抽取层与旧内核在真实资料库上是否等价（P0 的验收项）。
 *
 * 默认复用库内音频元数据（按 path+size+mtime），避免为了比对重读 13GB 母带；
 * `--fresh` 强制全部重读，用于怀疑元数据本身已过期时。
 */

const fresh = process.argv.includes('--fresh');
const cfg = loadConfig();
const store = new Store(resolveDbPath(cfg.dbPath));
store.seedExtTypes();

try {
  const roots = libraryRoots(store);
  if (!roots.length) {
    console.error('没有资料库根目录（folders 里没有 level=root 的标记）');
    process.exit(2);
  }
  const levels = store.folderMap();

  const oracle = await buildOracle({
    roots,
    levels,
    types: store.extTypeMap(),
    cache: fresh ? undefined : store.audioMetaByPath(),
    reparseAudio: fresh,
    ignored: store.ignoredFolders(),
  });
  const legacy = indexFromStore(store);
  const diff = diffIndexes(oracle.index, legacy);

  console.log(`资料库: ${roots.join(' | ')}`);
  console.log(`oracle: ${formatOracleSummary(oracle)}`);
  console.log(`模式: ${fresh ? '重读所有文件' : '复用库内元数据'}`);
  if (oracle.discovery.conflicts.length) {
    console.log(`\n嵌套 song 标记冲突 ${oracle.discovery.conflicts.length} 处（外层生效、内层被忽略）:`);
    for (const c of oracle.discovery.conflicts.slice(0, 20)) console.log(`  ! ${c.inner}\n    -> 已包含在 ${c.outer}`);
  }
  const errors = [...oracle.discovery.errors];
  if (errors.length) {
    console.log(`\n读取失败 ${errors.length} 处:`);
    for (const e of errors.slice(0, 20)) console.log(`  x ${e.path}: ${e.message}`);
  }
  console.log(`\n${formatDiff(diff)}`);
  process.exitCode = diff.equality ? 0 : 1;
} finally {
  store.db.close();
}
