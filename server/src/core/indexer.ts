import { readFile } from 'node:fs/promises';
import type { AssetRow, Store } from './db.js';
import { collectByTags } from './hierarchy.js';
import type { HierarchySuggestion, TagWork } from './hierarchy.js';
import { readAudioMeta } from './meta.js';
import { concurrencyFromEnv, mapLimit } from './pool.js';
import type { AudioMeta, FolderLevel, IngestFile, IngestWork } from './types.js';

const TEXT_ROLES = new Set(['lyric', 'note']);
const TEXT_MAX_BYTES = 2_000_000;
const TEXT_MAX_CHARS = 200_000;

/**
 * 解析音频元数据的并发数。
 *
 * 读元数据是「打开文件 + 读头部 + seek」的 IO 等待，单个文件 1–2ms（冷缓存时更久，
 * 13GB 母带还要被安全软件实时扫描），串行跑 565 个文件就是 1 秒起步。几路并发能把等待叠起来。
 * 不要开太大：机械盘/网络盘上并发过高反而更慢。可用 `TH_META_CONCURRENCY` 环境变量调。
 */
const META_CONCURRENCY = concurrencyFromEnv('TH_META_CONCURRENCY', 6, 'MM_META_CONCURRENCY');

/**
 * 读文本内容的并发数。464 个 0.6MB 的文件顺序 `readFileSync` 会占住事件循环，
 * 并发 async 读既快又让扫描期间其它请求能插进来。
 */
const TEXT_CONCURRENCY = concurrencyFromEnv('TH_TEXT_CONCURRENCY', 8, 'MM_TEXT_CONCURRENCY');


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
  /** 复用库里已有元数据的音频文件数（没有打开文件） */
  audioReused?: number;
  /** 真正打开读了元数据的音频文件数 */
  audioParsed?: number;
}

export interface ScanOptions {
  /**
   * 强制重新解析音频元数据。
   * 默认 false：文件 path + size + mtime 没变就复用库里已存的元数据。
   * 什么时候需要 true：元数据解析器升级过、或者怀疑库里数字不对。
   */
  reparseAudio?: boolean;
}

/* ------------------------------------------------------------------ *
 * 扫描进度（服务端单线程，扫描期间别的请求都在排队，所以要能说清「卡在哪一步」）
 * ------------------------------------------------------------------ */

export type ScanPhase = 'idle' | 'walk' | 'meta' | 'text' | 'write' | 'done';

export interface ScanProgress {
  phase: ScanPhase;
  /** 当前阶段已完成数（walk 阶段是已遍历目录数） */
  done: number;
  /** 当前阶段总数，未知（walk/write）时为 0 */
  total: number;
  elapsedMs: number;
  running: boolean;
}

let progress: { phase: ScanPhase; done: number; total: number; startedAt: number } = {
  phase: 'idle',
  done: 0,
  total: 0,
  startedAt: 0,
};

/* 各阶段耗时（打日志用：用户报「扫描很慢」时先看是哪一段） */
let stageMark = 0;
let stageLog: string[] = [];

function stage(name: string) {
  const now = Date.now();
  stageLog.push(`${name} ${now - stageMark}ms`);
  stageMark = now;
}

function setPhase(phase: ScanPhase, done = 0, total = 0) {
  progress = { phase, done, total, startedAt: progress.startedAt };
}

function beginScan() {
  progress = { phase: 'walk', done: 0, total: 0, startedAt: Date.now() };
  stageMark = Date.now();
  stageLog = [];
}

function doneScan() {
  // 完成后把 done/total 清零：避免界面在最后一帧显示「写入索引 53/53」这类残留
  progress = { ...progress, phase: 'done', done: 0, total: 0 };
}

function failScan() {
  progress = { phase: 'idle', done: 0, total: 0, startedAt: 0 };
}

