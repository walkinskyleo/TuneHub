import { readdir, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { classifyRole, getExt, isMaster, isStem } from './classify.js';
import type { ExtType } from './filetypes.js';
import { normalizeTitle, stripOrderPrefix } from './normalize.js';
import { concurrencyFromEnv, mapLimit } from './pool.js';
import type { FolderLevel, IngestFile, WorkStatus } from './types.js';

/**
 * 一个目录里最多同时 stat 多少个文件。
 * 1601 个文件串行 stat 约 340ms；16 路并发降到几十毫秒（stat 是纯 IO 等待）。
 */
const STAT_CONCURRENCY = concurrencyFromEnv('TH_STAT_CONCURRENCY', 16, 'MM_STAT_CONCURRENCY');

/**
 * 同时展开多少个子目录。
 * 遍历 289 个目录串行 `readdir` 约 130ms，而 readdir 同样是 IO 等待；
 * 4 路并发把兄弟目录的等待叠起来，实测降到 60–80ms。别开太大：机械盘上并发寻道会更慢。
 */
const DIR_CONCURRENCY = concurrencyFromEnv('TH_DIR_CONCURRENCY', 4, 'MM_DIR_CONCURRENCY');


const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.data',
  '.acl-out',
  '$recycle.bin',
  'system volume information',
  // 旧版 MusicianManager 的回收站目录名；保留跳过，避免把历史回收站内容当资产
  '.mm-trash',
]);
const SKIP_FILES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);
const SKIP_EXT = new Set([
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
function skipExt(types: Map<string, ExtType> | undefined, ext: string): boolean {
  if (types) return types.get(ext)?.enabled === 0;
  return SKIP_EXT.has(ext);
}

export interface HierarchySuggestion {
  path: string;
  name: string;
  depth: number;
  kind: 'song' | 'category';
  reason: string;
}

export interface TagWork {
  artist: string | null;
  title: string;
  status: WorkStatus | null;
  workKey: string;
  folderPath: string;
  files: IngestFile[];
}

export interface TagScanResult {
  works: TagWork[];
  suggestions: HierarchySuggestion[];
  stats: { dirs: number; files: number };
}

interface Ctx {  levels: Record<string, FolderLevel>;
  /** ext_types 字典（可选，传了就能用用户自定义的忽略/角色规则） */
  types?: Map<string, ExtType>;
  works: TagWork[];
  suggestions: HierarchySuggestion[];
  dirs: number;
  files: number;
  /** 进度回调：每进一个目录报一次（扫描时用来显示「已遍历 N 个目录」） */
  onDir?: (dirs: number) => void;
}

/**
 * 按「用户标记」的层级扫描，不做命名猜测：
 * - root：递归
 * - category：记为分类（成为下层作品的「分类」），递归
 * - song：整目录收集为作品后停止
 * - unmarked：递归（为了找到更深处的已标记目录），同时收集「建议」
 */
export async function collectByTags(
  roots: string[],
  levelsIn: Record<string, FolderLevel>,
  types?: Map<string, ExtType>,
  onDir?: (dirs: number) => void,
): Promise<TagScanResult> {
  const levels: Record<string, FolderLevel> = { ...levelsIn };
  for (const r of roots) levels[r] = 'root';

  const ctx: Ctx = { levels, types, works: [], suggestions: [], dirs: 0, files: 0, onDir };
  for (const root of roots) {
    await walk(ctx, root, null, 0, true);
  }
  return { works: ctx.works, suggestions: ctx.suggestions, stats: { dirs: ctx.dirs, files: ctx.files } };
}

/**
 * @param cat 最近的「分类」目录名（已去序号）；作品的状态就取它，没有分类时为 null
 */
async function walk(ctx: Ctx, dir: string, cat: string | null, depth: number, isRoot: boolean) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  ctx.dirs++;
  ctx.onDir?.(ctx.dirs);
  const level = ctx.levels[dir] ?? (isRoot ? 'root' : 'unmarked');

  if (level === 'song' && !isRoot) {
    const files: IngestFile[] = [];
    await collectFiles(ctx, dir, dir, files);
    ctx.works.push({
      // 扫描只建「骨架」：标题取自目录名，艺人留空由用户填。
      // 「分类」取自最近的分类目录（去序号）：这就是用户文件夹里的分法，
      // 比如 1.已发布/song → 作品分类是「已发布」。手改过的值重扫不会覆盖（见 Store.replaceWork）。
      artist: null,
      title: basename(dir),
      status: cat,
      workKey: dir,
      folderPath: dir,
      files,
    });
    return;
  }

  let directAudio = 0;
  const childDirs: string[] = [];
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
      childDirs.push(full);
    } else if (e.isFile() && !SKIP_FILES.has(e.name.toLowerCase())) {
      const ext = getExt(e.name);
      if (ext && !skipExt(ctx.types, ext) && classifyRole(ext, e.name, ctx.types) === 'audio') directAudio++;
    }
  }

  // 兄弟目录并发展开（里面的 ctx.works / ctx.suggestions 只是 push，顺序变了但内容不会坏）
  if (childDirs.length) {
    await mapLimit(childDirs, DIR_CONCURRENCY, async (d) => {
      // 子目录自己标了「分类」就换成它（嵌套分类取最近的一层）
      const nextCat = ctx.levels[d] === 'category' ? stripOrderPrefix(basename(d)) : cat;
      await walk(ctx, d, nextCat, depth + 1, false);
    });
  }

  if (level === 'unmarked') {
    if (directAudio > 0) {
      ctx.suggestions.push({
        path: dir,
        name: basename(dir),
        depth,
        kind: 'song',
        reason: `含 ${directAudio} 个音频文件，疑似歌曲目录`,
      });
    } else if (childDirs.length > 0) {
      ctx.suggestions.push({
        path: dir,
        name: basename(dir),
        depth,
        kind: 'category',
        reason: '仅含子目录，疑似分类目录',
      });
    }
  }
}

