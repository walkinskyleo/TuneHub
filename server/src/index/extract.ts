import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { classifyRole, getExt, isMaster, isStem } from '../core/classify.js';
import { readAudioMeta } from '../core/meta.js';
import { normalizeTitle } from '../core/normalize.js';
import { concurrencyFromEnv, mapLimit } from '../platform/pool.js';
import { isWithin } from '../platform/paths.js';
import type { ExtType } from '../core/filetypes.js';
import type { AudioMeta, FolderLevel } from '../core/types.js';
import type { FileSnapshot, WorkSnapshot } from './snapshot.js';
/** 遍历时无视的目录名（工具缓存、回收站、版本库）。 */
export const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.data',
  '.acl-out',
  '$recycle.bin',
  'system volume information',
  // 整理功能的回收站：里面的东西已经被删掉，不能再当资产索引
  '.tunethub-trash',
  // 旧版 MusicianManager 的回收站目录名；保留跳过，避免把历史回收站内容当资产
  '.mm-trash',
]);
export const SKIP_FILES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);
/** 没有 ext_types 表时用的内置忽略扩展名（DAW 缓存）。 */
export const SKIP_EXT = new Set([
  '.peak',
  '.pkf',
  '.reapeaks',
  '.asd',
  '.pk',
  '.studioonemacro',
  '.studioonepackage',
  '.preset',
]);

/** 传了 ext_types 就按表的 enabled 判断是否忽略，否则用内置 SKIP_EXT */
export function skipExt(types: Map<string, ExtType> | undefined, ext: string): boolean {
  if (types) return types.get(ext)?.enabled === 0;
  return SKIP_EXT.has(ext);
}

/**
 * 新的「抽取层」：只读磁盘、只吐快照，不碰数据库。
 *
 * 与旧的 `core/hierarchy.ts` 共享同一套忽略规则 / 分类规则 / 命名规则；
 * 区别在于语义更明确：
 * - 扫描范围由 `roots + levels` 决定，`song` 目录是**作品边界**，遇到即停；
 * - 嵌套的 song 标记会作为冲突报出来，不再静默并进外层作品；
 * - 读不到的目录记录为错误，而不是当成「空目录」悄悄吞掉。
 */

const TEXT_ROLES = new Set(['lyric', 'note']);
const TEXT_MAX_BYTES = 2_000_000;
const TEXT_MAX_CHARS = 200_000;

/* 与 core/hierarchy.ts、core/indexer.ts 使用同一组环境变量名，保证调参行为一致。 */
const STAT_CONCURRENCY = concurrencyFromEnv('TH_STAT_CONCURRENCY', 16, 'MM_STAT_CONCURRENCY');
const DIR_CONCURRENCY = concurrencyFromEnv('TH_DIR_CONCURRENCY', 4, 'MM_DIR_CONCURRENCY');
const META_CONCURRENCY = concurrencyFromEnv('TH_META_CONCURRENCY', 6, 'MM_META_CONCURRENCY');
const TEXT_CONCURRENCY = concurrencyFromEnv('TH_TEXT_CONCURRENCY', 8, 'MM_TEXT_CONCURRENCY');
const WORK_CONCURRENCY = concurrencyFromEnv('TH_WORK_CONCURRENCY', 8);

export interface DiscoveryWork {
  dir: string;
}

export interface NestedConflict {
  /** 外层作品/容器目录 */
  outer: string;
  /** 内层作品/容器目录（非法嵌套） */
  inner: string;
}

export interface DiscoveryIssue {
  path: string;
  message: string;
}

export interface DiscoveryResult {
  works: DiscoveryWork[];
  containers: string[];
  conflicts: NestedConflict[];
  errors: DiscoveryIssue[];
  dirs: number;
}

export interface MetaCacheEntry {
  size: number;
  mtime: number;
  meta: AudioMeta;
}

/** path → 上次抽取结果；reconcile 用它跳过没变过的音频与文本。 */
export type MetaCache = Map<string, MetaCacheEntry>;

export interface EnrichStats {
  audioParsed: number;
  audioReused: number;
  textIndexed: number;
  errors: number;
}

export interface BuildIndexInput {
  roots: string[];
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  /** 复用库内元数据（按 path+size+mtime 命中） */
  cache?: MetaCache;
  /** 强制重新解析音频元数据 */
  reparseAudio?: boolean;
  /** 忽略索引的目录（其子树不进入扫描） */
  ignored?: Set<string>;
  /** 只重建这个子树；不传则整库 */
  scopeDir?: string;
}