/** 是否正在扫描。并发扫描只会互相拖死（同一个库、单线程），所以入口要拦。 */
export function isScanRunning(): boolean {
  return progress.phase !== 'idle' && progress.phase !== 'done';
}

export function scanProgress(): ScanProgress {
  return {
    phase: progress.phase,
    done: progress.done,
    total: progress.total,
    elapsedMs: progress.startedAt ? Date.now() - progress.startedAt : 0,
    running: isScanRunning(),
  };
}

/* ------------------------------------------------------------------ */

interface EnrichStats {
  audioWithMeta: number;
  audioReused: number;
  audioParsed: number;
  textIndexed: number;
  errors: number;
}

/**
 * 补全音频元数据与文本内容（不写库）。
 *
 * 分两遍：先把所有需要解析的音频文件收集起来并发跑（IO 等待为主），
 * 再顺序补文本、拼作品。顺序跑单个作品会把并发收益吃掉。
 * `reuse` 里命中的音频不再打开文件——这是全量重建从几十秒降到几百毫秒的关键。
 */
async function enrichAll(
  worksIn: TagWork[],
  reuse: Map<string, { size: number; mtime: number; meta: AudioMeta }>,
): Promise<{ works: IngestWork[] } & EnrichStats> {
  let audioReused = 0;
  const pending: IngestFile[] = [];

  for (const g of worksIn) {
    for (const f of g.files) {
      if (f.role !== 'audio') continue;
      const cached = reuse.get(f.path);
      if (cached && cached.size === f.size && cached.mtime === Math.round(f.mtime)) {
        f.meta = cached.meta;
        audioReused++;
      } else {
        pending.push(f);
      }
    }
  }

  let audioParsed = 0;
  if (pending.length) {
    setPhase('meta', 0, pending.length);
    await mapLimit(pending, META_CONCURRENCY, async (f) => {
      f.meta = await readAudioMeta(f.path, f.ext);
      audioParsed++;
      setPhase('meta', audioParsed, pending.length);
    });
  }

  // 文本也先并发读完再拼作品：顺序 readFileSync 会在扫描期间把事件循环占住，
  // 界面上就是「进度条不动、点啥都没反应」。
  let textIndexed = 0;
  let errors = 0;
  const textPending = worksIn.flatMap((g) =>
    g.files.filter((f) => f.role !== 'audio' && TEXT_ROLES.has(f.role) && f.size <= TEXT_MAX_BYTES),
  );
  if (textPending.length) {
    setPhase('text', 0, textPending.length);
    let textDone = 0;
    await mapLimit(textPending, TEXT_CONCURRENCY, async (f) => {
      try {
        f.textContent = decodeText(await readFile(f.path)).slice(0, TEXT_MAX_CHARS);
        textIndexed++;
      } catch {
        errors++;
      }
      textDone++;
      setPhase('text', textDone, textPending.length);
    });
  }

  const works: IngestWork[] = [];
  let audioWithMeta = 0;
  for (const g of worksIn) {
    const files: IngestFile[] = [];
    for (const f of g.files) {
      const ing: IngestFile = { ...f };
      if (f.role === 'audio' && ing.meta) audioWithMeta++;
      files.push(ing);
    }
    works.push({
      artist: g.artist,
      title: g.title,
      status: g.status,
      workKey: g.workKey,
      folderPath: g.folderPath,
      files,
    });
  }

  return { works, audioWithMeta, audioReused, audioParsed, textIndexed, errors };
}

