import type { AssetRole, AudioMeta } from './types.js';

/**
 * 索引快照：一次「从磁盘 / 从数据库读出」的完整结果，纯数据、无行为。
 *
 * 它是新旧内核之间的**共同语言**：`extract` 从磁盘生成快照，`store` 从数据库
 * 反序列化成同一形状，`diffIndexes` 才能判断两者是否收敛。
 * 快照里不包含 id、updated_at、artist/platform 这类「数据库侧或用户侧」字段——
 * 它们不是磁盘的派生物，混进来会让「收敛」失去意义。
 */

export interface FileSnapshot {
  /** 绝对路径（跨作品唯一，作为文件身份） */
  path: string;
  /** 相对作品目录的路径，`/` 分隔 */
  rel: string;
  ext: string;
  role: AssetRole;
  stem: boolean;
  master: boolean;
  versionTag: string | null;
  baseTitle: string;
  size: number;
  /** ms，已四舍五入到整数（与数据库列一致） */
  mtime: number;
  meta: AudioMeta | null;
  textContent: string | null;
}

export interface WorkSnapshot {
  /** 作品目录绝对路径；v2 里它就是 work_key（路径身份） */
  folderPath: string;
  workKey: string;
  title: string;
  /** 从最近的 category 目录推导出来的分类，不是用户手填值 */
  status: string | null;
  files: FileSnapshot[];
}

export interface IndexSnapshot {
  works: WorkSnapshot[];
}

export interface FileFieldDiff {
  path: string;
  fields: string[];
}

export interface WorkFieldDiff {
  folderPath: string;
  fields: string[];
  filesAdded: string[];
  filesRemoved: string[];
  filesChanged: FileFieldDiff[];
}

export interface IndexDiff {
  worksAdded: string[];
  worksRemoved: string[];
  worksChanged: WorkFieldDiff[];
  totalWorks: { expected: number; actual: number };
  totalFiles: { expected: number; actual: number };
  equality: boolean;
}

export const FILE_FIELDS = [
  'rel',
  'ext',
  'role',
  'stem',
  'master',
  'versionTag',
  'baseTitle',
  'size',
  'mtime',
  'meta',
  'textContent',
] as const;

export const WORK_FIELDS = ['title', 'status'] as const;

const META_KEYS = ['duration', 'sampleRate', 'bitDepth', 'bitrate', 'codec', 'channels'] as const;

/** 只有「有值」的元数据字段参与比较；全空等价于 null（数据库里是一排 NULL）。 */
export function normalizeMeta(meta: AudioMeta | null | undefined): Record<string, number | string> | null {
  if (!meta) return null;
  const out: Record<string, number | string> = {};
  let any = false;
  for (const k of META_KEYS) {
    const v = meta[k];
    if (v === undefined || v === null) continue;
    out[k] = v;
    any = true;
  }
  return any ? out : null;
}

function metaEqual(a: AudioMeta | null, b: AudioMeta | null): boolean {
  return JSON.stringify(normalizeMeta(a)) === JSON.stringify(normalizeMeta(b));
}

function fileFieldsDiffer(expected: FileSnapshot, actual: FileSnapshot): string[] {
  const fields: string[] = [];
  for (const f of FILE_FIELDS) {
    if (f === 'meta') {
      if (!metaEqual(expected.meta, actual.meta)) fields.push(f);
      continue;
    }
    if (expected[f] !== actual[f]) fields.push(f);
  }
  return fields;
}

function workFieldsDiffer(expected: WorkSnapshot, actual: WorkSnapshot): string[] {
  const fields: string[] = [];
  for (const f of WORK_FIELDS) {
    if (expected[f] !== actual[f]) fields.push(f);
  }
  return fields;
}

function fileMap(files: FileSnapshot[]): Map<string, FileSnapshot> {
  const m = new Map<string, FileSnapshot>();
  for (const f of files) m.set(f.path, f);
  return m;
}

/**
 * 比较两份索引快照，按 `folderPath` 对齐作品、按 `path` 对齐文件。
 * 顺序无关；只报告差异，不做修复——修复归 `reconcile`。
 */
