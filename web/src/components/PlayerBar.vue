<template>
  <div class="playerbar" v-if="visible">
    <audio
      ref="audioEl"
      class="hidden-audio"
      :key="player.current?.id ?? 'idle'"
      :src="player.current ? api.mediaUrl(player.current.id) : undefined"
      autoplay
      @timeupdate="onTime"
      @loadedmetadata="onLoaded"
      @play="isPlaying = true"
      @pause="isPlaying = false"
      @ended="onEnded"
    ></audio>

    <div class="pb-left">
      <div class="pb-cover">
        <img v-if="player.coverAssetId" :src="api.thumbUrl(player.coverAssetId, 128)" alt="" decoding="async" />
        <IconMusic v-else />
      </div>
      <div class="pb-meta">
        <div class="pb-title">{{ player.current ? player.title || fileName(player.current) : '未在播放' }}</div>
        <div class="pb-artist">{{ player.current ? player.artist || '未分类' : '在作品库选一首歌' }}</div>
      </div>
    </div>

    <div class="pb-center">
      <div class="pb-controls">
        <TooltipRoot>
          <TooltipTrigger as-child>
            <button class="pb-btn pb-mode" :class="{ active: player.mode !== 'order' }" @click="player.cycleMode" :aria-label="modeLabel">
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
              :aria-label="isPlaying ? '暂停' : '播放'"
            >
              <IconPause v-if="isPlaying" />
              <IconPlay v-else />
            </button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">{{ isPlaying ? '暂停' : '播放' }}</TooltipContent></TooltipPortal>
        </TooltipRoot>

        <TooltipRoot>
          <TooltipTrigger as-child>
            <button class="pb-btn" @click="player.next()" :disabled="!player.current" aria-label="下一首"><IconNext /></button>
          </TooltipTrigger>
          <TooltipPortal><TooltipContent class="tooltip" :side-offset="6">下一首</TooltipContent></TooltipPortal>
        </TooltipRoot>
      </div>

      <div class="pb-progress">
        <span class="t">{{ fmt(currentTime) }}</span>
        <SliderRoot
          :model-value="seek"
          :min="0"
          :max="Math.max(duration, 1)"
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
        <span class="t">{{ fmt(duration) }}</span>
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
              :aria-label="player.muted ? '取消静音' : '音量'"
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
                @click="player.playAt(i)"
              >
                <span class="qi">{{ i + 1 }}</span>
                <span class="qn">{{ a.base_title || fileName(a) }}</span>
                <span class="qd">{{ a.duration ? fmt(a.duration) : '' }}</span>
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
import IconOrder from '~icons/ph/list-dashes';
import IconShuffle from '~icons/ph/shuffle';
import IconOne from '~icons/ph/repeat-once';
import { api } from '../api';
import ScrollArea from './ui/ScrollArea.vue';
import { MODE_LABEL, usePlayerStore } from '../stores/player';
import { fileName } from '../utils';

const player = usePlayerStore();

const audioEl = ref<HTMLAudioElement | null>(null);
/** 没有正在播放的歌、也没有播放列表时，整条播放栏隐藏 */
const visible = computed(() => !!player.current || player.queue.length > 0);
const isPlaying = ref(false);
const currentTime = ref(0);
const duration = ref(0);
const seek = ref<number[]>([0]);
/** reka-ui 的 Slider 要数组；音量真值存在 store 里并持久化 */
const volModel = computed(() => [player.volume]);
let seekDragging = false;

const showVol = ref(false);
const showList = ref(false);
const volRef = ref<HTMLElement | null>(null);
const listRef = ref<HTMLElement | null>(null);

const modeLabel = computed(() => MODE_LABEL[player.mode]);
const modeIcon = computed(() =>
  player.mode === 'shuffle' ? IconShuffle : player.mode === 'one' ? IconOne : IconOrder
);

function fmt(sec: number): string {
  if (!sec || !isFinite(sec)) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 把 store 里的音量/静音同步到 <audio>（偏好改一次、组件不需要知道） */
function applyVolume() {
  const a = audioEl.value;
  if (!a) return;
  a.volume = player.volume;
  a.muted = player.muted;
}
watch([() => player.volume, () => player.muted], applyVolume);

function onTime() {
  const a = audioEl.value;
  if (!a) return;
  currentTime.value = a.currentTime;
  if (!seekDragging) seek.value = [a.currentTime];
}

function onLoaded() {
  const a = audioEl.value;
  if (!a) return;
  duration.value = a.duration || 0;
  currentTime.value = 0;
  seek.value = [0];
  applyVolume();
}

function onSeekInput(v: number[] | undefined) {
  if (!v) return;
  seekDragging = true;
  seek.value = v;
}

function onSeekCommit(v: number[]) {
  seekDragging = false;
  const a = audioEl.value;
  if (!a || !a.src) return;
  try {
    a.currentTime = v?.[0] ?? 0;
  } catch {
    /* 媒体尚未就绪 */
  }
}

/** 一首播完：单曲循环原地重播，其它模式走「自动下一首」 */
function onEnded() {
  if (player.mode === 'one') {
    const a = audioEl.value;
    if (a) {
      try {
        a.currentTime = 0;
      } catch {
        /* ignore */
      }
      a.play().catch(() => {});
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

function onVolInput(v: number[] | undefined) {
  if (!v) return;
  player.setVolume(v[0] ?? 1);
}

function togglePlay() {
  const a = audioEl.value;
  if (!a) return;
  if (a.paused) a.play().catch(() => {});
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

onMounted(() => document.addEventListener('pointerdown', onDocDown, true));
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocDown, true));
</script>
