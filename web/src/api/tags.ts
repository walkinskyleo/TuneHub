import { fetch, j } from './client';
import type {
  CategorySummary,
  RestoreTagsResult,
  Tag,
  TagClassification,
  TagGroup,
  TagRef,
  TagTone,
  TagsData,
} from './types';

/** 标签：定义读取、分类/分组/标签 CRUD、合并移动、恢复默认。 */
export const tagsApi = {
  /** 全部标签定义（标签分组 + 标签 + 使用计数）。 */
  tags() {
    return fetch('/api/tags').then((r) => j<TagsData>(r));
  },
  /** 分类 CRUD */
  createClassification(body: { name: string; tone?: TagTone }) {
    return fetch('/api/tag-classifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagClassification }>(r));
  },
  updateClassification(id: number, body: { name?: string; tone?: TagTone; sort?: number }) {
    return fetch(`/api/tag-classifications/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagClassification }>(r));
  },
  deleteClassification(id: number) {
    return fetch(`/api/tag-classifications/${id}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: true; groups: number; tags: number }>(r),
    );
  },
  /** 分组 CRUD */
  createTagGroup(body: { classificationId: number; name: string; tone?: TagTone }) {
    return fetch('/api/tag-groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagGroup }>(r));
  },
  updateTagGroup(id: number, body: { name?: string; tone?: TagTone; sort?: number }) {
    return fetch(`/api/tag-groups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: TagGroup }>(r));
  },
  deleteTagGroup(id: number) {
    return fetch(`/api/tag-groups/${id}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: true; movedTags: number }>(r),
    );
  },
  createTag(body: { classificationId: number; name: string; groupId?: number | null }) {
    return fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: Tag }>(r));
  },
  updateTag(id: number, body: { name?: string; groupId?: number | null }) {
    return fetch(`/api/tags/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: Tag }>(r));
  },
  deleteTag(id: number) {
    return fetch(`/api/tags/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: true }>(r));
  },
  mergeTags(sourceId: number, targetId: number) {
    return fetch(`/api/tags/${sourceId}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId }),
    }).then((r) => j<{ ok: true; item: Tag }>(r));
  },
  moveTag(id: number, dir: -1 | 1) {
    return fetch(`/api/tags/${id}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir }),
    }).then((r) => j<{ ok: true }>(r));
  },
  restoreDefaultTags() {
    return fetch('/api/tags/restore-defaults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<RestoreTagsResult>(r));
  },
  category(id: number) {
    return fetch(`/api/categories/${id}`).then((r) => j<CategorySummary>(r));
  },
  /** 容器（文件夹）标签：读取与整体替换。 */
  containerTags(path: string) {
    return fetch(`/api/containers/tags?path=${encodeURIComponent(path)}`).then((r) =>
      j<{ path: string; tags: TagRef[] }>(r),
    );
  },
  setContainerTags(path: string, tagIds: number[]) {
    return fetch('/api/containers/tags', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, tagIds }),
    }).then((r) => j<{ ok: true; tags: TagRef[] }>(r));
  },
};
