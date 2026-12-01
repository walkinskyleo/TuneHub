<script setup lang="ts" generic="T extends ImagePreviewItem">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import type { ImagePreviewItem } from './image-preview';

const props = withDefaults(defineProps<{ items: T[]; label?: string }>(), { label: '图片预览' });
const open = defineModel<boolean>('open', { default: false });
const index = defineModel<number>('index', { default: -1 });

const count = computed(() => props.items.length);
const current = computed(() => props.items[index.value] ?? null);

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
          <img class="ipp-img" :src="current.src" :alt="current.alt ?? ''" />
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
.ipp-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  background: rgba(10, 12, 16, 0.78);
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
  color: rgba(255, 255, 255, 0.72);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ipp-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: var(--r-lg);
  background: #111317;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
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
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: var(--r-md);
  background: rgba(22, 24, 29, 0.72);
  color: #fff;
  font-size: 26px;
  line-height: 1;
  cursor: pointer;
}
.ipp-prev { left: 22px; }
.ipp-next { right: 22px; }
.ipp-nav:hover { background: rgba(255, 255, 255, 0.16); border-color: rgba(255, 255, 255, 0.26); }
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
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: rgba(22, 24, 29, 0.72);
  color: #fff;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}
.ipp-close:hover { background: rgba(255, 255, 255, 0.18); }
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
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: var(--r-lg);
  background: rgba(22, 24, 29, 0.86);
  color: #fff;
  font-size: var(--fs-xs);
}
.ipp-caption { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ipp-sub { flex: none; color: rgba(255, 255, 255, 0.6); }
.ipp-count { flex: none; color: rgba(255, 255, 255, 0.6); font-variant-numeric: tabular-nums; }
/* 让父级通过 actions 插槽放的操作按钮沿用同一套外观 */
.ipp-bar :slotted(.ipp-btn) {
  flex: none;
  height: var(--h-sm);
  padding: 0 var(--sp-3);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: var(--r-full);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: var(--fs-xs);
  cursor: pointer;
}
.ipp-bar :slotted(.ipp-btn:hover) { background: rgba(255, 255, 255, 0.2); }
</style>
