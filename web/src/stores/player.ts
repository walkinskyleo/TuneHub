import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { useStorage } from '@vueuse/core';
import { audioName } from '../utils';
import { api, type ResolvedAsset } from '../api';
import { PREF, createDebouncedPrefStorage, prefStorage } from '../storage';

export interface PlayContext {
  title?: string | null;
  artist?: string | null;
  coverAssetId?: number | null;
}

/** 能进播放列表的最小字段集：AssetRow / AudioListItem 都满足 */
export interface PlaySource {
  id: number;
  base_title?: string | null;
  rel_path?: string | null;
  path?: string | null;
  duration?: number | null;
}

/**
 * 播放列表项：只存展示 + 播放所需的快照。
 *
 * 队列会混合不同作品、不同页面的音频，所以上下文不能像以前那样整条共用；
 * 也不存完整 AssetRow——text_content 可能很大，localStorage 装不下。
 */
export interface PlayTrack {
  id: number;
  /** 播放栏/队列显示：音频文件名去扩展名（保留版本后缀） */
  name: string;
  /** 作品名（不是音频名） */
  title: string;
  artist: string | null;
  coverAssetId: number | null;
  duration: number | null;
  /** 绝对路径：重扫后 asset id 会变，队列靠它重新解析 */
  path: string | null;
}

/** 播放顺序：顺序 / 列表循环 / 随机 / 单曲循环 */
export type PlayMode = 'order' | 'loop' | 'shuffle' | 'one';

export const PLAY_MODES: PlayMode[] = ['order', 'loop', 'shuffle', 'one'];

