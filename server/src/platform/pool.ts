
/**
 * 并发原语。只有 IO 等待型的活儿用它（stat、读元数据、读文件），
 * 不要用它包写库：better-sqlite3 是同步的，并发写没有收益。
 */

/** 有并发上限的 map，保持顺序、控制同时在跑的任务数。 */
export async function mapLimit<T, R = void>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!items.length) return [];
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * 从环境变量读并发度，非法值一律回落到默认值。
 * legacyName 是改名前的变量名（MM_*）：新变量没设时读旧的，老用户的调参不失效。
 */
export function concurrencyFromEnv(name: string, fallback: number, legacyName?: string): number {
  const raw = process.env[name] ?? (legacyName ? process.env[legacyName] : undefined);
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}