export interface BuildIndexResult {
  works: WorkSnapshot[];
  discovery: DiscoveryResult;
  enrich: EnrichStats;
}

/* ------------------------------------------------------------------ *
 * 发现：按标记找出「作品目录」和「容器目录」
 * ------------------------------------------------------------------ */

export async function discoverWorkDirs(
  roots: string[],
  levelsIn: Record<string, FolderLevel>,
  types?: Map<string, ExtType>,
  opts: { ignored?: Set<string>; scopeDir?: string } = {},
): Promise<DiscoveryResult> {
  const levels: Record<string, FolderLevel> = { ...levelsIn };
  for (const r of roots) levels[r] = 'root';

  const ctx = {
    levels,
    types,
    ignored: opts.ignored,
    works: [] as DiscoveryWork[],
    containers: [] as string[],
    errors: [] as DiscoveryIssue[],
    dirs: 0,
  };

  if (opts.scopeDir) {
    const scope = opts.scopeDir;
    await walk(ctx, scope, levels[scope] === 'root');
  } else {
    for (const root of roots) {
      await walk(ctx, root, true);
    }
  }

  ctx.works.sort((a, b) => a.dir.localeCompare(b.dir));
  ctx.containers.sort((a, b) => a.localeCompare(b));
  const scope = opts.scopeDir;
  return {
    works: ctx.works,
    containers: ctx.containers,
    conflicts: findNestedConflicts(levels).filter(
      (c) => !scope || isWithin(c.outer, scope) || isWithin(c.inner, scope),
    ),
    errors: ctx.errors,
    dirs: ctx.dirs,
  };
}

interface WalkCtx {
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  ignored?: Set<string>;
  works: DiscoveryWork[];
  containers: string[];
  errors: DiscoveryIssue[];
  dirs: number;
}

async function walk(ctx: WalkCtx, dir: string, isRoot: boolean): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    ctx.errors.push({ path: dir, message: (e as Error).message });
    return;
  }
  ctx.dirs++;
  if (!isRoot && ctx.ignored?.has(dir)) return;
  const level = ctx.levels[dir] ?? (isRoot ? 'root' : 'unmarked');

  // 作品/容器都是边界：内容归它，内部不再分类。
  if (!isRoot && level === 'container') {
    ctx.containers.push(dir);
    return;
  }
  if (!isRoot && level === 'work') {
    ctx.works.push({ dir });
    return;
  }

  const childDirs: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
    childDirs.push(join(dir, e.name));
  }
  await mapLimit(childDirs, DIR_CONCURRENCY, async (d) => walk(ctx, d, false));
}

/**
 * 找出「作品/容器嵌套作品/容器」的层级。
 * P0 起嵌套分类属于非法结构：外层生效，内层不会进入索引；这里用于提示清理。
 */
export function findNestedConflicts(levels: Record<string, FolderLevel>): NestedConflict[] {
  const marked = [...new Set(Object.keys(levels).filter((p) => levels[p] === 'work' || levels[p] === 'container'))].sort();
  const out: NestedConflict[] = [];
  for (const outer of marked) {
    const prefix = outer.endsWith(sep) ? outer : outer + sep;
    for (const inner of marked) {
      if (inner === outer) continue;
      if (inner.startsWith(prefix)) out.push({ outer, inner });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 抽取：磁盘 → 快照（不读文件内容，只 stat）
 * ------------------------------------------------------------------ */

export async function extractWork(
  dir: string,
  types?: Map<string, ExtType>,
  levels?: Record<string, FolderLevel>,
  ignored?: Set<string>,
): Promise<WorkSnapshot> {
  const candidates: { name: string; full: string; ext: string }[] = [];
  await gatherCandidates(dir, types, candidates, levels, ignored);

  const stats = await mapLimit(candidates, STAT_CONCURRENCY, async (c) => {
    try {
      return await stat(c.full);
    } catch {
      return null;
    }
  });

  const files: FileSnapshot[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const st = stats[i];
    if (!st) continue;
    const { name, full, ext } = candidates[i];
    const nameNoExt = name.slice(0, name.length - ext.length);
    const { base, version } = normalizeTitle(nameNoExt);
    files.push({
      path: full,
      rel: relative(dir, full).split(sep).join('/'),
      ext,
      role: classifyRole(ext, name, types),
      stem: isStem(name),
      master: isMaster(name),
      versionTag: version,
      baseTitle: base,
      size: st.size,
      // 与数据库列一致：ms 取整，否则「磁盘 1699999999999.7」和「库里整数」永远对不上
      mtime: Math.round(st.mtimeMs),
      meta: null,
      textContent: null,
    });
  }
  files.sort((a, b) => a.rel.localeCompare(b.rel));

  return {
    folderPath: dir,
    workKey: dir,
    title: basename(dir),
    files,
  };
}

async function gatherCandidates(
  dir: string,
  types: Map<string, ExtType> | undefined,
  out: { name: string; full: string; ext: string }[],
  levels?: Record<string, FolderLevel>,
  ignored?: Set<string>,
): Promise<void> {
  if (ignored?.has(dir)) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
      if (ignored?.has(full)) continue;
      // 内层作品/容器目录归它自己，外层作品的资产不包含它
      if (levels && full !== dir && (levels[full] === 'work' || levels[full] === 'container')) continue;
      await gatherCandidates(full, types, out, levels, ignored);
      continue;
    }
    if (!e.isFile() || SKIP_FILES.has(e.name.toLowerCase())) continue;
    const ext = getExt(e.name);
    if (!ext || skipExt(types, ext)) continue;
    out.push({ name: e.name, full, ext });
  }
}

/* ------------------------------------------------------------------ *
 * 补全：音频元数据 + 文本正文（只读文件，不写库）
 * ------------------------------------------------------------------ */

function decodeText(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le').replace(/^\uFEFF/, '');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const le = Buffer.from(buf);
    for (let i = 0; i + 1 < le.length; i += 2) [le[i], le[i + 1]] = [le[i + 1], le[i]];
    return le.toString('utf16le');
  }
  const s = buf.toString('utf8').replace(/^\uFEFF/, '');
  if (s.includes('\uFFFD')) {
    try {
      return new TextDecoder('gbk').decode(buf).replace(/^\uFEFF/, '');
    } catch {
      /* ignore */
    }
  }
  return s;
}

