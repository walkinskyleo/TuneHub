export interface WorkQuery {
  q?: string;
  artist?: string;
  artistMissing?: number;
  tag?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface AssetQuery {
  q?: string;
  role?: string;
  source?: string;
  root?: string;
  classificationId?: number;
  tag?: string;
  limit?: number;
  offset?: number;
}

export interface AudioQuery {
  q?: string;
  artist?: string;
  artistMissing?: number;
  tag?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

/** 列表查询参数统一序列化：null/undefined/空串忽略，0 和 false 保留 */
export function toQuery(params: object): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    p.set(k, String(v));
  }
  return p.toString();
}
