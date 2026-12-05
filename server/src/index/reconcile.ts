import { isWithin } from '../platform/paths.js';
import { buildContent, buildAssetRoots } from './extract.js';
import { ensureSchema, EXTRACTOR_VERSION, INDEX_EXTRACTOR_VERSION_KEY, INDEX_LAST_RECONCILE_KEY } from '../db/schema.js';
import type { FileSnapshot, IndexSnapshot, WorkSnapshot } from './snapshot.js';
import type { ScanRuleSet } from '../db/types.js';
import type { BuildIndexInput, BuildIndexResult, ContentSnapshot, MetaCache } from './extract.js';
import { Store } from '../db/index.js';
import type { FolderLevel } from '../core/types.js';
import type { ExtType } from '../core/filetypes.js';
function globToRegExp(pattern: string): RegExp {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        out += '.*';
        i++;
      } else out += '[^/]*';
    } else if (ch === '?') out += '[^/]';
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`, 'i');
}

/** 目录/路径 glob：支持 *、**、?；不含 / 的模式匹配任意一段。 */
export function pathIgnored(path: string, globs: string[] | undefined): boolean {
  if (!globs?.length) return false;
  const norm = path.replace(/\\/g, '/');
  const segs = norm.split('/').filter(Boolean);
  for (const raw of globs) {
    const pattern = raw.trim().replace(/\\/g, '/');
    if (!pattern) continue;
    const re = globToRegExp(pattern);
    if (!pattern.includes('/')) {
      if (segs.some((seg) => re.test(seg))) return true;
    } else {
      for (let i = 0; i < segs.length; i++) {
        if (re.test(segs.slice(i).join('/'))) return true;
      }
    }
  }
  return false;
}

export function filterFilesByRules(files: FileSnapshot[], rules: ScanRuleSet | undefined): FileSnapshot[] {
  if (!rules) return files;
  return files.filter(
    (f) => !rules.excludeExts.has(f.ext.toLowerCase()) && !pathIgnored(f.path, rules.ignoreGlobs),
  );
}

/** 在 reconcile 写库前套用扫描规则；抽取阶段仍复用同一份文件/元数据。 */
export function applyScanRules(built: ContentSnapshot, rules: ScanRuleSet | undefined): ContentSnapshot {
  if (!rules) return built;
  const works = built.works
    .filter((w) => !pathIgnored(w.folderPath, rules.ignoreGlobs))
    .map((w) => ({ ...w, files: filterFilesByRules(w.files, rules) }));
  const containers = built.containers
    .filter((c) => !pathIgnored(c.root, rules.ignoreGlobs))
    .map((c) => ({ ...c, files: filterFilesByRules(c.files, rules) }));
  const loose = filterFilesByRules(built.loose, rules);
  return { ...built, works, containers, loose };
}

/**
 * Reconcile：**唯一**允许写索引的地方。
 *
 * 一条作品 = 一次事务：
 * 1. upsert `works`（id 稳定，派生列刷新，manual_* 永不覆盖）；
 * 2. 整组替换该作品的 `assets`；
 * 3. 回写统计列（asset_count / cover_asset_id / total_duration）。
 *
 * 任何一步失败都回滚这一首，不会留下「一半旧一半新」的作品；
 * 调用方（队列）决定重试或记录错误，不做整库回滚。
 */

export interface ReconcileHooks {
  /** 测试/CLI 用的崩溃注入点：资产写完后、统计回写前调用。 */
  afterAssetsInsert?: () => void;
}

export interface ReconcileWorkOptions {
  extractorVersion?: number;
  hooks?: ReconcileHooks;
  now?: () => string;
}

export interface IndexWorkRow {
  id: number;
  work_key: string;
  title: string;
  manual_title: string | null;
  artist: string | null;
  asset_count: number;
  cover_asset_id: number | null;
  total_duration: number | null;
  extractor_version: number;
  updated_at: string | null;
}

export interface IndexAssetRow {
  id: number;
  work_id: number;
  path: string;
  rel_path: string;
  ext: string;
  role: string;
  stem: number;
  master: number;
  version_tag: string | null;
  base_title: string;
  size: number;
  mtime: number;
  sample_rate: number | null;
  bit_depth: number | null;
  bitrate: number | null;
  duration: number | null;
  codec: string | null;
  channels: number | null;
  text_content: string | null;
}

/** 写一首作品（幂等：同样的快照写两次，语义状态一致，作品 id 不变）。 */
export function reconcileWork(store: Store, snapshot: WorkSnapshot, opts: ReconcileWorkOptions = {}): number {
  const db = store.db;
  const version = opts.extractorVersion ?? EXTRACTOR_VERSION;
  const now = (opts.now ?? (() => new Date().toISOString()))();

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO works(work_key, title, extractor_version, updated_at, created_at)
       VALUES(@work_key, @title, @extractor_version, @updated_at, @created_at)
       ON CONFLICT(work_key) DO UPDATE SET
         title = excluded.title,
         extractor_version = excluded.extractor_version,
         updated_at = excluded.updated_at`,
    ).run({
      work_key: snapshot.workKey,
      title: snapshot.title,
      extractor_version: version,
      updated_at: now,
      created_at: now,
    });

    const row = db.prepare('SELECT id FROM works WHERE work_key = ?').get(snapshot.workKey) as { id: number };
    // 手动选过的封面按相对路径认人：重扫会重建 assets，id 不稳定
    const manualCover =
      (db.prepare('SELECT manual_cover_rel_path v FROM works WHERE id = ?').get(row.id) as
        | { v: string | null }
        | undefined)?.v ?? null;
    db.prepare('DELETE FROM assets WHERE work_id = ?').run(row.id);

    const insAsset = db.prepare(
      `INSERT INTO assets(work_id, path, rel_path, ext, role, stem, master, version_tag, base_title,
                                size, mtime, sample_rate, bit_depth, bitrate, duration, codec, channels, text_content)
       VALUES(@work_id, @path, @rel_path, @ext, @role, @stem, @master, @version_tag, @base_title,
              @size, @mtime, @sample_rate, @bit_depth, @bitrate, @duration, @codec, @channels, @text_content)`,
    );

    let firstCoverId: number | null = null;
    let manualCoverId: number | null = null;
    let totalDuration = 0;
    for (const f of snapshot.files) {
      const info = insAsset.run({
        work_id: row.id,
        path: f.path,
        rel_path: f.rel,
        ext: f.ext,
        role: f.role,
        stem: f.stem ? 1 : 0,
        master: f.master ? 1 : 0,
        version_tag: f.versionTag,
        base_title: f.baseTitle,
        size: f.size,
        mtime: f.mtime,
        sample_rate: f.meta?.sampleRate ?? null,
        bit_depth: f.meta?.bitDepth ?? null,
        bitrate: f.meta?.bitrate ?? null,
        duration: f.meta?.duration ?? null,
        codec: f.meta?.codec ?? null,
        channels: f.meta?.channels ?? null,
        text_content: f.textContent,
      });
      const insertedId = Number(info.lastInsertRowid);
      if (firstCoverId === null && f.role === 'cover') firstCoverId = insertedId;
      if (manualCoverId === null && manualCover !== null && (f.rel === manualCover || f.path === manualCover)) {
        manualCoverId = insertedId;
      }
      if (f.meta?.duration) totalDuration += f.meta.duration;
    }
    const coverAssetId = manualCoverId ?? firstCoverId;

    db.prepare('UPDATE works SET asset_count = ?, cover_asset_id = ?, total_duration = ? WHERE id = ?').run(
      snapshot.files.length,
      coverAssetId,
      totalDuration || null,
      row.id,
    );

    opts.hooks?.afterAssetsInsert?.();
    return row.id;
  });

  return tx();
}

