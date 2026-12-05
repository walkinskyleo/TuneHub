
import { Store } from '../db/index.js';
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
 * 资料库目录的唯一来源：folders 表里 level='root' 的标记。
 * 用户在「文件夹」页标记根目录即写入此表；config.json 不再存 roots。
 */
export function libraryRoots(store: Store): string[] {
  return store.rootsFromFolders();
}