export async function enrichWorks(
  works: WorkSnapshot[],
  cache: MetaCache,
  opts: { reparseAudio?: boolean } = {},
): Promise<EnrichStats> {
  const stats: EnrichStats = { audioParsed: 0, audioReused: 0, textIndexed: 0, errors: 0 };
  const pendingAudio: FileSnapshot[] = [];

  for (const w of works) {
    for (const f of w.files) {
      if (f.role !== 'audio') continue;
      const cached = opts.reparseAudio ? undefined : cache.get(f.path);
      if (cached && cached.size === f.size && cached.mtime === f.mtime) {
        f.meta = cached.meta;
        stats.audioReused++;
      } else {
        pendingAudio.push(f);
      }
    }
  }

  await mapLimit(pendingAudio, META_CONCURRENCY, async (f) => {
    f.meta = await readAudioMeta(f.path, f.ext);
    stats.audioParsed++;
    if (f.meta) {
      cache.set(f.path, { size: f.size, mtime: f.mtime, meta: f.meta });
    }
  });

  const pendingText: FileSnapshot[] = [];
  for (const w of works) {
    for (const f of w.files) {
      if (TEXT_ROLES.has(f.role) && f.size <= TEXT_MAX_BYTES) pendingText.push(f);
    }
  }

  await mapLimit(pendingText, TEXT_CONCURRENCY, async (f) => {
    try {
      f.textContent = decodeText(await readFile(f.path)).slice(0, TEXT_MAX_CHARS);
      stats.textIndexed++;
    } catch {
      stats.errors++;
    }
  });

  return stats;
}

/* ------------------------------------------------------------------ *
 * 组合：发现 + 抽取 + 补全（oracle 与 reconcile 共用）
 * ------------------------------------------------------------------ */

/** 在某个子树内发现作品/容器（tree scope 的入口）。 */
export async function discoverUnder(
  startDir: string,
  levelsIn: Record<string, FolderLevel>,
  types?: Map<string, ExtType>,
  ignored?: Set<string>,
): Promise<DiscoveryResult> {
  const levels: Record<string, FolderLevel> = { ...levelsIn };
  if (ignored?.has(startDir)) return { works: [], containers: [], conflicts: [], errors: [], dirs: 0 };
  const level = levels[startDir];
  if (level === 'container') {
    return { works: [], containers: [startDir], conflicts: [], errors: [], dirs: 0 };
  }
  if (level === 'work') {
    return { works: [{ dir: startDir }], containers: [], conflicts: [], errors: [], dirs: 0 };
  }

  const ctx = {
    levels,
    types,
    ignored,
    works: [] as DiscoveryWork[],
    containers: [] as string[],
    errors: [] as DiscoveryIssue[],
    dirs: 0,
  };
  await walk(ctx, startDir, true);

  ctx.works.sort((a, b) => a.dir.localeCompare(b.dir));
  ctx.containers.sort((a, b) => a.localeCompare(b));
  return {
    works: ctx.works,
    containers: ctx.containers,
    conflicts: findNestedConflicts(levels).filter((c) => isWithin(c.outer, startDir) || isWithin(c.inner, startDir)),
    errors: ctx.errors,
    dirs: ctx.dirs,
  };
}

