import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { classifyRole, getExt, isMaster, isStem } from './classify.js';
import type { ExtType } from './filetypes.js';
import { readAudioMeta } from './meta.js';
import { normalizeTitle, stripOrderPrefix } from './normalize.js';
import { concurrencyFromEnv, mapLimit } from './pool.js';
import { isWithin } from './roots.js';
import type { AudioMeta, FolderLevel } from './types.js';
import type { FileSnapshot, WorkSnapshot } from './snapshot.js';

/** 遍历时无视的目录名（工具缓存、回收站、版本库）。 */
export const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.data',
  '.acl-out',
  '$recycle.bin',
  'system volume information',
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
  /** 从最近的 category 目录推导出的分类（已去序号） */
  status: string | null;
}

export interface NestedConflict {
  /** 外层 song 目录（生效） */
  outer: string;
  /** 内层 song 目录（被忽略） */
  inner: string;
}

export interface DiscoveryIssue {
  path: string;
  message: string;
}

export interface DiscoveryResult {
  works: DiscoveryWork[];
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
}

export interface BuildIndexResult {
  works: WorkSnapshot[];
  discovery: DiscoveryResult;
  enrich: EnrichStats;
}

/* ------------------------------------------------------------------ *
 * 发现：按标记找出「作品目录」，并报告不可达标记
 * ------------------------------------------------------------------ */

export async function discoverWorkDirs(
  roots: string[],
  levelsIn: Record<string, FolderLevel>,
  types?: Map<string, ExtType>,
): Promise<DiscoveryResult> {
  const levels: Record<string, FolderLevel> = { ...levelsIn };
  for (const r of roots) levels[r] = 'root';

  const ctx = {
    levels,
    types,
    works: [] as DiscoveryWork[],
    errors: [] as DiscoveryIssue[],
    dirs: 0,
  };

  for (const root of roots) {
    await walk(ctx, root, null, true);
  }

  ctx.works.sort((a, b) => a.dir.localeCompare(b.dir));
  return {
    works: ctx.works,
    conflicts: findNestedConflicts(levels),
    errors: ctx.errors,
    dirs: ctx.dirs,
  };
}

interface WalkCtx {
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  works: DiscoveryWork[];
  errors: DiscoveryIssue[];
  dirs: number;
}

async function walk(ctx: WalkCtx, dir: string, cat: string | null, isRoot: boolean): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    ctx.errors.push({ path: dir, message: (e as Error).message });
    return;
  }
  ctx.dirs++;
  const level = ctx.levels[dir] ?? (isRoot ? 'root' : 'unmarked');

  // 资产库是独立资产的边界，不属于作品发现；由 discoverAssetRoots 单独处理。
  if (level === 'asset' && !isRoot) return;

  if (level === 'song' && !isRoot) {
    // 作品边界：拥有本目录（含未标记子目录）的文件，但不再把内层作品并进来。
    ctx.works.push({ dir, status: cat });
    // 嵌套作品可能出现在任意深度（如 外层歌\创作证明\新建文件夹\某工程），
    // 继续向下找标记为 song 的目录；未标记目录只是过路，不产生作品。
    const childDirs: string[] = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
      childDirs.push(join(dir, e.name));
    }
    await mapLimit(childDirs, DIR_CONCURRENCY, async (d) => walk(ctx, d, cat, false));
    return;
  }

  const childDirs: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
    childDirs.push(join(dir, e.name));
  }

  await mapLimit(childDirs, DIR_CONCURRENCY, async (d) => {
    // 子目录自己标了分类就换成它（嵌套分类取最近的一层），与旧内核一致
    const nextCat = ctx.levels[d] === 'category' ? stripOrderPrefix(basename(d)) : cat;
    await walk(ctx, d, nextCat, false);
  });
}

/**
 * 找出「song 标记嵌套 song 标记」的层级。
 *
 * 语义（B+ 之后）：嵌套是**受支持**的作品结构——外层作品只拥有自己的直接文件，
 * 内层各成作品；这里只用于统计与展示，不再代表需要修复的冲突。
 * 旧内核遇到外层 song 就停，内层标记永远不会被访问，才会把歌并进外层。
 */