/** 删除一首作品（目录消失/超出 scope 时）。返回是否真的删了。 */
export function removeIndexWork(store: Store, workKey: string): boolean {
  const db = store.db;
  const tx = db.transaction(() => {
    const row = db.prepare('SELECT id FROM works WHERE work_key = ?').get(workKey) as { id: number } | undefined;
    if (!row) return false;
    const paths = db.prepare('SELECT path FROM assets WHERE work_id = ?').all(row.id) as { path: string }[];
    deleteAssetTagsForPaths(db, paths.map((p) => p.path));
    db.prepare("DELETE FROM tag_refs WHERE object_type='work' AND object_key = ?").run(workKey);
    db.prepare('DELETE FROM assets WHERE work_id = ?').run(row.id);
    db.prepare('DELETE FROM works WHERE id = ?').run(row.id);
    return true;
  });
  return tx();
}

export function listIndexWorkKeys(store: Store): { id: number; workKey: string }[] {
  const rows = store.db.prepare('SELECT id, work_key FROM works ORDER BY work_key').all() as {
    id: number;
    work_key: string;
  }[];
  return rows.map((r) => ({ id: r.id, workKey: r.work_key }));
}

export function indexWorkCount(store: Store): number {
  const r = store.db.prepare('SELECT COUNT(*) c FROM works').get() as { c: number };
  return r.c;
}

