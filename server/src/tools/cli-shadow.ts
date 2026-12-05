import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { loadConfig, resolveDbPath } from '../platform/config.js';
import { Store } from '../db/index.js';
import { indexSnapshotFromIndex, metaCacheFromIndex, reconcileAll } from '../index/reconcile.js';
import { buildOracle, formatOracleSummary } from '../index/oracle.js';
import { diffIndexes, formatDiff } from '../index/snapshot.js';
import { EXTRACTOR_VERSION } from '../db/schema.js';
/**
 * 影子对账：在数据库副本上跑一次「全量 reconcile」，再把结果和 oracle 比对。
 * 用于验证写路径本身没有引入偏差，且不受当前线上库状态影响。
 * 用法：pnpm shadow            复制到临时目录跑（不动原库）
 *       pnpm shadow --in-place  直接对原库跑（会改原库，跑之前请自行备份）
 */
const cfg = loadConfig();
const dbPath = resolveDbPath(cfg.dbPath);
const inPlace = process.argv.includes('--in-place');

let tempDir: string | null = null;
let workingPath = dbPath;
if (!inPlace) {
  if (!existsSync(dbPath)) {
    console.error(`找不到数据库: ${dbPath}`);
    process.exit(2);
  }
  tempDir = mkdtempSync(join(tmpdir(), 'tunehub-shadow-'));
  workingPath = join(tempDir, 'snapshot.db');
  const src = new Database(dbPath, { readonly: true });
  try {
    src.prepare('VACUUM INTO ?').run(workingPath);
  } finally {
    src.close();
  }
  // VACUUM INTO 已包含 WAL 里已提交的内容，无需再复制 -wal/-shm。
  console.log(`副本: ${workingPath}（来源 ${dbPath}）`);
} else {
  console.log(`原库: ${workingPath}（--in-place，会修改原库）`);
}

const store = new Store(workingPath);
try {
  const roots = store.rootsFromFolders();
  if (roots.length === 0) {
    console.error('没有任何被标记的资料库。');
    process.exitCode = 2;
  } else {
    const levels = store.folderMap();
    const types = store.extTypeMap();
    const cache = metaCacheFromIndex(store);
    const t0 = Date.now();
    const result = await reconcileAll(store, { roots, levels, types, cache, extractorVersion: EXTRACTOR_VERSION, ignored: store.ignoredFolders() });
    const elapsed = Date.now() - t0;
    const stats = store.stats();
    const files = result.works.reduce((n, w) => n + w.files.length, 0);
    console.log(
      `reconcile: works=${result.works.length} files=${files} removed=${result.removed} errors=${result.discovery.errors.length} conflicts=${result.discovery.conflicts.length} ${elapsed}ms`,
    );

    const actual = indexSnapshotFromIndex(store);
    const oracle = await buildOracle({ roots, levels, types, cache: metaCacheFromIndex(store), ignored: store.ignoredFolders() });
    const expected = oracle.index;
    const diff = diffIndexes(expected, actual);
    const actualFiles = actual.works.reduce((n, w) => n + w.files.length, 0);
    const expectedFiles = expected.works.reduce((n, w) => n + w.files.length, 0);
    console.log(`索引 vs oracle: works ${actual.works.length} / ${expected.works.length} · files ${actualFiles} / ${expectedFiles}`);
    console.log(formatDiff(diff));
    console.log(formatOracleSummary(oracle));

    if (result.discovery.conflicts.length > 0) {
      console.log(`\n嵌套作品 ${result.discovery.conflicts.length} 处（受支持）：`);
      for (const c of result.discovery.conflicts.slice(0, 20)) console.log(`  ${c.outer} ← 内层 ${c.inner}`);
      if (result.discovery.conflicts.length > 20) console.log(`  … 共 ${result.discovery.conflicts.length} 处`);
    }

    const rowsOk = stats.assets === expectedFiles;
    console.log(`\n统计: works=${stats.works} assets=${stats.assets} textAssets=${stats.textAssets} 行数与 oracle 一致=${rowsOk}`);
    if (!diff.equality || !rowsOk) process.exitCode = 1;
  }
} finally {
  store.db.close();
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
}
