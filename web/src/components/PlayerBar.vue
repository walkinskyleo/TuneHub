<template>
  <!-- 有当前曲时 <audio> 常驻：手动收起底栏只隐藏界面，卸载它会把正在播的歌一起掐掉 -->
  <audio
    v-if="player.current"
    ref="audioEl"
    class="hidden-audio"
    :key="player.current?.id ?? 'idle'"
    :src="player.current ? api.mediaUrl(player.current.id) : undefined"
    :autoplay="player.autoplay"
    @timeupdate="onTime"
    @loadedmetadata="onLoaded"
    @play="onPlay"
    @pause="onPause"
    @ended="onEnded"
    @error="onAudioError"
  ></audio>

  <div v-if="player.visible" class="playerbar">
    <div class="pb-left">
      <div class="pb-cover">
        <img
          v-if="player.current?.coverAssetId && !coverBroken"
          :src="api.thumbUrl(player.current.coverAssetId, 128)"
          alt=""
          decoding="async"
          @error="coverBroken = true"
        />
        <IconMusic v-else />
      </div>
      <div class="pb-meta">
        <div class="pb-title" :title="player.current?.name">{{ player.current ? player.current.name : '未在播放' }}</div>
        <div class="pb-artist">{{ currentSubtitle }}</div>
      </div>
    </div>

    <div class="pb-center">
      <div class="pb-controls">
        <TooltipRoot>
          <TooltipTrigger as-child>
            <button class="pb-btn pb-mode" @click="player.cycleMode" :aria-label="modeLabel">
              <component :is="modeIcon" />
            </button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">{{ modeLabel }}</TooltipContent></TooltipPortal>
        </TooltipRoot>

        <TooltipRoot>
          <TooltipTrigger as-child>
            <button class="pb-btn" @click="player.prev" :disabled="!player.current" aria-label="上一首"><IconPrev /></button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">上一首</TooltipContent></TooltipPortal>
        </TooltipRoot>

        <TooltipRoot>
          <TooltipTrigger as-child>
            <button
              class="pb-play"
              @click="togglePlay"
              :disabled="!player.current"
              :aria-label="player.playing ? '暂停' : '播放'"
            >
              <IconPause v-if="player.playing" />
              <IconPlay v-else />
            </button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">{{ player.playing ? '暂停' : '播放' }}</TooltipContent></TooltipPortal>
        </TooltipRoot>

        <TooltipRoot>
          <TooltipTrigger as-child>
            <button class="pb-btn" @click="player.next()" :disabled="!player.current" aria-label="下一首"><IconNext /></button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">下一首</TooltipContent></TooltipPortal>
        </TooltipRoot>
      </div>

      <div class="pb-progress">
        <span class="t">{{ fmt(seekDragging ? (seek[0] ?? 0) : player.currentTime) }}</span>
        <SliderRoot
          :model-value="seek"
          :min="0"
          :max="Math.max(player.duration, 1)"
          :step="0.1"
          :disabled="!player.current"
          class="slider"
          aria-label="播放进度"
          @update:model-value="onSeekInput"
          @value-commit="onSeekCommit"
        >
          <SliderTrack class="slider-track"><SliderRange class="slider-range" /></SliderTrack>
          <SliderThumb class="slider-thumb" />
        </SliderRoot>
        <span class="t">{{ fmt(player.duration) }}</span>
      </div>
    </div>

    <div class="pb-right">
      <div class="pb-pop" ref="volRef">
        <TooltipRoot>
          <TooltipTrigger as-child>
            <button
              class="pb-btn"
              :class="{ active: showVol }"
              @click="toggleVol"
              aria-label="音量"
            >
              <IconMute v-if="player.silent" />
              <IconVolume v-else />
            </button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">音量</TooltipContent></TooltipPortal>
        </TooltipRoot>

        <div v-if="showVol" class="vol-pop" @click.stop>
          <div class="vol-val">{{ player.volPct }}</div>
          <SliderRoot
            :model-value="volModel"
            :min="0"
            :max="1"
            :step="0.01"
            orientation="vertical"
            class="v-slider"
            aria-label="音量"
            @update:model-value="onVolInput"
          >
            <SliderTrack class="slider-track"><SliderRange class="slider-range" /></SliderTrack>
            <SliderThumb class="slider-thumb" />
          </SliderRoot>
          <button class="pb-btn tiny" @click="player.toggleMute">{{ player.muted ? '取消静音' : '静音' }}</button>
        </div>
      </div>

      <div class="pb-pop" ref="listRef">
        <TooltipRoot>
          <TooltipTrigger as-child>
            <button class="pb-btn" :class="{ active: showList }" @click="toggleList" aria-label="播放列表">
              <IconList />
            </button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">播放列表</TooltipContent></TooltipPortal>
        </TooltipRoot>

        <div v-if="showList" class="queue-pop" @click.stop>
          <div class="queue-head">
            <span>播放列表</span>
            <span class="qh-right">
              <span class="qh-count">{{ player.queue.length }} 首</span>
              <button class="qh-clear" @click="onClear">清空</button>
            </span>
          </div>
          <ScrollArea v-if="player.queue.length" class="queue-sa">
            <ul class="queue-list">
              <li
                v-for="(a, i) in player.queue"
                :key="a.id"
                :class="{ on: i === player.index }"
                :title="a.title && a.title !== a.name ? `${a.name} · ${a.title}` : a.name"
                @click="player.playAt(i)"
              >
                <span class="qi">{{ i + 1 }}</span>
                <span class="qn">{{ a.name }}</span>
                <span class="qd">{{ a.duration ? fmt(a.duration) : '' }}</span>
                <button
                  class="qx"
                  type="button"
                  :aria-label="`从播放列表移除 ${a.name}`"
                  title="从播放列表移除"
                  @click.stop="onRemove(i)"
                >
                  <IconX />
                </button>
              </li>
            </ul>
          </ScrollArea>
          <div v-else class="queue-empty">播放列表为空</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  SliderRange,
  SliderRoot,
  SliderThumb,
  SliderTrack,
  TooltipContent,
  TooltipPortal,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui';
