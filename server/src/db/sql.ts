
/**
 * SQL 小工具：只放「拼语句时反复用到的片段」，不放表结构（见 types.ts）。
 */

/** LIKE 模式：把用户输入里的通配符转义掉，再配 ESCAPE '\' 使用。 */
export function likeArg(s: string): string {
  return `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** 作品查询的公共 SELECT：派生值 + 用户覆盖值合并成对外字段。 */
export const WORK_COLS = `
  id, artist,
  COALESCE(manual_title, title) AS title,
  work_key,
  work_key AS folder_path,
  asset_count, cover_asset_id, total_duration, updated_at, created_at`;

/** 生成 `?, ?, ?` 占位符；配合 chunk 分块，避免超过 SQLite 变量上限 */
export function placeholders(n: number): string {
  return new Array(n).fill('?').join(', ');
}

/** 按固定大小切分，给 `IN (...)` 用 */
export function chunk<T>(items: T[], size = 500): T[][] {
  if (items.length <= size) return [items];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
