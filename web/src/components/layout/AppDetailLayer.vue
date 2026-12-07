<template>
  <div v-if="isOverlay" class="detail-layer">
    <div class="detail-bar">
      <div class="detail-bar-left">
        <button
          ref="closeBtn"
          type="button"
          class="detail-bar-close"
          aria-label="关闭详情"
          title="关闭（Esc）"
          @click="closeDetail"
        >
          关闭
        </button>
        <span class="detail-bar-title">作品详情</span>
      </div>
      <div class="detail-nav" role="group" aria-label="切换作品">
        <button
          type="button"
          class="detail-nav-btn"
          :disabled="prevId == null"
          title="上一个作品（Alt+←）"
          @click="goWork(prevId)"
        >
          <IconCaretLeft /> 上一个
        </button>
        <button
          type="button"
          class="detail-nav-btn"
          :disabled="nextId == null"
          title="下一个作品（Alt+→）"
          @click="goWork(nextId)"
        >
          下一个 <IconCaretRight />
        </button>
      </div>
    </div>
    <ScrollArea ref="detailSa">
      <div class="content-inner"><router-view name="overlay" /></div>
    </ScrollArea>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useEventListener } from '@vueuse/core';
import IconCaretLeft from '~icons/ph/caret-left';
import IconCaretRight from '~icons/ph/caret-right';
import ScrollArea from '../ui/ScrollArea.vue';
import { libraryNav } from '../../modules/library/nav';

/**
 * 详情层：盖在内容区上，作品页列表留在下边不卸载，关掉就回到原位置。
 * 打开/关闭、上一个下一个、Esc、Alt+←/→ 这些只在详情层存在时才有意义，
 * 所以逻辑都收在这里，App 只负责把组件放进内容区。
 */
const route = useRoute();
const router = useRouter();

const isOverlay = computed(() => route.meta.overlay === true);
const detailSa = ref<InstanceType<typeof ScrollArea> | null>(null);
const closeBtn = ref<HTMLButtonElement | null>(null);

/** 关闭详情：从列表点进来就回到原列表（浏览器后退），直接打开 /work/:id 则回作品库 */
function closeDetail() {
  const back = (window.history.state as { back?: string | null } | null)?.back;
  if (back) router.back();
  else void router.push('/works');
}

/* ---------- 顶栏的「上一个 / 下一个」：按作品页当前筛选顺序，用 replace 不堆历史 ---------- */
const detailId = computed(() => {
  const raw = route.params.id;
  const id = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(id) ? id : null;
});
const navIndex = computed(() => (detailId.value == null ? -1 : libraryNav.ids.indexOf(detailId.value)));
const prevId = computed(() => (navIndex.value > 0 ? libraryNav.ids[navIndex.value - 1] : null));
const nextId = computed(() => {
  const i = navIndex.value;
  return i >= 0 && i < libraryNav.ids.length - 1 ? libraryNav.ids[i + 1] : null;
});
function goWork(id: number | null) {
  if (id == null) return;
  void router.replace(`/work/${id}`);
}

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (!isOverlay.value || !e.altKey) return;
  if (e.key === 'ArrowLeft' && prevId.value != null) {
    e.preventDefault();
    goWork(prevId.value);
  } else if (e.key === 'ArrowRight' && nextId.value != null) {
    e.preventDefault();
    goWork(nextId.value);
  }
});

watch(isOverlay, (open) => {
  if (!open) return;
  // 详情入口打开后可立刻用 Esc / 回车关闭
  void nextTick(() => closeBtn.value?.focus());
});

// 「上一个 / 下一个」换作品时，详情层滚回顶部
watch(
  () => route.params.id,
  () => {
    const el = detailSa.value?.view;
    if (el) el.scrollTop = 0;
  },
);

useEventListener(
  window,
  'keydown',
  (e: KeyboardEvent) => {
    if (!isOverlay.value || e.key !== 'Escape') return;
    // 灯箱（Dialog）自己处理 Esc：焦点在弹层里、或页面上还有 dialog，就别关详情
    const t = e.target;
    if (t instanceof Element && t.closest('[role="dialog"]')) return;
    if (document.querySelector('[role="dialog"]')) return;
    e.preventDefault();
    closeDetail();
  },
  { capture: true },
);
</script>

<style scoped>
/* 详情层：盖住内容区，顶部一条窄栏放关闭按钮；列表在其下方不卸载 */
.detail-layer {
  position: absolute;
  inset: 0;
  z-index: var(--z-content-layer);
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--surface-page);
  animation: detail-in 0.14s ease-out;
}

.detail-bar {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  height: 44px;
  padding: 0 10px 0 12px;
}

/* 左上角：文字「关闭」+ 标题 */
.detail-bar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  justify-self: start;
}

.detail-bar-title {
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

/* 上一个 / 下一个：顶栏正中 */
.detail-nav {
  display: flex;
  gap: 6px;
  justify-self: center;
}

.detail-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--r-full);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.12s, color 0.12s, background 0.12s;
}

.detail-nav-btn > svg {
  width: 12px;
  height: 12px;
  opacity: 0.7;
}

.detail-nav-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.detail-nav-btn:disabled {
  opacity: 0.38;
  cursor: default;
}

/* 关闭：左上角的文字按钮，和「上一个 / 下一个」同一套描边胶囊感 */
.detail-bar-close {
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--r-full);
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.12s, color 0.12s, background 0.12s;
}

.detail-bar-close:hover {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
}

.detail-bar-close:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.detail-layer :deep(.sarea) {
  flex: 1;
  min-height: 0;
}

/* 只做位移，不做透明度：内容层必须自始至终盖住列表，半透明会透出底下的卡片 */
@keyframes detail-in {
  from {
    transform: translateY(4px);
  }
  to {
    transform: none;
  }
}
</style>
