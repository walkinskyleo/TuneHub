<script setup lang="ts" generic="T extends ImagePreviewItem">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import type { ImagePreviewItem } from '../../types/media';

const props = withDefaults(defineProps<{ items: T[]; label?: string }>(), { label: '图片预览' });
const open = defineModel<boolean>('open', { default: false });
const index = defineModel<number>('index', { default: -1 });

const count = computed(() => props.items.length);
const current = computed(() => props.items[index.value] ?? null);

/** 载入中 / 载入失败：别让用户对着一块空白等 */
const loading = ref(false);
const failed = ref(false);
const imgEl = ref<HTMLImageElement | null>(null);

watch(
  () => [open.value, current.value?.src] as const,
  async ([isOpen, src]) => {
    if (!isOpen || !src) return;
    loading.value = true;
    failed.value = false;
    await nextTick();
    // 缓存命中的图不会再触发 load，自己查一次
    const img = imgEl.value;
    if (img?.complete) {
      if (img.naturalWidth > 0) loading.value = false;
      else onImageError();
    }
  },
  { immediate: true },
);

function onImageError() {
  loading.value = false;
  failed.value = true;
}

/** 预取前后两张：翻页时基本不用等 */
watch(
  () => [open.value, index.value, count.value] as const,
  ([isOpen, i, n]) => {
    if (!isOpen || n < 2) return;
    for (const step of [-1, 1]) {
      const item = props.items[(i + step + n) % n];
      if (item?.src) new Image().src = item.src;
    }
  },
  { immediate: true },
);

watch(
  () => [open.value, count.value, index.value] as const,
  ([isOpen, n, i]) => {
    if (!isOpen) return;
    if (n <= 0) {
      open.value = false;
      return;
    }
    if (i < 0 || i >= n) index.value = 0;
  },
);

function go(delta: number) {
  const n = count.value;
  if (n <= 1) return;
  index.value = (index.value + delta + n) % n;
}
const prev = () => go(-1);
const next = () => go(1);

/* Esc 由组件自己关闭：不依赖 Dialog 的层级判断，也不会冒泡到详情层把它一起关掉 */
function onKeydown(e: KeyboardEvent) {
  if (!open.value || e.key !== 'Escape') return;
  e.preventDefault();
  open.value = false;
}
onMounted(() => window.addEventListener('keydown', onKeydown, true));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true));
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="ipp-overlay" />
      <DialogContent class="ipp-content" @keydown.left.prevent="prev" @keydown.right.prevent="next">
        <DialogTitle class="ipp-title">{{ current?.caption || label }}</DialogTitle>

        <template v-if="current">
          <button v-if="count > 1" type="button" class="ipp-nav ipp-prev" aria-label="上一张" title="上一张（←）" @click="prev">
            ‹
          </button>

          <div class="ipp-stage">
            <img
              ref="imgEl"
              :key="current.src"
              class="ipp-img"
              :class="{ 'is-loading': loading }"
              :src="current.src"
              :alt="current.alt ?? ''"
              @load="loading = false"
              @error="onImageError"
            />
            <span v-if="loading" class="ipp-spinner" aria-hidden="true"></span>
            <p v-else-if="failed" class="ipp-failed">这张图打不开</p>
          </div>

          <button v-if="count > 1" type="button" class="ipp-nav ipp-next" aria-label="下一张" title="下一张（→）" @click="next">
            ›
          </button>

          <div class="ipp-bar">
            <span class="ipp-caption" :title="current.caption">{{ current.caption }}</span>
            <span v-if="current.sub" class="ipp-sub">{{ current.sub }}</span>
            <span class="ipp-count">{{ index + 1 }} / {{ count }}</span>
            <slot name="actions" :item="current" :index="index" />
          </div>
        </template>

        <DialogClose class="ipp-close" aria-label="关闭预览" title="关闭（Esc）">✕</DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* 看图器是「刻意反色」的深色层：不跟皮肤、也不跟明暗走，
   只用 tokens.css 的遮罩族（--scrim 基色 / --scrim-ink 前景）派生，避免主题改色时被带跑。 */
