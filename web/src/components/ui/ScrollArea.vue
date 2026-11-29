<template>
  <div
    class="sarea"
    :class="[`sarea--${axis}`, { 'is-on': active, 'is-dragging': dragging, 'is-v': canY, 'is-h': canX }]"
    :style="{ '--sa-thick': `${thickness}px` }"
  >
    <div ref="view" class="sarea-view" :class="viewClass" @pointerenter="onEnter" @pointerleave="onLeave">
      <slot />
    </div>

    <div v-show="canY" class="sarea-rail sarea-rail--y" @pointerdown="onRailDown('y', $event)">
      <div
        class="sarea-thumb"
        :style="thumbY"
        @pointerdown.stop="onThumbDown('y', $event)"
        @pointermove="onThumbMove"
        @pointerup="onThumbUp"
        @pointercancel="onThumbUp"
      />
    </div>

    <div v-show="canX" class="sarea-rail sarea-rail--x" @pointerdown="onRailDown('x', $event)">
      <div
        class="sarea-thumb"
        :style="thumbX"
        @pointerdown.stop="onThumbDown('x', $event)"
        @pointermove="onThumbMove"
        @pointerup="onThumbUp"
        @pointercancel="onThumbUp"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

/**
 * 组件式滚动区域：原生滚动条隐藏，滑块画在容器自己的 DOM 里。
 * 几何只依赖容器本地的 scrollTop / scrollHeight / clientHeight，
 * 所以不需要监听祖先滚动、窗口变换，也不会被高层弹层压住。
 */
const props = withDefaults(
  defineProps<{
    axis?: 'y' | 'x' | 'both';
    viewClass?: string;
    thickness?: number;
  }>(),
  { axis: 'y', viewClass: '', thickness: 6 },
);

const INSET = 4;
const MIN_LEN = 30;
const LINGER = 900;

const view = ref<HTMLElement | null>(null);
const canY = ref(false);
const canX = ref(false);
const thumbY = ref<Record<string, string>>({ height: '0px', transform: 'translate3d(0, 0, 0)' });
const thumbX = ref<Record<string, string>>({ width: '0px', transform: 'translate3d(0, 0, 0)' });
const active = ref(false);
const dragging = ref(false);

let hovering = false;
let hideTimer: number | undefined;
let frame = 0;
let resizeObserver: ResizeObserver | null = null;
let mutationObserver: MutationObserver | null = null;

type DragState = { axis: 'y' | 'x'; start: number; startScroll: number; ratio: number };
let drag: DragState | null = null;

function trackOf(el: HTMLElement, axis: 'y' | 'x') {
  const size = axis === 'y' ? el.clientHeight : el.clientWidth;
  return Math.max(size - INSET * 2, 0);
}

function thumbLen(track: number, client: number, scroll: number) {
  const raw = Math.round((track * client) / Math.max(scroll, 1));
  return Math.min(Math.max(raw, MIN_LEN), Math.max(track, MIN_LEN));
}

function measure() {
  const el = view.value;
  if (!el) return;

  const scrollH = el.scrollHeight;
  const clientH = el.clientHeight;
  const scrollW = el.scrollWidth;
  const clientW = el.clientWidth;

  const nextY = props.axis !== 'x' && scrollH - clientH > 1;
  const nextX = props.axis !== 'y' && scrollW - clientW > 1;

  if (nextY) {
    const track = trackOf(el, 'y');
    const len = thumbLen(track, clientH, scrollH);
    const max = scrollH - clientH;
    const offset = max > 0 ? Math.round((el.scrollTop / max) * Math.max(track - len, 0)) : 0;
    // 值没变就别写：滚动时这里每帧都会跑到，多余的 ref 写入会白白触发一次组件重渲染
    if (thumbY.value.height !== `${len}px` || thumbY.value.transform !== `translate3d(0, ${offset}px, 0)`) {
      thumbY.value = { height: `${len}px`, transform: `translate3d(0, ${offset}px, 0)` };
    }
  }

  if (nextX) {
    const track = trackOf(el, 'x');
    const len = thumbLen(track, clientW, scrollW);
    const max = scrollW - clientW;
    const offset = max > 0 ? Math.round((el.scrollLeft / max) * Math.max(track - len, 0)) : 0;
    if (thumbX.value.width !== `${len}px` || thumbX.value.transform !== `translate3d(${offset}px, 0, 0)`) {
      thumbX.value = { width: `${len}px`, transform: `translate3d(${offset}px, 0, 0)` };
    }
  }

  if (canY.value !== nextY) canY.value = nextY;
  if (canX.value !== nextX) canX.value = nextX;
}

