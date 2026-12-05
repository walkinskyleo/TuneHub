import { fetch, j } from './client';
import { toQuery, type WorkQuery } from './query';
import type {
  Artist,
  ArtistCount,
  BatchTagsResult,
  TagRef,
  WorkDetail,
  WorkOptions,
  WorkPatch,
  WorkRow,
  WorkScanResult,
} from './types';

/** 作品与艺人：列表、详情、重扫、封面、标签与批量编辑。 */
export const worksApi = {
  works(q: WorkQuery = {}) {
    return fetch(`/api/works?${toQuery(q)}`).then((r) => j<{ total: number; items: WorkRow[] }>(r));
  },
  work(id: number) {
    return fetch(`/api/works/${id}`).then((r) => j<WorkDetail>(r));
  },
  /** 只重扫当前作品目录及所有子目录，更新文件清单与音频属性 */
  rescanWork(id: number) {
    return fetch(`/api/works/${id}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<WorkScanResult>(r));
  },
  /** 改作品：只传要改的字段；空字符串表示清空该字段 */
  updateWork(id: number, patch: WorkPatch) {
    return fetch(`/api/works/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).then((r) => j<{ ok: true; work: WorkRow }>(r));
  },
  /** 手动选封面：assetId 必须是这个作品里的图片；选择会跨重扫保留 */
  setWorkCover(id: number, assetId: number) {
    return fetch(`/api/works/${id}/cover`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId }),
    }).then((r) => j<{ ok: true; work: WorkDetail }>(r));
  },
  /** 整体替换作品标签，返回最新标签。 */
  setWorkTags(id: number, tagIds: number[]) {
    return fetch(`/api/works/${id}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tagIds }),
    }).then((r) => j<{ ok: true; tags: TagRef[] }>(r));
  },
  /** 批量设置艺人；artist=null 表示清空，新名字自动登记。 */
  setWorksArtist(workIds: number[], artist: string | null) {
    return fetch('/api/works/batch-artist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workIds, artist }),
    }).then((r) => j<{ ok: true; updated: number; artist: string | null }>(r));
  },
  /** 批量增删标签：保留每个作品原有标签，只动 add/remove 指定的标签。 */
  setWorksTags(workIds: number[], addTagIds: number[], removeTagIds: number[]) {
    return fetch('/api/works/batch-tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workIds, addTagIds, removeTagIds }),
    }).then((r) => j<BatchTagsResult>(r));
  },
  workOptions() {
    return fetch('/api/works/options').then((r) => j<WorkOptions>(r));
  },
  artists() {
    return fetch('/api/artists').then((r) => j<ArtistCount[]>(r));
  },
  createArtist(name: string) {
    return fetch('/api/artists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }).then((r) => j<{ ok: true; item: Artist }>(r));
  },
  updateArtist(id: number, name: string) {
    return fetch(`/api/artists/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }).then((r) => j<{ ok: true; item: Artist; updatedWorks: number }>(r));
  },
  deleteArtist(id: number) {
    return fetch(`/api/artists/${id}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: true; item: Artist; clearedWorks: number }>(r),
    );
  },
};
