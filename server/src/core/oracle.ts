import type { AssetRow, Store, WorkRow } from './db.js';
import type { AudioMeta } from './types.js';
import { buildIndex } from './extract.js';
import type { BuildIndexInput, BuildIndexResult, EnrichStats, DiscoveryResult } from './extract.js';
import type { FileSnapshot, IndexSnapshot, WorkSnapshot } from './snapshot.js';

/**
 * Oracle：直接从磁盘算出「索引应该长什么样」，不经过数据库、不复用旧状态。
 *
 * 它是新内核的**独立参照物**：
 * - 全量重建后读库得到快照 A，oracle 得到快照 B，`diffIndexes(A, B)` 必须为空；
 * - reconcile 的收敛性测试也拿它当答案。
 * 因此它必须与 reconcile 走**不同的实现**（这里是一次性全量构建，reconcile 是按 scope 增量），
 * 否则两边同错就测不出来。
 */

export interface OracleResult extends BuildIndexResult {
  index: IndexSnapshot;
}

export async function buildOracle(input: BuildIndexInput): Promise<OracleResult> {
  const result = await buildIndex(input);
  return { ...result, index: { works: result.works } };
}

/** 只取快照，供测试与 CLI 直接比较。 */
export async function buildOracleIndex(input: BuildIndexInput): Promise<IndexSnapshot> {
  const { index } = await buildOracle(input);
  return index;
}

/* ------------------------------------------------------------------ *
 * 数据库 → 快照（新内核与旧内核都能读，形状一致才能比较）
 * ------------------------------------------------------------------ */

function metaFromRow(row: AssetRow): AudioMeta | null {
  if (
    row.duration == null &&
    row.sample_rate == null &&
    row.bit_depth == null &&
    row.bitrate == null &&
    row.codec == null &&
    row.channels == null
  ) {
    return null;
  }
  return {
    duration: row.duration ?? undefined,
    sampleRate: row.sample_rate ?? undefined,
    bitDepth: row.bit_depth ?? undefined,
    bitrate: row.bitrate ?? undefined,
    codec: row.codec ?? undefined,
    channels: row.channels ?? undefined,
  };
}

function fileFromRow(row: AssetRow): FileSnapshot {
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
    meta: metaFromRow(row),
    textContent: row.text_content,
  };
}

export function indexFromStore(store: Store): IndexSnapshot {
  const works = store.db
    .prepare(
      `SELECT id, work_key, COALESCE(manual_title, title) AS title,
              COALESCE(manual_status, derived_status) AS status
         FROM works ORDER BY work_key`,
    )
    .all() as Array<Pick<WorkRow, 'id' | 'work_key' | 'title' | 'status'>>;
  const assets = store.db.prepare('SELECT * FROM assets ORDER BY path').all() as AssetRow[];

  const byWork = new Map<number, AssetRow[]>();
  for (const a of assets) {
    if (a.work_id == null) continue;
    const list = byWork.get(a.work_id);
    if (list) list.push(a);
    else byWork.set(a.work_id, [a]);
  }

  return {
    works: works.map((w) => {
      const snapshot: WorkSnapshot = {
        folderPath: w.work_key,
        workKey: w.work_key,
        title: w.title,
        status: w.status,
        files: (byWork.get(w.id) ?? []).map(fileFromRow),
      };
      return snapshot;
    }),
  };
}

export function formatOracleSummary(result: OracleResult): string {
  const d = result.discovery;
  return [
    `works ${result.works.length}`,
    `dirs ${d.dirs}`,
    `files ${result.works.reduce((n, w) => n + w.files.length, 0)}`,
    `audio 解析 ${result.enrich.audioParsed} / 复用 ${result.enrich.audioReused}`,
    `文本 ${result.enrich.textIndexed}`,
    `错误 ${result.enrich.errors + d.errors.length}`,
    `冲突 ${d.conflicts.length}`,
  ].join(' · ');
}

/** 供 CLI 打印：把 discovery 里不影响快照、但需要人看的告警聚合出来。 */
export interface DiscoveryReport {
  conflicts: DiscoveryResult['conflicts'];
  errors: DiscoveryResult['errors'];
  enrich: EnrichStats;
}
