import { SystemPart } from './system.js';
import type { BatchSummary, OperationKind, OperationRow, OperationStatus } from './types.js';

/**
 * 整理操作日志：每次动文件写一行，`batch_id` 把一批串起来。
 * 撤销就是按这张表倒着走；所有写盘的来龙去脉都留在这里。
 */
export abstract class OrganizePart extends SystemPart {
  addOperation(op: {
    batchId: string;
    kind: OperationKind;
    fromPath?: string | null;
    toPath?: string | null;
    status?: OperationStatus;
    error?: string | null;
  }): number {
    const r = this.db
      .prepare(
        `INSERT INTO operations(batch_id, kind, from_path, to_path, status, error, created_at)
         VALUES(?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        op.batchId,
        op.kind,
        op.fromPath ?? null,
        op.toPath ?? null,
        op.status ?? 'success',
        op.error ?? null,
        new Date().toISOString(),
      );
    return Number(r.lastInsertRowid);
  }

  /** 按执行顺序返回一批操作（撤销时反过来走） */
  listBatchOperations(batchId: string): OperationRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, batch_id AS batchId, kind, from_path AS fromPath, to_path AS toPath,
                status, error, created_at AS createdAt, undone_at AS undoneAt
           FROM operations WHERE batch_id=? ORDER BY id ASC`,
      )
      .all(batchId) as OperationRow[];
    return rows;
  }

  markOperationUndone(id: number): void {
    this.db
      .prepare("UPDATE operations SET status='undone', undone_at=? WHERE id=? AND status='success'")
      .run(new Date().toISOString(), id);
  }

  /** 文件改名/移动后，把它的资产标签一起挪到新路径（标签按路径关联） */
  moveAssetTags(from: string, to: string): void {
    this.db
      .prepare("UPDATE tag_refs SET object_key=? WHERE object_type='asset' AND object_key=?")
      .run(to, from);
  }

  /** 还在回收站里、可以还原的删除操作，新的在前 */
  listTrashOperations(): OperationRow[] {
    return this.db
      .prepare(
        `SELECT id, batch_id AS batchId, kind, from_path AS fromPath, to_path AS toPath,
                status, error, created_at AS createdAt, undone_at AS undoneAt
           FROM operations WHERE kind='trash' AND status='success' ORDER BY id DESC`,
      )
      .all() as OperationRow[];
  }

  getOperation(id: number): OperationRow | null {
    const row = this.db
      .prepare(
        `SELECT id, batch_id AS batchId, kind, from_path AS fromPath, to_path AS toPath,
                status, error, created_at AS createdAt, undone_at AS undoneAt
           FROM operations WHERE id=?`,
      )
      .get(id) as OperationRow | undefined;
    return row ?? null;
  }

  /** 回收站被清空：文件已交给系统回收站，这条不能再还原 */
  markOperationEmptied(id: number): void {
    this.db
      .prepare("UPDATE operations SET status='emptied', undone_at=? WHERE id=? AND status='success'")
      .run(new Date().toISOString(), id);
  }

  /** 最近的整理批次，界面用来给「撤销这一批」留入口 */
  listRecentBatches(limit = 10): BatchSummary[] {
    const rows = this.db
      .prepare(
        `SELECT batch_id AS batchId,
                SUM(CASE WHEN status IN ('success','undone','emptied') THEN 1 ELSE 0 END) AS done,
                SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,
                SUM(CASE WHEN status IN ('undone','emptied') THEN 1 ELSE 0 END) AS undoneCount,
                MIN(created_at) AS createdAt
           FROM operations
          GROUP BY batch_id
          ORDER BY MIN(id) DESC
          LIMIT ?`,
      )
      .all(Math.max(1, Math.min(limit, 50))) as Array<{
      batchId: string;
      done: number;
      failed: number;
      undoneCount: number;
      createdAt: string;
    }>;
    return rows.map((r) => ({
      batchId: r.batchId,
      done: r.done ?? 0,
      failed: r.failed ?? 0,
      // 做过的操作里全部被撤销过，才算「这一批已撤销」
      undone: (r.done ?? 0) > 0 && (r.undoneCount ?? 0) >= (r.done ?? 0),
      createdAt: r.createdAt,
    }));
  }
}