/** 用户手改过 status 的作品，重扫时不重新推导分类（overrides 里有值就尊重它） */
function hasStatusOverride(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    return Object.prototype.hasOwnProperty.call(o, 'status');
  } catch {
    return false;
  }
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
  opts: ScanOptions = {},
): Promise<ScanResult> {
  const t0 = Date.now();
  beginScan();
  try {
    const result = await collectByTags(roots, levels, store.extTypeMap(), (dirs) => setPhase('walk', dirs, 0));
    stage('walk');
    // 全量重建也复用库里已有的元数据：没变的文件不重新打开
    const reuse = opts.reparseAudio ? new Map() : store.audioMetaByPath();
    const e = await enrichAll(result.works, reuse);
    stage(`enrich(复用 ${e.audioReused} / 解析 ${e.audioParsed})`);
    setPhase('write', 0, e.works.length);
    store.rebuild(e.works);
    stage('write');
    console.log(`[scan full] ${stageLog.join(' · ')}`);

    const scannedAt = new Date().toISOString();
    store.setMeta('last_scan', scannedAt);
    store.setMeta('last_scan_suggestions', JSON.stringify(result.suggestions));
    doneScan();

    return {
      rootsScanned: roots,
      files: result.stats.files,
      works: e.works.length,
      audioWithMeta: e.audioWithMeta,
      textIndexed: e.textIndexed,
      errors: e.errors,
      durationMs: Date.now() - t0,
      scannedAt,
      suggestions: result.suggestions,
      mode: 'full',
      changed: e.works.length,
      reused: 0,
      removed: 0,
      audioReused: e.audioReused,
      audioParsed: e.audioParsed,
    };
  } catch (err) {
    failScan();
    throw err;
  }
}

/**
 * 增量扫描：只重读「文件集合/大小/修改时间」发生变化的作品，
 * 未变化的作品直接复用库内数据；已取消标记的目录对应的作品会被移除。
 * 目录遍历与 stat 是必须的（判断变化），但不读音频/文本内容。
 *
 * `reparseAudio` 时所有作品都按「已变化」处理（强制重读元数据）。
 */
export async function scanIncremental(
  store: Store,
  roots: string[],
  levels: Record<string, FolderLevel>,
  opts: ScanOptions = {},
): Promise<ScanResult> {
  const t0 = Date.now();
  beginScan();
  try {
    const result = await collectByTags(roots, levels, store.extTypeMap(), (dirs) => setPhase('walk', dirs, 0));
    stage('walk');

    const alive = new Set<string>();
    const pendingWorks: TagWork[] = [];
    let reused = 0;

    for (const g of result.works) {
      alive.add(g.folderPath);
      if (!opts.reparseAudio) {
        const existingId = store.workIdByFolder(g.folderPath);
        if (existingId != null) {
          const row = store.getWork(existingId);
          // 「分类变了」也算变：用户新标/改了分类目录后，重扫要把新分类写进作品
          if (row && sameSignature(row.assets, g.files) && (row.status === g.status || hasStatusOverride(row.overrides))) {
            reused++;
            continue;
          }
        }
      }
      pendingWorks.push(g);
    }
    stage(`compare(复用 ${reused} / 待解析 ${pendingWorks.length})`);

    // 变动的作品一起并发解析，再逐个写库（写库是同步的，必须留在主线程）
    const reuse = opts.reparseAudio ? new Map<string, { size: number; mtime: number; meta: AudioMeta }>() : store.audioMetaByPath();
    const e = await enrichAll(pendingWorks, reuse);
    stage(`enrich(复用 ${e.audioReused} / 解析 ${e.audioParsed})`);
    setPhase('write', 0, e.works.length);
    for (const w of e.works) store.replaceWork(w);
    stage('write');

    let removed = 0;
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
    doneScan();
    console.log(`[scan incremental] ${stageLog.join(' · ')}`);

    return {
      rootsScanned: roots,
      files: result.stats.files,
      works: result.works.length,
      audioWithMeta: e.audioWithMeta,
      textIndexed: e.textIndexed,
      errors: e.errors,
      durationMs: Date.now() - t0,
      scannedAt,
      suggestions: result.suggestions,
      mode: 'incremental',
      changed: e.works.length,
      reused,
      removed,
      audioReused: e.audioReused,
      audioParsed: e.audioParsed,
    };
  } catch (err) {
    failScan();
    throw err;
  }
}