async function assemble(
  discovery: DiscoveryResult,
  types: Map<string, ExtType> | undefined,
  cache: MetaCache | undefined,
  reparseAudio: boolean | undefined,
  levels: Record<string, FolderLevel>,
  ignored?: Set<string>,
): Promise<BuildIndexResult> {
  const errors = [...discovery.errors];
  const works: WorkSnapshot[] = [];

  await mapLimit(discovery.works, WORK_CONCURRENCY, async (w) => {
    try {
      works.push(await extractWork(w.dir, types, levels, ignored));
    } catch (e) {
      errors.push({ path: w.dir, message: (e as Error).message });
    }
  });
  works.sort((a, b) => a.folderPath.localeCompare(b.folderPath));

  const enrich = await enrichWorks(works, cache ?? new Map<string, MetaCacheEntry>(), { reparseAudio });
  return { works, discovery: { ...discovery, errors }, enrich };
}

export async function buildIndex(input: BuildIndexInput): Promise<BuildIndexResult> {
  const discovery = await discoverWorkDirs(input.roots, input.levels, input.types, {
    ignored: input.ignored,
    scopeDir: input.scopeDir,
  });
  return await assemble(discovery, input.types, input.cache, input.reparseAudio, input.levels, input.ignored);
}

export interface BuildTreeIndexInput {
  dir: string;
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  cache?: MetaCache;
  reparseAudio?: boolean;
  ignored?: Set<string>;
}

export async function buildTreeIndex(input: BuildTreeIndexInput): Promise<BuildIndexResult> {
  const discovery = await discoverUnder(input.dir, input.levels, input.types, input.ignored);
  return await assemble(discovery, input.types, input.cache, input.reparseAudio, input.levels, input.ignored);
}

/* ------------------------------------------------------------------ *
 * 资产库：不属于作品的独立资产
 * ------------------------------------------------------------------ */

export interface AssetRootSnapshot {
  root: string;
  files: FileSnapshot[];
}

export interface AssetRootBuildInput {
  roots: string[];
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  cache?: MetaCache;
  reparseAudio?: boolean;
  ignored?: Set<string>;
}

export interface AssetRootBuildResult {
  roots: AssetRootSnapshot[];
  errors: { path: string; message: string }[];
}

/** 找出所有「容器」目录；容器内部不再向下找嵌套容器。 */
export async function discoverAssetRoots(
  roots: string[],
  levelsIn: Record<string, FolderLevel>,
  ignored?: Set<string>,
): Promise<{ roots: string[]; errors: { path: string; message: string }[] }> {
  const discovery = await discoverWorkDirs(roots, levelsIn, undefined, { ignored });
  return { roots: discovery.containers, errors: discovery.errors };
}

/** 读取一个容器目录下的文件；复用作品抽取的文件分类/元数据规则，但不创建作品。 */
export async function extractAssetRoot(
  root: string,
  types: Map<string, ExtType> | undefined,
  levels: Record<string, FolderLevel>,
  ignored?: Set<string>,
): Promise<AssetRootSnapshot> {
  const work = await extractWork(root, types, levels, ignored);
  return { root, files: work.files };
}

/** 构建容器快照；音频元数据和文本正文与作品共用缓存。 */
export async function buildAssetRoots(input: AssetRootBuildInput): Promise<AssetRootBuildResult> {
  const discovered = await discoverAssetRoots(input.roots, input.levels, input.ignored);
  const roots: AssetRootSnapshot[] = [];
  const errors = [...discovered.errors];
  await mapLimit(discovered.roots, WORK_CONCURRENCY, async (root) => {
    try {
      roots.push(await extractAssetRoot(root, input.types, input.levels, input.ignored));
    } catch (e) {
      errors.push({ path: root, message: (e as Error).message });
    }
  });
  roots.sort((a, b) => a.root.localeCompare(b.root));

  // enrichWorks 接收作品快照；这里借用同一套音频/文本补全逻辑，结果只取 files。
  const wrappers: WorkSnapshot[] = roots.map((r) => ({
    folderPath: r.root,
    workKey: r.root,
    title: basename(r.root),
    files: r.files,
  }));
  await enrichWorks(wrappers, input.cache ?? new Map<string, MetaCacheEntry>(), {
    reparseAudio: input.reparseAudio,
  });
  return { roots, errors };
}

