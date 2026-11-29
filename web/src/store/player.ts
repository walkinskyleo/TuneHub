import { reactive } from 'vue';
import type { AssetRow } from '../api';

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

interface PlayerState {
  current: AssetRow | null;
  queue: AssetRow[];
  index: number;
  title: string | null;
  artist: string | null;
  coverAssetId: number | null;
  mode: PlayMode;
}

export const player = reactive<PlayerState>({
  current: null,
  queue: [],
  index: -1,
  title: null,
  artist: null,
  coverAssetId: null,
  mode: 'order',
});

export function playAsset(a: AssetRow, ctx: PlayContext = {}) {
  player.queue = [a];
  player.index = 0;
  player.current = a;
  player.title = ctx.title ?? a.base_title ?? null;
  player.artist = ctx.artist ?? null;
  player.coverAssetId = ctx.coverAssetId ?? null;
}

export function playQueue(list: AssetRow[], start: number, ctx: PlayContext = {}) {
  player.queue = list;
  player.index = Math.max(0, Math.min(start, list.length - 1));
  player.current = list[player.index] ?? null;
  player.title = ctx.title ?? player.current?.base_title ?? null;
  player.artist = ctx.artist ?? null;
  player.coverAssetId = ctx.coverAssetId ?? null;
}

/** 切到下一个模式：顺序 → 随机 → 单曲循环 → 顺序 */
export function cycleMode(): PlayMode {
  const i = PLAY_MODES.indexOf(player.mode);
  player.mode = PLAY_MODES[(i + 1) % PLAY_MODES.length] ?? 'order';
  return player.mode;
}

function randomIndex(): number {
  const n = player.queue.length;
  if (n <= 1) return 0;
  let i = player.index;
  while (i === player.index) i = Math.floor(Math.random() * n);
  return i;
}

/**
 * 下一首。
 * @param auto true 表示由上一首自然播完触发：顺序模式播到最后一首就停，不回头。
 */
export function next(auto = false) {
  const n = player.queue.length;
  if (!n) return;
  if (player.mode === 'shuffle') {
    player.index = randomIndex();
  } else {
    const i = player.index + 1;
    if (i >= n) {
      if (auto) {
        player.current = null;
        player.index = -1;
        return;
      }
      player.index = 0;
    } else {
      player.index = i;
    }
  }
  player.current = player.queue[player.index] ?? null;
}

export function prev() {
  const n = player.queue.length;
  if (!n) return;
  if (player.mode === 'shuffle') {
    player.index = randomIndex();
  } else {
    player.index = (player.index - 1 + n) % n;
  }
  player.current = player.queue[player.index] ?? null;
}

/** 跳到队列里的第 i 首（保留当前作品的标题/艺术家/封面上下文） */
export function playAt(i: number) {
  if (!player.queue.length) return;
  player.index = Math.max(0, Math.min(i, player.queue.length - 1));
  player.current = player.queue[player.index] ?? null;
}

/** 清空播放列表并停止播放（播放栏随之隐藏） */
export function clearQueue() {
  player.queue = [];
  player.index = -1;
  player.current = null;
  player.title = null;
  player.artist = null;
  player.coverAssetId = null;
}