/* ------------------------------------------------------------------ *
 * 资产库：独立资产不写入 works，只写 assets(work_id = NULL, asset_root)
 * ------------------------------------------------------------------ */

export interface AssetRootReconcileInput {
  roots: string[];
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  cache?: MetaCache;
  reparseAudio?: boolean;
  ignored?: Set<string>;
  rules?: ScanRuleSet;
  /** tree scope：只清理这个目录下的资产库，不碰其它库 */
  scopeDir?: string;
}

function deleteAssetTagsForPaths(db: Store['db'], paths: string[]): void {
  if (!paths.length) return;
  const del = db.prepare("DELETE FROM tag_refs WHERE object_type='asset' AND object_key = ?");
  for (const p of paths) del.run(p);
}

/** 整组替换一个资产库目录下的独立资产；资产标签按路径保留。 */
export function reconcileAssetRoot(store: Store, root: string, files: FileSnapshot[]): number {
  const db = store.db;
  const tx = db.transaction(() => {
    const old = db.prepare('SELECT path FROM assets WHERE asset_root = ?').all(root) as { path: string }[];
    const oldPaths = old.map((r) => r.path);
    const nextPaths = new Set(files.map((f) => f.path));
    db.prepare('DELETE FROM assets WHERE asset_root = ?').run(root);

    const ins = db.prepare(
      `INSERT INTO assets(work_id, asset_root, path, rel_path, ext, role, stem, master, version_tag, base_title,
                          size, mtime, sample_rate, bit_depth, bitrate, duration, codec, channels, text_content)
       VALUES(NULL, @asset_root, @path, @rel_path, @ext, @role, @stem, @master, @version_tag, @base_title,
              @size, @mtime, @sample_rate, @bit_depth, @bitrate, @duration, @codec, @channels, @text_content)`,
    );
    for (const f of files) {
      ins.run({
        asset_root: root,
        path: f.path,
        rel_path: f.rel,
        ext: f.ext,
        role: f.role,
        stem: f.stem ? 1 : 0,
        master: f.master ? 1 : 0,
        version_tag: f.versionTag,
        base_title: f.baseTitle,
        size: f.size,
        mtime: f.mtime,
        sample_rate: f.meta?.sampleRate ?? null,
        bit_depth: f.meta?.bitDepth ?? null,
        bitrate: f.meta?.bitrate ?? null,
        duration: f.meta?.duration ?? null,
        codec: f.meta?.codec ?? null,
        channels: f.meta?.channels ?? null,
        text_content: f.textContent,
      });
    }
    deleteAssetTagsForPaths(
      db,
      oldPaths.filter((p) => !nextPaths.has(p)),
    );
    return files.length;
  });
  return tx();
}

/** 删除一个资产库目录的独立资产（取消标记/目录消失）。 */
export function removeAssetRoot(store: Store, root: string): number {
  const db = store.db;
  const tx = db.transaction(() => {
    const paths = db.prepare('SELECT path FROM assets WHERE asset_root = ?').all(root) as { path: string }[];
    deleteAssetTagsForPaths(
      db,
      paths.map((p) => p.path),
    );
    const info = db.prepare('DELETE FROM assets WHERE asset_root = ?').run(root);
    return Number(info.changes);
  });
  return tx();
}