/* ------------------------------------------------------------------ *
 * 统一内容：作品 + 容器 + 零散文件
 * ------------------------------------------------------------------ */

export interface ContentSnapshot {
  works: WorkSnapshot[];
  containers: AssetRootSnapshot[];
  loose: FileSnapshot[];
  discovery: DiscoveryResult;
  enrich: EnrichStats;
}

/**
 * 一次构建全部内容：作品边界、容器边界、其余未标记目录里的零散文件。
 * 传 `scopeDir` 时只构建该子树；否则整库。
 */
export async function buildContent(input: BuildIndexInput): Promise<ContentSnapshot> {
  const discovery = await discoverWorkDirs(input.roots, input.levels, input.types, {
    ignored: input.ignored,
    scopeDir: input.scopeDir,
  });
  const levels: Record<string, FolderLevel> = { ...input.levels };
  for (const r of input.roots) levels[r] = 'root';
  const errors = [...discovery.errors];

  // 零散文件：只收「未被作品/容器边界覆盖」的目录里的直接文件。
  const looseCandidates: { root: string; name: string; full: string; ext: string }[] = [];
  const walkLoose = async (dir: string, root: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (e) {
      errors.push({ path: dir, message: (e as Error).message });
      return;
    }
    if (input.ignored?.has(dir)) return;
    const level = levels[dir] ?? 'unmarked';
    if (level === 'work' || level === 'container') return;
    const childDirs: string[] = [];
    for (const e of entries) {
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
        if (!input.ignored?.has(full)) childDirs.push(full);
        continue;
      }
      if (!e.isFile() || SKIP_FILES.has(e.name.toLowerCase())) continue;
      const ext = getExt(e.name);
      if (!ext || skipExt(input.types, ext)) continue;
      looseCandidates.push({ root, name: e.name, full, ext });
    }
    await mapLimit(childDirs, DIR_CONCURRENCY, async (d) => walkLoose(d, root));
  };
  if (input.scopeDir) {
    const root = input.roots.find((r) => isWithin(input.scopeDir!, r)) ?? input.scopeDir;
    await walkLoose(input.scopeDir, root);
  } else {
    for (const root of input.roots) await walkLoose(root, root);
  }

  const works: WorkSnapshot[] = [];
  await mapLimit(discovery.works, WORK_CONCURRENCY, async (w) => {
    try {
      works.push(await extractWork(w.dir, input.types, levels, input.ignored));
    } catch (e) {
      errors.push({ path: w.dir, message: (e as Error).message });
    }
  });
  works.sort((a, b) => a.folderPath.localeCompare(b.folderPath));

  const containers: AssetRootSnapshot[] = [];
  await mapLimit(discovery.containers, WORK_CONCURRENCY, async (root) => {
    try {
      containers.push(await extractAssetRoot(root, input.types, levels, input.ignored));
    } catch (e) {
      errors.push({ path: root, message: (e as Error).message });
    }
  });
  containers.sort((a, b) => a.root.localeCompare(b.root));

  const looseStats = await mapLimit(looseCandidates, STAT_CONCURRENCY, async (c) => {
    try {
      return await stat(c.full);
    } catch {
      return null;
    }
  });
  const loose: FileSnapshot[] = [];
  for (let i = 0; i < looseCandidates.length; i++) {
    const st = looseStats[i];
    if (!st) continue;
    const c = looseCandidates[i];
    const nameNoExt = c.name.slice(0, c.name.length - c.ext.length);
    const { base, version } = normalizeTitle(nameNoExt);
    loose.push({
      path: c.full,
      rel: relative(c.root, c.full).split(sep).join('/'),
      ext: c.ext,
      role: classifyRole(c.ext, c.name, input.types),
      stem: isStem(c.name),
      master: isMaster(c.name),
      versionTag: version,
      baseTitle: base,
      size: st.size,
      mtime: Math.round(st.mtimeMs),
      meta: null,
      textContent: null,
    });
  }
  loose.sort((a, b) => a.path.localeCompare(b.path));

  const wrappers: WorkSnapshot[] = [
    ...works,
    ...containers.map((r) => ({ folderPath: r.root, workKey: r.root, title: basename(r.root), files: r.files })),
    { folderPath: '__loose__', workKey: '__loose__', title: '零散', files: loose },
  ];
  const enrich = await enrichWorks(wrappers, input.cache ?? new Map<string, MetaCacheEntry>(), {
    reparseAudio: input.reparseAudio,
  });

  return { works, containers, loose, discovery: { ...discovery, errors }, enrich };
}