function scheduleMeasure() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    measure();
  });
}

function concealSoon() {
  if (hideTimer) window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (!hovering && !dragging.value) active.value = false;
  }, LINGER);
}

function reveal() {
  active.value = true;
  concealSoon();
}

function onEnter() {
  hovering = true;
  active.value = true;
  measure();
}

function onLeave() {
  hovering = false;
  concealSoon();
}

function onScroll() {
  reveal();
  // 滚动事件一帧可能来好几次，而 measure 要读 scrollHeight（强制布局）：攒到 rAF 里做一次
  scheduleMeasure();
}

function onThumbDown(axis: 'y' | 'x', e: PointerEvent) {
  const el = view.value;
  if (!el) return;
  e.preventDefault();
  dragging.value = true;
  active.value = true;

  const thumb = e.currentTarget as HTMLElement;
  thumb.setPointerCapture(e.pointerId);

  const track = trackOf(el, axis);
  const len = axis === 'y' ? parseFloat(thumb.style.height || '0') : parseFloat(thumb.style.width || '0');
  const max = axis === 'y' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;

  drag = {
    axis,
    start: axis === 'y' ? e.clientY : e.clientX,
    startScroll: axis === 'y' ? el.scrollTop : el.scrollLeft,
    ratio: max / Math.max(track - len, 1),
  };
}

function onThumbMove(e: PointerEvent) {
  const el = view.value;
  if (!el || !drag) return;
  const pos = drag.axis === 'y' ? e.clientY : e.clientX;
  const next = drag.startScroll + (pos - drag.start) * drag.ratio;
  if (drag.axis === 'y') el.scrollTop = next;
  else el.scrollLeft = next;
  measure();
}

function onThumbUp() {
  dragging.value = false;
  drag = null;
  concealSoon();
}

function onRailDown(axis: 'y' | 'x', e: PointerEvent) {
  const el = view.value;
  if (!el) return;

  const track = trackOf(el, axis);
  const client = axis === 'y' ? el.clientHeight : el.clientWidth;
  const scroll = axis === 'y' ? el.scrollHeight : el.scrollWidth;
  if (scroll - client <= 0) return;

  const rail = e.currentTarget as HTMLElement;
  const rect = rail.getBoundingClientRect();
  const len = thumbLen(track, client, scroll);
  const click = axis === 'y' ? e.clientY - rect.top : e.clientX - rect.left;
  const offset = Math.min(Math.max(click - len / 2, 0), Math.max(track - len, 0));
  const target = (offset / Math.max(track - len, 1)) * (scroll - client);

  if (axis === 'y') el.scrollTo({ top: target, behavior: 'smooth' });
  else el.scrollTo({ left: target, behavior: 'smooth' });
}

onMounted(() => {
  const el = view.value;
  if (!el) return;
  measure();
  el.addEventListener('scroll', onScroll, { passive: true });
  resizeObserver = new ResizeObserver(scheduleMeasure);
  resizeObserver.observe(el);
  mutationObserver = new MutationObserver(scheduleMeasure);
  // 只盯子结构：characterData 会把每个文本节点改动都报上来，虚拟列表滚动时白付利息
  mutationObserver.observe(el, { childList: true, subtree: true });
  window.addEventListener('resize', scheduleMeasure);
});

watch(() => props.axis, scheduleMeasure);

onBeforeUnmount(() => {
  const el = view.value;
  if (el) el.removeEventListener('scroll', onScroll);
  if (hideTimer) window.clearTimeout(hideTimer);
  if (frame) cancelAnimationFrame(frame);
  resizeObserver?.disconnect();
  mutationObserver?.disconnect();
  resizeObserver = null;
  mutationObserver = null;
  window.removeEventListener('resize', scheduleMeasure);
});

/**
 * 把真正的滚动视口暴露出去：虚拟列表之类需要拿 scrollTop / clientHeight
 * 的用法，必须拿到这个元素，而不是外层 .sarea（外层不滚动）。
 */
defineExpose({ view });
</script>
