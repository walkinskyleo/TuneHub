import { badRequest } from './errors.js';

/**
 * 路由入参小工具：统一「取值 / 转类型 / 报 400」，避免每个 handler 手写一遍
 * `Number(...)` + `if (!Number.isInteger ...) return reply.code(400)...`。
 *
 * 约定：解析失败直接 throw badRequest()，由 app.ts 的 errorHandler 转成 400。
 */

/** 单个 query 值：数组取第一个，空串当 undefined */
export function qText(v: unknown): string | undefined {
  const raw = Array.isArray(v) ? v[0] : v;
  if (raw === undefined || raw === null) return undefined;
  const s = String(raw).trim();
  return s === '' ? undefined : s;
}

/** `1` / `true` / `on` 都算真 */
export function qBool(v: unknown): boolean {
  const s = qText(v)?.toLowerCase();
  return s === '1' || s === 'true' || s === 'on';
}

export function qInt(v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const n = Number(qText(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}

/** 多选 id：支持 `?tag=1&tag=2`、`?tag=1,2`、`?tag=[]`；非法值直接丢弃 */
export function qIdArray(v: unknown): number[] {
  if (v === undefined || v === null) return [];
  const raw = Array.isArray(v) ? v : [v];
  return [
    ...new Set(
      raw
        .flatMap((x) => String(x).split(','))
        .map((x) => Number(x))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
}

/** 路径参数里的正整数 id；非法即 400 */
export function pathId(params: unknown, key = 'id'): number {
  const raw = (params as Record<string, unknown> | undefined)?.[key];
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${key} 必须是正整数`);
  return n;
}

/** 请求体；必须是对象 */
export function readBody(req: { body?: unknown }): Record<string, unknown> {
  const body = req.body;
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) throw badRequest('请求体必须是 JSON 对象');
  return body as Record<string, unknown>;
}

/** 请求体里的正整数数组；`label` 用于报错文案 */
export function bodyIds(v: unknown, label: string): number[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw badRequest(`${label} 必须是正整数数组`);
  if (v.some((x) => !Number.isInteger(x) || (x as number) <= 0)) throw badRequest(`${label} 必须是正整数数组`);
  return v as number[];
}

/** 请求体里的单个正整数 */
export function bodyId(v: unknown, label: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${label} 必须是正整数`);
  return n;
}

/** 请求体里的字符串字段（去空白、截断） */
export function bodyText(v: unknown, label: string, maxLen = 200): string {
  if (typeof v !== 'string') throw badRequest(`${label} 必填`);
  const s = v.trim();
  if (!s) throw badRequest(`${label} 不能为空`);
  if (s.length > maxLen) throw badRequest(`${label} 太长（上限 ${maxLen} 字）`);
  return s;
}