export function diffIndexes(expected: IndexSnapshot, actual: IndexSnapshot): IndexDiff {
  const exp = new Map(expected.works.map((w) => [w.folderPath, w]));
  const act = new Map(actual.works.map((w) => [w.folderPath, w]));

  const worksAdded: string[] = [];
  const worksRemoved: string[] = [];
  const worksChanged: WorkFieldDiff[] = [];

  const keys = [...new Set([...exp.keys(), ...act.keys()])].sort();
  for (const key of keys) {
    const e = exp.get(key);
    const a = act.get(key);
    if (!e && a) {
      worksAdded.push(key);
      continue;
    }
    if (e && !a) {
      worksRemoved.push(key);
      continue;
    }
    if (!e || !a) continue;

    const fields = workFieldsDiffer(e, a);
    const ef = fileMap(e.files);
    const af = fileMap(a.files);
    const filesAdded: string[] = [];
    const filesRemoved: string[] = [];
    const filesChanged: FileFieldDiff[] = [];

    for (const [path, f] of ef) {
      const other = af.get(path);
      if (!other) {
        filesRemoved.push(path);
        continue;
      }
      const ff = fileFieldsDiffer(f, other);
      if (ff.length) filesChanged.push({ path, fields: ff });
    }
    for (const path of af.keys()) {
      if (!ef.has(path)) filesAdded.push(path);
    }

    if (fields.length || filesAdded.length || filesRemoved.length || filesChanged.length) {
      filesAdded.sort();
      filesRemoved.sort();
      filesChanged.sort((x, y) => x.path.localeCompare(y.path));
      worksChanged.push({ folderPath: key, fields, filesAdded, filesRemoved, filesChanged });
    }
  }

  const totalFiles = (idx: IndexSnapshot) => idx.works.reduce((n, w) => n + w.files.length, 0);
  return {
    worksAdded: worksAdded.sort(),
    worksRemoved: worksRemoved.sort(),
    worksChanged,
    totalWorks: { expected: expected.works.length, actual: actual.works.length },
    totalFiles: { expected: totalFiles(expected), actual: totalFiles(actual) },
    equality:
      worksAdded.length === 0 &&
      worksRemoved.length === 0 &&
      worksChanged.length === 0 &&
      expected.works.length === actual.works.length &&
      totalFiles(expected) === totalFiles(actual),
  };
}

/** 人类可读的差异摘要（CLI / 测试失败信息 / 日志共用）。 */
export function formatDiff(diff: IndexDiff, limit = 20): string {
  const lines: string[] = [];
  lines.push(
    `works ${diff.totalWorks.expected} vs ${diff.totalWorks.actual} · files ${diff.totalFiles.expected} vs ${diff.totalFiles.actual}`,
  );
  if (diff.equality) {
    lines.push('✓ 两份索引一致');
    return lines.join('\n');
  }
  const shown = diff.worksChanged.slice(0, limit);
  const rest = diff.worksChanged.length - shown.length;
  for (const w of diff.worksAdded) lines.push(`+ work ${w}`);
  for (const w of diff.worksRemoved) lines.push(`- work ${w}`);
  for (const w of shown) {
    const parts: string[] = [];
    if (w.fields.length) parts.push(`字段: ${w.fields.join(',')}`);
    if (w.filesAdded.length) parts.push(`新增文件 ${w.filesAdded.length}`);
    if (w.filesRemoved.length) parts.push(`缺失文件 ${w.filesRemoved.length}`);
    if (w.filesChanged.length) {
      const detail = w.filesChanged
        .slice(0, 5)
        .map((f) => `${f.path.split(/[\\/]/).pop()}: ${f.fields.join(',')}`)
        .join(' | ');
      parts.push(`变化文件 ${w.filesChanged.length}${detail ? ` (${detail})` : ''}`);
    }
    lines.push(`~ ${w.folderPath} — ${parts.join(' · ')}`);
  }
  if (rest > 0) lines.push(`… 还有 ${rest} 个作品存在差异`);
  return lines.join('\n');
}

/** 空索引（便于测试装配）。 */
export function emptyIndex(): IndexSnapshot {
  return { works: [] };
}
