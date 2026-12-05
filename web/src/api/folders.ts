import { fetch, j } from './client';
import type { FolderLevel, FolderMark, FsDrives, FsList, HierarchyInfo } from './types';

/** 文件夹：层级标记、目录浏览、在系统里打开、标记/忽略目录。 */
export const foldersApi = {
  hierarchy() {
    return fetch('/api/hierarchy').then((r) => j<HierarchyInfo>(r));
  },
  /** `anywhere`：选目录对话框用，允许浏览资料库之外的目录（只读列目录） */
  fsList(path: string, opts: { anywhere?: boolean } = {}) {
    const q = new URLSearchParams({ path });
    if (opts.anywhere) q.set('anywhere', '1');
    return fetch(`/api/fs/list?${q}`).then((r) => j<FsList>(r));
  },
  fsDrives() {
    return fetch('/api/fs/drives').then((r) => j<FsDrives>(r));
  },
  /** 在系统资源管理器里打开目录 */
  revealFolder(path: string) {
    return fetch('/api/fs/reveal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }).then((r) => j<{ ok: true; path: string }>(r));
  },
  tag(items: { path: string; level: FolderLevel; label?: string | null; classificationId?: number | null }[]) {
    return fetch('/api/fs/tag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    }).then((r) => j<{ ok: boolean; updated: number; marks: FolderMark[] }>(r));
  },
  untag(path: string) {
    return fetch(`/api/fs/tag?path=${encodeURIComponent(path)}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: boolean; marks: FolderMark[] }>(r),
    );
  },
  ignoreFolder(path: string, ignored: boolean) {
    return fetch('/api/fs/ignore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, ignored }),
    }).then((r) => j<{ ok: true; marks: FolderMark[] }>(r));
  },
};