export function findNestedConflicts(levels: Record<string, FolderLevel>): NestedConflict[] {
  const songs = [...new Set(Object.keys(levels).filter((p) => levels[p] === 'song'))].sort();
  const out: NestedConflict[] = [];
  for (const outer of songs) {
    const prefix = outer.endsWith(sep) ? outer : outer + sep;
    for (const inner of songs) {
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
  status: string | null,
  types?: Map<string, ExtType>,
  levels?: Record<string, FolderLevel>,
): Promise<WorkSnapshot> {
  const candidates: { name: string; full: string; ext: string }[] = [];
  await gatherCandidates(dir, types, candidates, levels);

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
    status,
    files,
  };
}

async function gatherCandidates(
  dir: string,
  types: Map<string, ExtType> | undefined,
  out: { name: string; full: string; ext: string }[],
  levels?: Record<string, FolderLevel>,
): Promise<void> {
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
      // 内层作品目录归它自己，外层作品的资产不包含它
      if (levels && full !== dir && levels[full] === 'song') continue;
      await gatherCandidates(full, types, out, levels);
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

/** 在某个子树内发现作品（`scope = category / root` 的入口）。 */
export async function discoverUnder(
  startDir: string,
  startStatus: string | null,
  levelsIn: Record<string, FolderLevel>,
  types?: Map<string, ExtType>,
): Promise<DiscoveryResult> {
  const levels: Record<string, FolderLevel> = { ...levelsIn };
  const ctx = {
    levels,
    types,
    works: [] as DiscoveryWork[],
    errors: [] as DiscoveryIssue[],
    dirs: 0,
  };

  if (levels[startDir] === 'song') {
    // 子树根自己就是一首歌：它是作品；再向下找任意深度的嵌套 song。
    // 不能只看直接子目录：内层作品可能藏在「创作证明/新建文件夹/工程A」这类未标记目录下。
    ctx.works.push({ dir: startDir, status: startStatus });
  }
  await walk(ctx, startDir, startStatus, true);

  ctx.works.sort((a, b) => a.dir.localeCompare(b.dir));
  return {
    works: ctx.works,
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
): Promise<BuildIndexResult> {
  const errors = [...discovery.errors];
  const works: WorkSnapshot[] = [];

  await mapLimit(discovery.works, WORK_CONCURRENCY, async (w) => {
    try {
      works.push(await extractWork(w.dir, w.status, types, levels));
    } catch (e) {
      errors.push({ path: w.dir, message: (e as Error).message });
    }
  });
  works.sort((a, b) => a.folderPath.localeCompare(b.folderPath));

  const enrich = await enrichWorks(works, cache ?? new Map<string, MetaCacheEntry>(), { reparseAudio });
  return { works, discovery: { ...discovery, errors }, enrich };
}

export async function buildIndex(input: BuildIndexInput): Promise<BuildIndexResult> {
  const discovery = await discoverWorkDirs(input.roots, input.levels, input.types);
  return await assemble(discovery, input.types, input.cache, input.reparseAudio, input.levels);
}

export interface BuildTreeIndexInput {
  dir: string;
  status: string | null;
  levels: Record<string, FolderLevel>;
  types?: Map<string, ExtType>;
  cache?: MetaCache;
  reparseAudio?: boolean;
}

export async function buildTreeIndex(input: BuildTreeIndexInput): Promise<BuildIndexResult> {
  const discovery = await discoverUnder(input.dir, input.status, input.levels, input.types);
  return await assemble(discovery, input.types, input.cache, input.reparseAudio, input.levels);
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
}

export interface AssetRootBuildResult {
  roots: AssetRootSnapshot[];
  errors: { path: string; message: string }[];
}

/** 找出所有「资产库」目录；资产库内部不再向下找嵌套资产库。 */
export async function discoverAssetRoots(
  roots: string[],
  levelsIn: Record<string, FolderLevel>,
): Promise<{ roots: string[]; errors: { path: string; message: string }[] }> {
  const levels = { ...levelsIn };
  for (const root of roots) levels[root] = 'root';
  const out: string[] = [];
  const errors: { path: string; message: string }[] = [];
  const walk = async (dir: string, isRoot: boolean): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (e) {
      errors.push({ path: dir, message: (e as Error).message });
      return;
    }
    const level = levels[dir] ?? (isRoot ? 'root' : 'unmarked');
    if (level === 'asset') {
      out.push(dir);
      return;
    }
    if (level === 'song') return;
    const childDirs = entries
      .filter((e) => e.isDirectory() && !SKIP_DIRS.has(e.name.toLowerCase()))
      .map((e) => join(dir, e.name));
    await mapLimit(childDirs, DIR_CONCURRENCY, async (d) => walk(d, false));
  };
  for (const root of roots) await walk(root, true);
  out.sort((a, b) => a.localeCompare(b));
  return { roots: [...new Set(out)], errors };
}

/** 读取一个资产库目录下的文件；复用作品抽取的文件分类/元数据规则，但不创建作品。 */
export async function extractAssetRoot(
  root: string,
  types: Map<string, ExtType> | undefined,
  levels: Record<string, FolderLevel>,
): Promise<AssetRootSnapshot> {
  const work = await extractWork(root, null, types, levels);
  return { root, files: work.files };
}

/** 构建资产库快照；音频元数据和文本正文与作品共用缓存。 */
export async function buildAssetRoots(input: AssetRootBuildInput): Promise<AssetRootBuildResult> {
  const discovered = await discoverAssetRoots(input.roots, input.levels);
  const roots: AssetRootSnapshot[] = [];
  const errors = [...discovered.errors];
  await mapLimit(discovered.roots, WORK_CONCURRENCY, async (root) => {
    try {
      roots.push(await extractAssetRoot(root, input.types, input.levels));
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
    status: null,
    files: r.files,
  }));
  await enrichWorks(wrappers, input.cache ?? new Map<string, MetaCacheEntry>(), {
    reparseAudio: input.reparseAudio,
  });
  return { roots, errors };
}