async function collectFiles(ctx: Ctx, dir: string, songDir: string, out: IngestFile[]) {
  // 先把「候选文件」收集齐（只 readdir，不 stat），再并发 stat。
  // 串行 stat 单个目录 30 个文件要 6ms 左右，53 个作品目录叠起来就是几百毫秒，
  // 而且每个 await 之间的空档太碎，意义只在于让出事件循环。
  const candidates: { name: string; full: string; ext: string }[] = [];
  await gatherCandidates(ctx, dir, (name, full, ext) => candidates.push({ name, full, ext }));

  const stats = await mapLimit(candidates, STAT_CONCURRENCY, async (c) => {
    try {
      return await stat(c.full);
    } catch {
      return null;
    }
  });

  for (let i = 0; i < candidates.length; i++) {
    const st = stats[i];
    if (!st) continue;
    const { name, full, ext } = candidates[i];
    const nameNoExt = name.slice(0, name.length - ext.length);
    const { base, version } = normalizeTitle(nameNoExt);
    out.push({
      path: full,
      rel: relative(songDir, full).split(sep).join('/'),
      ext,
      size: st.size,
      mtime: st.mtimeMs,
      role: classifyRole(ext, name, ctx.types),
      stem: isStem(name),
      master: isMaster(name),
      versionTag: version,
      baseTitle: base,
    });
    ctx.files++;
  }
}

/** 递归列出目录下的候选文件（子目录展开、跳过忽略项），不做 stat。 */
async function gatherCandidates(
  ctx: Ctx,
  dir: string,
  push: (name: string, full: string, ext: string) => void,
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
      if (!SKIP_DIRS.has(e.name.toLowerCase())) await gatherCandidates(ctx, full, push);
      continue;
    }
    if (!e.isFile() || SKIP_FILES.has(e.name.toLowerCase())) continue;
    const ext = getExt(e.name);
    if (!ext || skipExt(ctx.types, ext)) continue;
    push(e.name, full, ext);
  }
}

