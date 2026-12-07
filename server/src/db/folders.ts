import { dirname } from 'node:path';
import { Db } from './connection.js';
import type { FolderLevel, FolderMark } from '../core/types.js';
/** 目录标记：资料库根 / 分类 / 作品目录，以及忽略标记。 */
export abstract class FoldersPart extends Db {
  // ---- folders（资料库 / 分类 / 作品标记） ----
  listFolders(): FolderMark[] {
    const rows = this.db
      .prepare(
        'SELECT path, level, label, parent_path AS parentPath, ord, category_id AS categoryId, ignored FROM folders ORDER BY path',
      )
      .all() as Array<Omit<FolderMark, 'ignored'> & { ignored: number }>;
    return rows.map((r) => ({ ...r, ignored: r.ignored === 1 }));
  }

  folderMap(): Record<string, FolderMark['level']> {
    const m: Record<string, FolderMark['level']> = {};
    for (const f of this.listFolders()) m[f.path] = f.level;
    return m;
  }

  ignoredFolders(): Set<string> {
    const rows = this.db.prepare('SELECT path FROM folders WHERE ignored=1').all() as { path: string }[];
    return new Set(rows.map((r) => r.path));
  }

  /** 只取某个目录的直接子项标记：目录浏览用，别为此全量读 folders */
  foldersUnder(parentPath: string): Map<string, FolderMark> {
    const rows = this.db
      .prepare(
        `SELECT path, level, label, parent_path AS parentPath, ord, category_id AS categoryId, ignored
           FROM folders WHERE parent_path=?`,
      )
      .all(parentPath) as Array<Omit<FolderMark, 'ignored'> & { ignored: number }>;
    const map = new Map<string, FolderMark>();
    for (const r of rows) map.set(r.path, { ...r, ignored: r.ignored === 1 });
    return map;
  }

  setFolder(
    level: FolderLevel,
    path: string,
    label: string | null,
    parentPath: string | null,
    categoryId: number | null = null,
  ): void {
    // 目录浏览按 parent_path 取直接子项标记；调用方通常只给 path，
    // 这里统一补出父目录，避免标了作品/分类却仍显示「未标记」。
    const parent = parentPath ?? dirname(path);
    this.db
      .prepare(
        `INSERT INTO folders(path, level, label, parent_path, category_id, ignored) VALUES(?, ?, ?, ?, ?, 0)
         ON CONFLICT(path) DO UPDATE SET level = excluded.level, label = COALESCE(excluded.label, folders.label),
                                        parent_path = COALESCE(excluded.parent_path, folders.parent_path),
                                        category_id = excluded.category_id, ignored = 0`,
      )
      .run(path, level, label, parent, categoryId);
  }

  /** 忽略/恢复一个目录：忽略不是分类，只控制扫描是否进入。 */
  setFolderIgnored(path: string, ignored: boolean): void {
    if (ignored) {
      this.db
        .prepare(
          "INSERT INTO folders(path, level, parent_path, ignored) VALUES(?, 'unmarked', ?, 1) ON CONFLICT(path) DO UPDATE SET ignored=1, parent_path=COALESCE(folders.parent_path, excluded.parent_path)",
        )
        .run(path, dirname(path));
      return;
    }
    this.db.prepare('UPDATE folders SET ignored=0 WHERE path=?').run(path);
    // 只为了忽略而建的占位标记，恢复后删掉，避免列表里多一条「未标记」
    this.db
      .prepare(
        "DELETE FROM folders WHERE path=? AND level='unmarked' AND ignored=0 AND label IS NULL AND category_id IS NULL",
      )
      .run(path);
  }

  deleteFolder(path: string): void {
    this.db.prepare('DELETE FROM folders WHERE path=?').run(path);
  }

  rootsFromFolders(): string[] {
    return (
      this.db.prepare("SELECT path FROM folders WHERE level='root' ORDER BY ord, path").all() as { path: string }[]
    ).map((r) => r.path);
  }
}