/** 整组替换零散资产（work_id/asset_root 都为空）；标签按路径保留。 */
function reconcileLoose(store: Store, files: FileSnapshot[], protectedRoots: string[], scopeDir?: string): number {
  const db = store.db;
  const tx = db.transaction(() => {
    const old = db.prepare('SELECT path FROM assets WHERE work_id IS NULL AND asset_root IS NULL').all() as {
      path: string;
    }[];
    const next = new Set(files.map((f) => f.path));
    const protectedSet = new Set(
      old.map((r) => r.path).filter((p) => protectedRoots.some((root) => isWithin(p, root))),
    );
    for (const r of old) {
      if (scopeDir && !isWithin(r.path, scopeDir)) continue;
      if (protectedSet.has(r.path)) continue;
      if (!next.has(r.path)) {
        db.prepare("DELETE FROM tag_refs WHERE object_type='asset' AND object_key=?").run(r.path);
      }
      db.prepare('DELETE FROM assets WHERE work_id IS NULL AND asset_root IS NULL AND path=?').run(r.path);
    }
    const ins = db.prepare(
      `INSERT INTO assets(work_id, asset_root, path, rel_path, ext, role, stem, master, version_tag, base_title,
                          size, mtime, sample_rate, bit_depth, bitrate, duration, codec, channels, text_content)
       VALUES(NULL, NULL, @path, @rel_path, @ext, @role, @stem, @master, @version_tag, @base_title,
              @size, @mtime, @sample_rate, @bit_depth, @bitrate, @duration, @codec, @channels, @text_content)`,
    );
    for (const f of files) {
      ins.run({
        path: f.path,
        rel_path: f.rel,
        ext: f.ext,
        role: f.role,
        stem: f.stem ? 1 : 0,
        master: f.master ? 1 : 0,
        version_tag: f.versionTag,
        base_title: f.baseTitle,
        size: f.size,
        mtime: f.mtime,
        sample_rate: f.meta?.sampleRate ?? null,
        bit_depth: f.meta?.bitDepth ?? null,
        bitrate: f.meta?.bitrate ?? null,
        duration: f.meta?.duration ?? null,
        codec: f.meta?.codec ?? null,
        channels: f.meta?.channels ?? null,
        text_content: f.textContent,
      });
    }
    return files.length;
  });
  return tx();
}

/** 清理指向已不存在的作品/资产的引用。 */
export function cleanupOrphanTagRefs(store: Store): number {
  const db = store.db;
  const tx = db.transaction(() => {
    const works = db
      .prepare("DELETE FROM tag_refs WHERE object_type='work' AND object_key NOT IN (SELECT work_key FROM works)")
      .run().changes;
    const assets = db
      .prepare("DELETE FROM tag_refs WHERE object_type='asset' AND object_key NOT IN (SELECT path FROM assets)")
      .run().changes;
    const containers = db
      .prepare(
        "DELETE FROM tag_refs WHERE object_type='container' AND object_key NOT IN (SELECT path FROM folders WHERE level='container')",
      )
      .run().changes;
    return Number(works) + Number(assets) + Number(containers);
  });
  return tx();
}

export async function reconcileAssetRoots(
  store: Store,
  input: AssetRootReconcileInput,
): Promise<{ roots: number; removed: number; errors: { path: string; message: string }[] }> {
  ensureSchema(store.db);
  const built = await buildAssetRoots({
    roots: input.roots,
    levels: input.levels,
    types: input.types,
    cache: input.cache,
    reparseAudio: input.reparseAudio,
    ignored: input.ignored,
  });
  for (const root of built.roots) {
    if (pathIgnored(root.root, input.rules?.ignoreGlobs)) continue;
    reconcileAssetRoot(store, root.root, filterFilesByRules(root.files, input.rules));
  }

  // 只清理「已经不再标为资产库」的根；盘符离线/读取失败时标记还在，旧数据保留。
  const marked = new Set(
    (
      store.db.prepare("SELECT path FROM folders WHERE level='container'").all() as { path: string }[]
    )
      .map((r) => r.path)
      .filter((path) => !pathIgnored(path, input.rules?.ignoreGlobs)),
  );
  const existing = store.db
    .prepare("SELECT DISTINCT asset_root FROM assets WHERE work_id IS NULL AND asset_root IS NOT NULL")
    .all() as { asset_root: string }[];
  let removed = 0;
  for (const { asset_root } of existing) {
    if (marked.has(asset_root)) continue;
    if (input.scopeDir && !isWithin(asset_root, input.scopeDir)) continue;
    removed += removeAssetRoot(store, asset_root);
  }
  return { roots: built.roots.length, removed, errors: built.errors };
}