.ipp-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  background: color-mix(in srgb, var(--scrim) 78%, transparent);
  backdrop-filter: blur(4px);
}
.ipp-content {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal-content);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 100px 88px;
  outline: none;
}
.ipp-title {
  position: absolute;
  top: 16px;
  left: 50%;
  max-width: 56vw;
  margin: 0;
  transform: translateX(-50%);
  overflow: hidden;
  color: color-mix(in srgb, var(--scrim-ink) 72%, transparent);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 图片舞台：占满预览区，载入时先在正中间转圈 */
.ipp-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}
.ipp-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: var(--r-lg);
  background: var(--scrim);
  box-shadow: 0 24px 70px color-mix(in srgb, var(--scrim) 55%, transparent);
  transition: opacity 0.16s ease;
}
/* 还没解码完时先透明，避免出现半张图的跳动 */
.ipp-img.is-loading {
  opacity: 0;
}
.ipp-spinner {
  position: absolute;
  width: 28px;
  height: 28px;
  border: 2px solid color-mix(in srgb, var(--scrim-ink) 18%, transparent);
  border-top-color: color-mix(in srgb, var(--scrim-ink) 85%, transparent);
  border-radius: 50%;
  animation: ipp-spin 0.8s linear infinite;
}
@keyframes ipp-spin {
  to {
    transform: rotate(360deg);
  }
}
.ipp-failed {
  margin: 0;
  color: color-mix(in srgb, var(--scrim-ink) 72%, transparent);
  font-size: var(--fs-sm);
}
@media (prefers-reduced-motion: reduce) {
  .ipp-img {
    transition: none;
  }
  .ipp-spinner {
    animation-duration: 2.4s;
  }
}
/* 上一张 / 下一张：预览区左右两侧垂直居中 */
.ipp-nav {
  position: absolute;
  top: 50%;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 68px;
  transform: translateY(-50%);
  border: 1px solid color-mix(in srgb, var(--scrim-ink) 14%, transparent);
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--scrim) 72%, transparent);
  color: var(--scrim-ink);
  font-size: 26px;
  line-height: 1;
  cursor: pointer;
}
.ipp-prev { left: 22px; }
.ipp-next { right: 22px; }
.ipp-nav:hover {
  background: color-mix(in srgb, var(--scrim-ink) 16%, transparent);
  border-color: color-mix(in srgb, var(--scrim-ink) 26%, transparent);
}
.ipp-nav:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* 关闭：右上角 */
.ipp-close {
  position: absolute;
  top: 14px;
  right: 18px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--scrim-ink) 16%, transparent);
  border-radius: var(--r-full);
  background: color-mix(in srgb, var(--scrim) 72%, transparent);
  color: var(--scrim-ink);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}
.ipp-close:hover { background: color-mix(in srgb, var(--scrim-ink) 18%, transparent); }
.ipp-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ipp-bar {
  position: absolute;
  bottom: 16px;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100vw - 48px);
  padding: 8px 14px;
  transform: translateX(-50%);
  border: 1px solid color-mix(in srgb, var(--scrim-ink) 10%, transparent);
  border-radius: var(--r-lg);
  background: color-mix(in srgb, var(--scrim) 86%, transparent);
  color: var(--scrim-ink);
  font-size: var(--fs-xs);
}
.ipp-caption { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ipp-sub { flex: none; color: color-mix(in srgb, var(--scrim-ink) 60%, transparent); }
.ipp-count { flex: none; color: color-mix(in srgb, var(--scrim-ink) 60%, transparent); font-variant-numeric: tabular-nums; }
/* 让父级通过 actions 插槽放的操作按钮沿用同一套外观 */
.ipp-bar :slotted(.ipp-btn) {
  flex: none;
  height: var(--h-sm);
  padding: 0 var(--sp-3);
  border: 1px solid color-mix(in srgb, var(--scrim-ink) 18%, transparent);
  border-radius: var(--r-full);
  background: color-mix(in srgb, var(--scrim-ink) 10%, transparent);
  color: var(--scrim-ink);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.ipp-bar :slotted(.ipp-btn:hover) { background: color-mix(in srgb, var(--scrim-ink) 20%, transparent); }
</style>
