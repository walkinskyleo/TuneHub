import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { useStorage } from '@vueuse/core';
import type { AssetRow } from '../api';
import { PREF, prefStorage } from '../storage';

export interface PlayContext {
  title?: string | null;
  artist?: string | null;
  coverAssetId?: number | null;
}

/** 播放顺序：顺序 / 随机 / 单曲循环 */
export type PlayMode = 'order' | 'shuffle' | 'one';

export const PLAY_MODES: PlayMode[] = ['order', 'shuffle', 'one'];

export const MODE_LABEL: Record<PlayMode, string> = {
  order: '顺序播放',
  shuffle: '随机播放',
  one: '单曲循环',
};

/**
 * 播放器状态（Pinia）。
 *
 * 队列与当前曲目只存在内存里（刷新即清空，避免重启后指向已删文件）；
 * 音量、静音、播放顺序是用户偏好，用 localStorage 持久化。
 */
export const usePlayerStore = defineStore('player', () => {
  const current = ref<AssetRow | null>(null);
  const queue = ref<AssetRow[]>([]);
  const index = ref(-1);
  const title = ref<string | null>(null);
  const artist = ref<string | null>(null);
  const coverAssetId = ref<number | null>(null);

  const mode = useStorage<PlayMode>(PREF.playerMode, 'order', prefStorage);
  const volume = useStorage<number>(PREF.playerVolume, 1, prefStorage);
  const muted = useStorage<boolean>(PREF.playerMuted, false, prefStorage);

  const visible = computed(() => !!current.value || queue.value.length > 0);
  const volPct = computed(() => `${Math.round(volume.value * 100)}%`);
  const silent = computed(() => muted.value || volume.value === 0);

  function playAsset(a: AssetRow, ctx: PlayContext = {}) {
    queue.value = [a];
    index.value = 0;
    current.value = a;
    title.value = ctx.title ?? a.base_title ?? null;
    artist.value = ctx.artist ?? null;
    coverAssetId.value = ctx.coverAssetId ?? null;
  }

  function playQueue(list: AssetRow[], start: number, ctx: PlayContext = {}) {
    queue.value = list;
    index.value = Math.max(0, Math.min(start, list.length - 1));
    current.value = list[index.value] ?? null;
    title.value = ctx.title ?? current.value?.base_title ?? null;
    artist.value = ctx.artist ?? null;
    coverAssetId.value = ctx.coverAssetId ?? null;
  }

  /** 切到下一个模式：顺序 → 随机 → 单曲循环 → 顺序 */
  function cycleMode(): PlayMode {
    const i = PLAY_MODES.indexOf(mode.value);
    mode.value = PLAY_MODES[(i + 1) % PLAY_MODES.length] ?? 'order';
    return mode.value;
  }

  function randomIndex(): number {
    const n = queue.value.length;
    if (n <= 1) return 0;
    let i = index.value;
    while (i === index.value) i = Math.floor(Math.random() * n);
    return i;
  }

  /**
   * 下一首。
   * @param auto true 表示由上一首自然播完触发：顺序模式播到最后一首就停，不回头。
   */
  function next(auto = false) {
    const n = queue.value.length;
    if (!n) return;
    if (mode.value === 'shuffle') {
      index.value = randomIndex();
    } else {
      const i = index.value + 1;
      if (i >= n) {
        if (auto) {
          current.value = null;
          index.value = -1;
          return;
        }
        index.value = 0;
      } else {
        index.value = i;
      }
    }
    current.value = queue.value[index.value] ?? null;
  }

  function prev() {
    const n = queue.value.length;
    if (!n) return;
    if (mode.value === 'shuffle') {
      index.value = randomIndex();
    } else {
      index.value = (index.value - 1 + n) % n;
    }
    current.value = queue.value[index.value] ?? null;
  }

  /** 跳到队列里的第 i 首（保留当前作品的标题/艺术家/封面上下文） */
  function playAt(i: number) {
    if (!queue.value.length) return;
    index.value = Math.max(0, Math.min(i, queue.value.length - 1));
    current.value = queue.value[index.value] ?? null;
  }

  /** 清空播放列表并停止播放（播放栏随之隐藏） */
  function clearQueue() {
    queue.value = [];
    index.value = -1;
    current.value = null;
    title.value = null;
    artist.value = null;
    coverAssetId.value = null;
  }

  function setVolume(v: number) {
    volume.value = Math.max(0, Math.min(1, v));
  }

  function toggleMute() {
    muted.value = !muted.value;
  }

  return {
    current,
    queue,
    index,
    title,
    artist,
    coverAssetId,
    mode,
    volume,
    muted,
    visible,
    volPct,
    silent,
    playAsset,
    playQueue,
    cycleMode,
    next,
    prev,
    playAt,
    clearQueue,
    setVolume,
    toggleMute,
  };
});