/* ------------------------------------------------------------------ *
 * 全量：用于「手动重建索引」与 oracle 验收
 * ------------------------------------------------------------------ */

export interface ReconcileAllInput extends BuildIndexInput {
  extractorVersion?: number;
  hooks?: ReconcileHooks;
  rules?: ScanRuleSet;
  /** 每写完一首回调一次（调度器用于进度）。 */
  onWork?: (snapshot: WorkSnapshot, done: number, total: number) => void;
}

export interface ReconcileAllResult extends BuildIndexResult {
  removed: number;
}

export async function reconcileAll(store: Store, input: ReconcileAllInput): Promise<ReconcileAllResult> {
  ensureSchema(store.db);
  const version = input.extractorVersion ?? EXTRACTOR_VERSION;
  const built = applyScanRules(await buildContent(input), input.rules);

  for (let i = 0; i < built.works.length; i++) {
    const snapshot = built.works[i];
    reconcileWork(store, snapshot, { extractorVersion: version, hooks: input.hooks });
    input.onWork?.(snapshot, i + 1, built.works.length);
  }

  // 读不到某个 root 时不清理它下面的数据：宁可留旧数据，也不能因为盘掉线把索引清空。
  const failedRoots = input.roots.filter((root) => built.discovery.errors.some((e) => isWithin(e.path, root)));
  const seenWorks = new Set(built.works.map((w) => w.workKey));
  let removed = 0;
  for (const { workKey } of listIndexWorkKeys(store)) {
    if (seenWorks.has(workKey)) continue;
    if (input.scopeDir && !isWithin(workKey, input.scopeDir)) continue;
    if (failedRoots.some((root) => isWithin(workKey, root))) continue;
    if (removeIndexWork(store, workKey)) removed++;
  }

  for (const container of built.containers) {
    reconcileAssetRoot(store, container.root, container.files);
  }
  const seenContainers = new Set(built.containers.map((c) => c.root));
  const existingContainers = store.db
    .prepare("SELECT DISTINCT asset_root FROM assets WHERE work_id IS NULL AND asset_root IS NOT NULL")
    .all() as { asset_root: string }[];
  for (const { asset_root } of existingContainers) {
    if (seenContainers.has(asset_root)) continue;
    if (input.scopeDir && !isWithin(asset_root, input.scopeDir)) continue;
    if (failedRoots.some((root) => isWithin(asset_root, root))) continue;
    removeAssetRoot(store, asset_root);
  }

  reconcileLoose(store, built.loose, failedRoots, input.scopeDir);
  cleanupOrphanTagRefs(store);

  store.setMeta(INDEX_EXTRACTOR_VERSION_KEY, String(version));
  const stamp = new Date().toISOString();
  store.setMeta(INDEX_LAST_RECONCILE_KEY, stamp);
  store.setMeta('last_scan', stamp);
  return { works: built.works, discovery: built.discovery, enrich: built.enrich, removed };
}

/* ------------------------------------------------------------------ *
 * 子树：用于「标记分类/根目录」触发的热路径
 * ------------------------------------------------------------------ */

export interface ReconcileTreeInput {
  dir: string;
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  cache?: MetaCache;
  reparseAudio?: boolean;
  ignored?: Set<string>;
  rules?: ScanRuleSet;
  extractorVersion?: number;
  hooks?: ReconcileHooks;
  onWork?: (snapshot: WorkSnapshot, done: number, total: number) => void;
}

export interface ReconcileTreeResult extends BuildIndexResult {
  removed: number;
}

/**
 * 子树对账：只重建 `dir` 下的作品/容器/零散；`all/roots` 才整库。
 */
