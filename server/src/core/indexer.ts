import { readFileSync } from 'node:fs';
import type { AssetRow, Store } from './db.js';
import { collectByTags } from './hierarchy.js';
import type { HierarchySuggestion, TagWork } from './hierarchy.js';
import { readAudioMeta } from './meta.js';
import type { FolderLevel, IngestFile, IngestWork } from './types.js';

const TEXT_ROLES = new Set(['lyric', 'note']);
const TEXT_MAX_BYTES = 2_000_000;
const TEXT_MAX_CHARS = 200_000;

function decodeText(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le').replace(/^\uFEFF/, '');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    // UTF-16BE：先转 LE 再解码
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

export interface ScanResult {
  rootsScanned: string[];
  files: number;
  works: number;
  audioWithMeta: number;
  textIndexed: number;
  errors: number;
  durationMs: number;
  scannedAt: string;
  suggestions?: HierarchySuggestion[];
  mode?: 'full' | 'incremental';
  /** 本次重新读元数据/文本的作品数 */
  changed?: number;
  /** 本次判定未变化、直接复用的作品数 */
  reused?: number;
  /** 本次移除的作品数（目录取消标记 / 文件被删） */
  removed?: number;
}

interface Enriched {
  work: IngestWork;
  audioWithMeta: number;
  textIndexed: number;
  errors: number;
}

/** 对单个作品补全音频元数据与文本内容（不写库）。 */
async function enrichOne(g: TagWork | IngestWork): Promise<Enriched> {
  const files: IngestFile[] = [];
  let audioWithMeta = 0;
  let textIndexed = 0;
  let errors = 0;

  for (const f of g.files) {
    const ing: IngestFile = { ...f };
    if (f.role === 'audio') {
      const meta = await readAudioMeta(f.path, f.ext);
      ing.meta = meta;
      if (meta) audioWithMeta++;
    } else if (TEXT_ROLES.has(f.role) && f.size <= TEXT_MAX_BYTES) {
      try {
        ing.textContent = decodeText(readFileSync(f.path)).slice(0, TEXT_MAX_CHARS);
        textIndexed++;
      } catch {
        errors++;
      }
    }
    files.push(ing);
  }

  return {
    work: {
      artist: g.artist,
      title: g.title,
      status: g.status as IngestWork['status'],
      workKey: g.workKey,
      folderPath: g.folderPath,
      files,
    },
    audioWithMeta,
    textIndexed,
    errors,
  };
}

async function enrichAll(
  worksIn: { artist: string | null; title: string; status: string; workKey: string; folderPath?: string; files: IngestFile[] }[],
): Promise<{ works: IngestWork[]; audioWithMeta: number; textIndexed: number; errors: number }> {
  const works: IngestWork[] = [];
  let audioWithMeta = 0;
  let textIndexed = 0;
  let errors = 0;
  for (const g of worksIn) {
    const e = await enrichOne(g as TagWork);
    works.push(e.work);
    audioWithMeta += e.audioWithMeta;
    textIndexed += e.textIndexed;
    errors += e.errors;
  }
  return { works, audioWithMeta, textIndexed, errors };
}

/** 判断已入库的资产与磁盘现状是否一致（路径 / 大小 / 修改时间）。 */
function sameSignature(assets: AssetRow[], files: IngestFile[]): boolean {
  if (assets.length !== files.length) return false;
  const byPath = new Map<string, AssetRow>();
  for (const a of assets) byPath.set(a.path, a);
  for (const f of files) {
    const a = byPath.get(f.path);
    if (!a) return false;
    if (a.size !== f.size) return false;
    if (a.mtime !== Math.round(f.mtime)) return false;
  }
  return true;
}

/** 全量重建（按文件夹标记）。未标记目录不生成作品（严格模式）。 */
export async function scanAndIndexByTags(
  store: Store,
  roots: string[],
  levels: Record<string, FolderLevel>,
): Promise<ScanResult> {
  const t0 = Date.now();
  const result = await collectByTags(roots, levels, store.extTypeMap());
  const { works, audioWithMeta, textIndexed, errors } = await enrichAll(result.works);
  store.rebuild(works);

  const scannedAt = new Date().toISOString();
  store.setMeta('last_scan', scannedAt);
  store.setMeta('last_scan_suggestions', JSON.stringify(result.suggestions));

  return {
    rootsScanned: roots,
    files: result.stats.files,
    works: works.length,
    audioWithMeta,
    textIndexed,
    errors,
    durationMs: Date.now() - t0,
    scannedAt,
    suggestions: result.suggestions,
    mode: 'full',
    changed: works.length,
    reused: 0,
    removed: 0,
  };
}

/**
 * 增量扫描：只重读「文件集合/大小/修改时间」发生变化的作品，
 * 未变化的作品直接复用库内数据；已取消标记的目录对应的作品会被移除。
 * 目录遍历与 stat 是必须的（判断变化），但不读音频/文本内容。
 */
export async function scanIncremental(
  store: Store,
  roots: string[],
  levels: Record<string, FolderLevel>,
): Promise<ScanResult> {
  const t0 = Date.now();
  const result = await collectByTags(roots, levels, store.extTypeMap());

  let audioWithMeta = 0;
  let textIndexed = 0;
  let errors = 0;
  let changed = 0;
  let reused = 0;
  let removed = 0;
  const alive = new Set<string>();

  for (const g of result.works) {
    alive.add(g.folderPath);
    const existingId = store.workIdByFolder(g.folderPath);
    if (existingId != null) {
      const row = store.getWork(existingId);
      if (row && sameSignature(row.assets, g.files)) {
        reused++;
        continue;
      }
    }
    const e = await enrichOne(g);
    store.replaceWork(e.work);
    audioWithMeta += e.audioWithMeta;
    textIndexed += e.textIndexed;
    errors += e.errors;
    changed++;
  }

  for (const w of store.listWorkFolders()) {
    if (!w.folder_path || !alive.has(w.folder_path)) {
      store.deleteWork(w.id);
      removed++;
    }
  }
  if (removed) store.pruneArtists();

  const scannedAt = new Date().toISOString();
  store.setMeta('last_scan', scannedAt);
  store.setMeta('last_scan_suggestions', JSON.stringify(result.suggestions));

  return {
    rootsScanned: roots,
    files: result.stats.files,
    works: result.works.length,
    audioWithMeta,
    textIndexed,
    errors,
    durationMs: Date.now() - t0,
    scannedAt,
    suggestions: result.suggestions,
    mode: 'incremental',
    changed,
    reused,
    removed,
  };
}