import IconPlay from '~icons/ph/play';
import IconPause from '~icons/ph/pause';
import IconPrev from '~icons/ph/skip-back';
import IconNext from '~icons/ph/skip-forward';
import IconVolume from '~icons/ph/speaker-high';
import IconMute from '~icons/ph/speaker-slash';
import IconMusic from '~icons/ph/music-note';
import IconList from '~icons/ph/list';
import IconX from '~icons/ph/x';
import IconOrder from '~icons/ph/list-dashes';
import IconLoop from '~icons/ph/repeat';
import IconShuffle from '~icons/ph/shuffle';
import IconOne from '~icons/ph/repeat-once';
import { api } from '../api';
import ScrollArea from './ui/ScrollArea.vue';
import { MODE_LABEL, usePlayerStore } from '../stores/player';
import { pushToast } from '../stores/toast';
import { appBus } from '../core/events';

const player = usePlayerStore();

const audioEl = ref<HTMLAudioElement | null>(null);
const seek = ref<number[]>([0]);
/** reka-ui 的 Slider 要数组；音量真值存在 store 里并持久化 */
const volModel = computed(() => [player.volume]);
const seekDragging = ref(false);
const coverBroken = ref(false);
/** 视频播放器打开时暂停音频的订阅句柄 */
let offVideoPlay: (() => void) | null = null;

const showVol = ref(false);
const showList = ref(false);
const volRef = ref<HTMLElement | null>(null);
const listRef = ref<HTMLElement | null>(null);

const modeLabel = computed(() => MODE_LABEL[player.mode]);
const modeIcon = computed(() =>
  player.mode === 'loop'
    ? IconLoop
    : player.mode === 'shuffle'
      ? IconShuffle
      : player.mode === 'one'
        ? IconOne
        : IconOrder
);
/** 播放栏第二行：艺人 · 作品名（作品名和音频名相同就不重复） */
const currentSubtitle = computed(() => {
  const c = player.current;
  if (!c) return '在作品库选一首歌';
  const artist = c.artist || '未署艺人';
  return c.title && c.title !== c.name ? `${artist} · ${c.title}` : artist;
});

