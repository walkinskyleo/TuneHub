import { readdir, stat } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { classifyRole, getExt, isMaster, isStem } from './classify.js';
import type { ExtType } from './filetypes.js';
import { normalizeTitle } from './normalize.js';
import type { FolderLevel, IngestFile, WorkStatus } from './types.js';

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.data',
  '.acl-out',
  '$recycle.bin',
  'system volume information',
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

interface Ctx {
  levels: Record<string, FolderLevel>;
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
 * - category：记为分类（进入 status 链），递归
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
    await walk(ctx, root, 0, true);
  }
  return { works: ctx.works, suggestions: ctx.suggestions, stats: { dirs: ctx.dirs, files: ctx.files } };
}

async function walk(ctx: Ctx, dir: string, depth: number, isRoot: boolean) {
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
      // 扫描只建「骨架」：标题取自目录名，艺人与状态一律留空。
      // 以前把 category 链塞进 artist/status（cats[0] → artist、最后一个 → status），
      // 目录名一旦不是艺人名（如「3.音乐创作中」）就写出假数据。
      // 现在由用户在作品页自己填，填过的字段重扫不会覆盖（见 Store.replaceWork）。
      artist: null,
      title: basename(dir),
      status: null,
      workKey: dir,
      folderPath: dir,
      files,
    });
    return;
  }

  let directAudio = 0;
  let childDirs = 0;
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
      childDirs++;
      await walk(ctx, full, depth + 1, false);
    } else if (e.isFile() && !SKIP_FILES.has(e.name.toLowerCase())) {
      const ext = getExt(e.name);
      if (ext && !skipExt(ctx.types, ext) && classifyRole(ext, e.name, ctx.types) === 'audio') directAudio++;
    }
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
    } else if (childDirs > 0) {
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
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name.toLowerCase())) await collectFiles(ctx, full, songDir, out);
      continue;
    }
    if (!e.isFile() || SKIP_FILES.has(e.name.toLowerCase())) continue;
    const ext = getExt(e.name);
    if (!ext || skipExt(ctx.types, ext)) continue;
    try {
      const st = await stat(full);
      const nameNoExt = e.name.slice(0, e.name.length - ext.length);
      const { base, version } = normalizeTitle(nameNoExt);
      out.push({
        path: full,
        rel: relative(songDir, full).split(sep).join('/'),
        ext,
        size: st.size,
        mtime: st.mtimeMs,
        role: classifyRole(ext, e.name, ctx.types),
        stem: isStem(e.name),
        master: isMaster(e.name),
        versionTag: version,
        baseTitle: base,
      });
      ctx.files++;
    } catch {
      continue;
    }
  }
}
