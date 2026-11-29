import type { AppConfig } from './config.js';
import type { Store } from './db.js';

/** 路径比较：统一分隔符并忽略大小写（Windows 语义）。 */
function norm(p: string): string {
  return p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
}

export function isWithin(target: string, root: string): boolean {
  const t = norm(target);
  const r = norm(root);
  return t === r || t.startsWith(r + '\\');
}

export function withinAnyRoot(target: string, roots: string[]): boolean {
  return roots.some((r) => isWithin(target, r));
}

/**
 * 资料库目录的权威来源：
 * - 一旦 folders 表被初始化过（roots_initialized=1），以表中的 root 标记为准；
 * - 否则回退到 config.json 的 roots（兼容旧库/首次启动）。
 */
export function effectiveRoots(cfg: AppConfig, store: Store): string[] {
  if (store.getMeta('roots_initialized') === '1') return store.rootsFromFolders();
  return cfg.roots;
}