export async function reconcileTree(store: Store, input: ReconcileTreeInput): Promise<ReconcileTreeResult> {
  // 子树如果落在某个作品/容器内部，直接重建它的归属边界：
  // 否则子目录里的文件会被误当成零散资产。
  const owners = Object.entries(input.levels)
    .filter(([, level]) => level === 'work' || level === 'container')
    .map(([path]) => path)
    .filter((path) => isWithin(input.dir, path))
    .sort((a, b) => b.length - a.length);
  const dir = owners[0] ?? input.dir;
  return await reconcileAll(store, {
    roots: store.rootsFromFolders(),
    levels: input.levels,
    types: input.types,
    cache: input.cache,
    reparseAudio: input.reparseAudio,
    ignored: input.ignored,
    rules: input.rules,
    scopeDir: dir,
    extractorVersion: input.extractorVersion,
    hooks: input.hooks,
    onWork: input.onWork,
  });
}

/* ------------------------------------------------------------------ *
 * 读回：把 index_* 表还原成快照（测试、差分、未来的只读 API 共用）
 * ------------------------------------------------------------------ */

function fileSnapshotFromRow(row: IndexAssetRow): FileSnapshot {
  const hasMeta =
    row.duration != null ||
    row.sample_rate != null ||
    row.bit_depth != null ||
    row.bitrate != null ||
    row.codec != null ||
    row.channels != null;
  return {
    path: row.path,
    rel: row.rel_path,
    ext: row.ext,
    role: row.role as FileSnapshot['role'],
    stem: row.stem === 1,
    master: row.master === 1,
    versionTag: row.version_tag,
    baseTitle: row.base_title,
    size: row.size,
    mtime: row.mtime,
    meta: hasMeta
      ? {
          duration: row.duration ?? undefined,
          sampleRate: row.sample_rate ?? undefined,
          bitDepth: row.bit_depth ?? undefined,
          bitrate: row.bitrate ?? undefined,
          codec: row.codec ?? undefined,
          channels: row.channels ?? undefined,
        }
      : null,
    textContent: row.text_content,
  };
}

export function indexSnapshotFromIndex(store: Store): IndexSnapshot {
  const works = store.db.prepare('SELECT * FROM works ORDER BY work_key').all() as IndexWorkRow[];
  const assets = store.db.prepare('SELECT * FROM assets ORDER BY path').all() as IndexAssetRow[];

  const byWork = new Map<number, IndexAssetRow[]>();
  for (const a of assets) {
    const list = byWork.get(a.work_id);
    if (list) list.push(a);
    else byWork.set(a.work_id, [a]);
  }

  return {
    works: works.map((w) => ({
      folderPath: w.work_key,
      workKey: w.work_key,
      title: w.title,
      files: (byWork.get(w.id) ?? []).map(fileSnapshotFromRow),
    })),
  };
}

/** 从 assets 读出音频元数据缓存，热路径上复用（不重读文件头）。 */
export function metaCacheFromIndex(store: Store): MetaCache {
  const rows = store.db
    .prepare(
      `SELECT path, size, mtime, sample_rate, bit_depth, bitrate, duration, codec, channels
         FROM assets WHERE role = 'audio'`,
    )
    .all() as {
    path: string;
    size: number;
    mtime: number;
    sample_rate: number | null;
    bit_depth: number | null;
    bitrate: number | null;
    duration: number | null;
    codec: string | null;
    channels: number | null;
  }[];

  const cache: MetaCache = new Map();
  for (const r of rows) {
    const hasMeta =
      r.duration != null || r.sample_rate != null || r.bit_depth != null || r.bitrate != null || r.codec != null || r.channels != null;
    if (!hasMeta) continue;
    cache.set(r.path, {
      size: r.size,
      mtime: r.mtime,
      meta: {
        duration: r.duration ?? undefined,
        sampleRate: r.sample_rate ?? undefined,
        bitDepth: r.bit_depth ?? undefined,
        bitrate: r.bitrate ?? undefined,
        codec: r.codec ?? undefined,
        channels: r.channels ?? undefined,
      },
    });
  }
  return cache;
}
