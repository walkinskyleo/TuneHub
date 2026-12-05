import { fetch, j } from './client';
import { toQuery, type AudioQuery } from './query';
import type { AudioListItem, AudioStats, ResolvedAsset } from './types';

/** 音频：音频库列表与播放器队列重解析。 */
export const audioApi = {
  audio(q: AudioQuery = {}) {
    return fetch(`/api/audio?${toQuery(q)}`).then((r) =>
      j<{ total: number; stats: AudioStats; items: AudioListItem[] }>(r),
    );
  },
  /** 播放器队列重解析：按 path/旧 id 找回当前资产（重扫后 asset id 会变） */
  resolveAssets(body: { paths?: string[]; ids?: number[] }) {
    return fetch('/api/assets/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ items: ResolvedAsset[] }>(r));
  },
};