function fmt(sec: number): string {
  if (!sec || !isFinite(sec)) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** play() 被浏览器策略拒绝时给个能看懂的提示；其它错误交给 <audio> 的 error 事件 */
function safePlay(a: HTMLAudioElement) {
  a.play().catch((e: unknown) => {
    if (!(e instanceof DOMException) || e.name !== 'NotAllowedError') return;
    pushToast('自动播放被拦截，点一下播放键继续', 'info');
  });
}

/** 把 store 里的音量/静音同步到 <audio>（偏好改一次、组件不需要知道） */
function applyVolume() {
  const a = audioEl.value;
  if (!a) return;
  a.volume = player.volume;
  a.muted = player.muted;
}
watch([() => player.volume, () => player.muted], applyVolume);

/** 点当前曲时 DOM 不会重建（key 没变），靠 store 的 playNonce 补一次 play() */
watch(
  () => player.playNonce,
  () => {
    const a = audioEl.value;
    if (!a || !a.src) return;
    safePlay(a);
  },
  { flush: 'post' },
);

/** 行内播放键发来的暂停命令 */
watch(
  () => player.pauseNonce,
  () => {
    audioEl.value?.pause();
  },
  { flush: 'post' },
);

/** 切歌时把拖拽预览也归零；playing/时长由 store 对 current 的监听统一重置 */
watch(
  () => player.current?.id,
  () => {
    seek.value = [0];
    seekDragging.value = false;
    coverBroken.value = false;
  },
);

function onTime(e: Event) {
  if (e.target !== audioEl.value) return;
  const a = audioEl.value;
  if (!a) return;
  player.setProgress(a.currentTime);
  if (!seekDragging.value) seek.value = [a.currentTime];
}

function onLoaded(e: Event) {
  if (e.target !== audioEl.value) return;
  const a = audioEl.value;
  if (!a) return;
  player.setDuration(a.duration || 0);
  player.setProgress(0);
  seek.value = [0];
  applyVolume();
  // 兜底校正：如果 play 事件漏接，至少让按钮和真实 paused 一致
  player.setPlaying(!a.paused);
}

function onPlay(e: Event) {
  if (e.target !== audioEl.value) return;
  player.setPlaying(true);
}

function onPause(e: Event) {
  if (e.target !== audioEl.value) return;
  player.setPlaying(false);
}

function onSeekInput(v: number[] | undefined) {
  if (!v) return;
  seekDragging.value = true;
  seek.value = v;
}

function onSeekCommit(v: number[]) {
  seekDragging.value = false;
  const a = audioEl.value;
  if (!a || !a.src) return;
  try {
    a.currentTime = v?.[0] ?? 0;
  } catch {
    /* 媒体尚未就绪 */
  }
}

/** 一首播完：单曲循环原地重播，其它模式走「自动下一首」 */
function onEnded(e: Event) {
  if (e.target !== audioEl.value) return;
  if (player.mode === 'one') {
    const a = audioEl.value;
    if (a) {
      player.setPlaying(false);
      try {
        a.currentTime = 0;
      } catch {
        /* ignore */
      }
      safePlay(a);
    }
    return;
  }
  player.next(true);
}

/** 清空播放列表并停止（播放栏会自动收起） */
function onClear() {
  audioEl.value?.pause();
  player.clearQueue();
  showList.value = false;
}

/** 移除单曲；正在播当前曲时让下一首接着播，暂停状态则保持暂停 */
function onRemove(i: number) {
  player.removeAt(i, player.playing);
}

/**
 * 当前曲的媒体加载失败（文件被删、重扫后 id 失效）：移出列表，
 * 按原来的播放意图跳过；连坏多首会逐首清掉，不会一直卡在错误上。
 */
function onAudioError(e: Event) {
  const a = audioEl.value;
  if (e.target !== a || !a || !player.current) return;
  player.setPlaying(false);
  const code = a.error?.code;
  // 1 = 主动中断，2 = 网络问题：可能只是本地服务抖了一下，保留条目让用户重试
  if (code !== MediaError.MEDIA_ERR_DECODE && code !== MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
    pushToast(`「${player.current.name}」播放失败，请稍后重试`, 'error');
    return;
  }
  const failed = player.current;
  player.removeAt(player.index, player.autoplay);
  pushToast(`「${failed.name}」已无法播放，已从播放列表移除`, 'error');
}

function onVolInput(v: number[] | undefined) {
  if (!v) return;
  player.setVolume(v[0] ?? 1);
}

function togglePlay() {
  const a = audioEl.value;
  if (!a) return;
  if (a.paused) safePlay(a);
  else a.pause();
}

function toggleVol() {
  showVol.value = !showVol.value;
  if (showVol.value) showList.value = false;
}

function toggleList() {
  showList.value = !showList.value;
  if (showList.value) showVol.value = false;
}

/** 点击浮层与按钮之外的任何地方，收起浮层 */
function onDocDown(e: PointerEvent) {
  const t = e.target as Node | null;
  if (!t) return;
  if (showVol.value && volRef.value && !volRef.value.contains(t)) showVol.value = false;
  if (showList.value && listRef.value && !listRef.value.contains(t)) showList.value = false;
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocDown, true);
  offVideoPlay = appBus.on('video:open', () => audioEl.value?.pause());
  void player.revalidateQueue();
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocDown, true);
  offVideoPlay?.();
  offVideoPlay = null;
});
</script>
