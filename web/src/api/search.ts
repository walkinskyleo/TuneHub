import { fetch, j } from './client';
import type { TextAsset, TextHit, TextListItem, WorkRow } from './types';

/** 搜索与文本：全局搜索、文本库列表/正文、多文本对比。 */
export const searchApi = {
  search(q: string) {
    return fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => j<{ works: WorkRow[]; textHits: TextHit[] }>(r));
  },
  textList(q?: string, limit = 100, offset = 0) {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    p.set('limit', String(limit));
    p.set('offset', String(offset));
    return fetch(`/api/text?${p.toString()}`).then((r) =>
      j<{ total: number; items: TextListItem[] }>(r),
    );
  },
  text(id: number) {
    return fetch(`/api/text/${id}`).then((r) => j<TextAsset>(r));
  },
  compare(ids: number[]) {
    return fetch('/api/text/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    }).then((r) => j<TextAsset[]>(r));
  },
};
