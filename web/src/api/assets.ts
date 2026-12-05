import { fetch, j } from './client';
import { toQuery, type AssetQuery } from './query';
import type { AssetLibraryResult, TagRef } from './types';

/** 资产：资料库列表、按路径打标签、批量标签、在系统里定位/打开。 */
export const assetsApi = {
  assets(q: AssetQuery = {}) {
    return fetch(`/api/assets?${toQuery(q)}`).then((r) => j<AssetLibraryResult>(r));
  },
  setAssetTags(path: string, tagIds: number[]) {
    return fetch('/api/assets/tags', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, tagIds }),
    }).then((r) => j<{ ok: true; tags: TagRef[] }>(r));
  },
  batchAssetTags(paths: string[], addTagIds: number[], removeTagIds: number[]) {
    return fetch('/api/assets/batch-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths, addTagIds, removeTagIds }),
    }).then((r) => j<{ ok: true; updated: number; added: number; removed: number }>(r));
  },
  /** 在系统资源管理器里定位这个素材（选中文件） */
  revealAsset(id: number) {
    return fetch(`/api/assets/${id}/reveal`, { method: 'POST' }).then((r) => j<{ ok: true; path: string }>(r));
  },
  /** 用系统默认程序打开这个素材（视频交给系统播放器）；`picker` 表示系统只能弹「打开方式」 */
  openAsset(id: number) {
    return fetch(`/api/assets/${id}/open`, { method: 'POST' }).then((r) =>
      j<{ ok: true; path: string; picker?: boolean }>(r),
    );
  },
};