export const MODE_LABEL: Record<PlayMode, string> = {
  order: '顺序播放',
  loop: '列表循环',
  shuffle: '随机播放',
  one: '单曲循环',
};

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function positiveInt(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function positiveNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/** 资产 → 队列项。name 是音频名，title 是作品名。 */
function toTrack(a: PlaySource, ctx: PlayContext = {}): PlayTrack {
  const name = audioName(a) || `音频 #${a.id}`;
  return {
    id: a.id,
    name,
    title: text(ctx.title) || name,
    artist: text(ctx.artist) || null,
    coverAssetId: positiveInt(ctx.coverAssetId),
    duration: positiveNumber(a.duration),
    path: text(a.path) || null,
  };
}

/** localStorage 不可信：过滤坏项、按 id 去重，避免界面拿到 undefined。 */
function sanitizeTracks(raw: unknown): PlayTrack[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: PlayTrack[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = positiveInt(o.id);
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    const name = text(o.name) || text(o.title) || `音频 #${id}`;
    out.push({
      id,
      name,
      title: text(o.title) || name,
      artist: text(o.artist) || null,
      coverAssetId: positiveInt(o.coverAssetId),
      duration: positiveNumber(o.duration),
      path: text(o.path) || null,
    });
  }
  return out;
}

/**
 * 播放器状态（Pinia）。
 *
 * 播放列表和选中位置是用户数据，由 store 用 `useStorage` 持久化（音量、顺序、静音同一套）；
 * `autoplay` 只表示「下一次切歌要不要出声」，不落盘——否则一启动就会自动播放。
 */
export const usePlayerStore = defineStore('player', () => {
  const queue = useStorage<PlayTrack[]>(PREF.playerQueue, [], prefStorage);
  const index = useStorage<number>(PREF.playerIndex, -1, prefStorage);
  const autoplay = ref(false);
  /** 每次「现在就开始播」递增：点当前曲时 DOM 不会重建，PlayerBar 靠它补一次 play() */
  const playNonce = ref(0);
  /** 行内暂停：递增后 PlayerBar watch 到并暂停 <audio> */
  const pauseNonce = ref(0);

  /** 实际播放状态（不落盘）：<audio> 事件写入，全站唯一真相源 */
  const playing = ref(false);
  const currentTime = ref(0);
  const duration = ref(0);

  const current = computed(() => queue.value[index.value] ?? null);

  const mode = useStorage<PlayMode>(PREF.playerMode, 'loop', prefStorage);
  /** 音量拖动频繁，落盘加 100ms 防抖；界面音量本身实时生效 */
  const volumeStorage = createDebouncedPrefStorage(100);
  const volume = useStorage<number>(PREF.playerVolume, 1, volumeStorage);
  const muted = useStorage<boolean>(PREF.playerMuted, false, prefStorage);
  /**
   * 手动收起底栏（顶栏 查看 → 播放器）；和「列表为空自动收起」各自独立，两个条件都满足才显示。
   * 收起只影响界面：<audio> 不卸载，正在播的歌照常继续。
   */
  const barHidden = useStorage<boolean>(PREF.playerBarHidden, false, prefStorage);

  // 修复上次异常退出留下的坏数据：越界的选中位置视作「未在播放」
  queue.value = sanitizeTracks(queue.value);
  if (!Number.isInteger(index.value) || index.value < -1 || index.value >= queue.value.length) {
    index.value = -1;
  }

  const visible = computed(() => queue.value.length > 0 && !barHidden.value);
  const volPct = computed(() => `${Math.round(volume.value * 100)}%`);
  const silent = computed(() => muted.value || volume.value === 0);

  /**
   * 切歌/清空时先把播放状态归零。
   * 旧 <audio> 卸载时可能晚一步发 pause/ended 事件，PlayerBar 用事件源守卫丢弃它们，
   * 新元素真正开始播放后，再由 play 事件把 playing 置回 true。
   */
  watch(
    () => current.value?.id,
    () => {
      playing.value = false;
      currentTime.value = 0;
      duration.value = 0;
    },
  );

  function setPlaying(v: boolean) {
    playing.value = !!v;
  }

  /** 秒数；NaN / 负数一律按 0 处理，避免进度条被坏数据带崩。 */
  function setProgress(seconds: number) {
    currentTime.value = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  }

  function setDuration(seconds: number) {
    duration.value = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  }

  /** 行内暂停命令：PlayerBar listen 后暂停当前 <audio>。 */
  function requestPause() {
    pauseNonce.value += 1;
  }

  function indexOf(id: number): number {
    return queue.value.findIndex((t) => t.id === id);
  }

  /** 记一次「开始播放」意图：新曲靠 autoplay，点当前曲靠 playNonce 补一次 play() */
  function startPlay() {
    autoplay.value = true;
    playNonce.value += 1;
  }

  /** 只加入、不切歌；返回是否真的新增（重复时返回 false，界面据此提示）。 */
  function addTrack(a: PlaySource, ctx: PlayContext = {}): boolean {
    if (indexOf(a.id) >= 0) return false;
    queue.value.push(toTrack(a, ctx));
    return true;
  }

  /** 点播放：不在列表就追加，已在列表就跳过去；都从当前曲开始出声。 */
  function playTrack(a: PlaySource, ctx: PlayContext = {}) {
    let i = indexOf(a.id);
    if (i < 0) {
      queue.value.push(toTrack(a, ctx));
      i = queue.value.length - 1;
    }
    index.value = i;
    startPlay();
  }

  /**
   * 播放一组音频（作品页「播放全部」）：按给定顺序补齐缺失项，
   * 然后从这组的第一首开始播；列表里原有的其它歌不丢。
   */
  function playTracks(list: PlaySource[], ctx: PlayContext = {}) {
    if (!list.length) return;
    for (const a of list) {
      if (indexOf(a.id) < 0) queue.value.push(toTrack(a, ctx));
    }
    const first = indexOf(list[0].id);
    index.value = first < 0 ? 0 : first;
    startPlay();
  }

  /**
   * 启动时重解析持久化队列：重扫会重建 assets，旧 id 会失效。
   * 优先按绝对路径匹配，旧数据没有 path 时退回 id；找不到的条目丢弃。
   */
  async function revalidateQueue() {
    if (!queue.value.length) return;
    const old = queue.value.slice();
    const oldCurrent = current.value;
    const oldIndex = index.value;
    try {
      // 每批 200 条：paths + ids 不超过接口 500 的上限
      const rows: ResolvedAsset[] = [];
      for (let i = 0; i < old.length; i += 200) {
        const batch = old.slice(i, i + 200);
        const paths = [...new Set(batch.map((t) => t.path).filter((p): p is string => !!p))];
        const ids = [...new Set(batch.map((t) => t.id).filter((n) => Number.isInteger(n) && n > 0))];
        if (!paths.length && !ids.length) continue;
        const { items } = await api.resolveAssets({ paths, ids });
        rows.push(...items);
      }
      // 请求期间用户已开始播放、切歌或增删队列：不动当前队列，避免打断操作
      if (playing.value || index.value !== oldIndex) return;
      if (queue.value.length !== old.length || queue.value.some((t, i) => t.id !== old[i]?.id)) return;
      const byPath = new Map(rows.map((r) => [r.path, r]));
      const byId = new Map(rows.map((r) => [r.id, r]));
      const next: PlayTrack[] = [];
      for (const t of old) {
        const hit = (t.path ? byPath.get(t.path) : undefined) ?? byId.get(t.id);
        if (!hit) continue;
        next.push(
          toTrack(hit, {
            title: hit.work_title,
            artist: hit.artist,
            coverAssetId: hit.cover_asset_id,
          }),
        );
      }
      queue.value = next;
      const cur = oldCurrent
        ? next.findIndex((t) => (!!oldCurrent.path && t.path === oldCurrent.path) || t.id === oldCurrent.id)
        : -1;
      index.value = cur >= 0 ? cur : -1;
    } catch {
      /* 本地服务暂时不可用：保留原队列，下次启动再试 */
    }
  }

  /** 切到下一个模式：顺序 → 列表循环 → 随机 → 单曲循环 → 顺序 */
  function cycleMode(): PlayMode {
    const i = PLAY_MODES.indexOf(mode.value);
    mode.value = PLAY_MODES[(i + 1) % PLAY_MODES.length] ?? 'loop';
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
   * @param auto true 表示由上一首自然播完触发：顺序模式播到最后一首就停；
   *   列表循环模式则回到第一首继续。
   */
  function next(auto = false) {
    const n = queue.value.length;
    if (!n) return;
    const shouldPlay = auto || playing.value;
    if (mode.value === 'shuffle') {
      index.value = randomIndex();
      if (shouldPlay) startPlay();
      else autoplay.value = false;
      return;
    }
    const i = index.value + 1;
    if (i >= n) {
      if (auto && mode.value === 'order') {
        index.value = -1;
        autoplay.value = false;
        return;
      }
      index.value = 0;
    } else {
      index.value = i;
    }
    if (shouldPlay) startPlay();
    else autoplay.value = false;
  }

  function prev() {
    const n = queue.value.length;
    if (!n) return;
    const shouldPlay = playing.value;
    if (mode.value === 'shuffle') {
      index.value = randomIndex();
    } else if (index.value < 0) {
      index.value = 0;
    } else {
      index.value = (index.value - 1 + n) % n;
    }
    if (shouldPlay) startPlay();
    else autoplay.value = false;
  }

  /** 跳到队列里的第 i 首 */
  function playAt(i: number) {
    if (!queue.value.length) return;
    index.value = Math.max(0, Math.min(i, queue.value.length - 1));
    startPlay();
  }

  /**
   * 删除一首。
   *
   * - 删的是当前曲之前的：`index--`，当前曲不重载；
   * - 删的是当前曲且后面还有：顺位选中下一首，`keepPlaying` 决定它播不播；
   * - 删的是当前曲且已在末尾：停止，不回头播上一首。
   */
  function removeAt(i: number, keepPlaying = false) {
    const n = queue.value.length;
    if (!Number.isInteger(i) || i < 0 || i >= n) return;
    const wasCurrent = i === index.value;
    queue.value.splice(i, 1);
    const m = queue.value.length;
    if (!m) {
      index.value = -1;
      autoplay.value = false;
      return;
    }
    if (i < index.value) {
      index.value -= 1;
      return;
    }
    if (!wasCurrent) return;
    if (i >= m) {
      index.value = -1;
      autoplay.value = false;
      return;
    }
    index.value = i;
    if (keepPlaying) startPlay();
    else autoplay.value = false;
  }

  /** 清空播放列表并停止播放（播放栏随之隐藏） */
  function clearQueue() {
    queue.value = [];
    index.value = -1;
    autoplay.value = false;
  }

  function setVolume(v: number) {
    volume.value = Math.max(0, Math.min(1, v));
  }

  function toggleMute() {
    muted.value = !muted.value;
  }

  /** 收起 / 展开播放栏；不碰播放状态 */
  function setBarHidden(v: boolean) {
    barHidden.value = !!v;
  }

  return {
    current,
    queue,
    index,
    autoplay,
    playNonce,
    pauseNonce,
    mode,
    volume,
    muted,
    playing,
    currentTime,
    duration,
    barHidden,
    visible,
    volPct,
    silent,
    setPlaying,
    setProgress,
    setDuration,
    requestPause,
    revalidateQueue,
    addTrack,
    playTrack,
    playTracks,
    cycleMode,
    next,
    prev,
    playAt,
    removeAt,
    clearQueue,
    setVolume,
    toggleMute,
    setBarHidden,
  };
});
