<template>
  <DrawerRoot :open="drawerOpen" swipe-direction="down" @update:open="setDrawerOpen">
    <DrawerPortal>
      <DrawerOverlay class="adg-overlay" />

      <!-- 通用宿主：只负责壳、动画、标题与关闭；显示什么由 stores/drawer 决定 -->
      <DrawerContent v-if="view" class="adg-panel" :aria-label="view.title || '面板'">
        <DrawerHandle class="adg-handle" />

        <header class="adg-head">
          <div class="adg-heading">
            <DrawerTitle class="adg-title">{{ view.title || '面板' }}</DrawerTitle>
            <DrawerDescription v-if="view.subtitle" class="adg-sub">{{ view.subtitle }}</DrawerDescription>
          </div>
          <UiIconButton label="关闭面板" size="sm" ghost @click="closeDrawer()">
            <IconX />
          </UiIconButton>
        </header>

        <ScrollArea class="adg-body">
          <div class="adg-body-inner">
            <component :is="view.component" :key="view.id" v-bind="view.props" />
          </div>
        </ScrollArea>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>

<script setup lang="ts">
import { watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerOverlay,
  DrawerPortal,
  DrawerRoot,
  DrawerTitle,
} from 'reka-ui';
import IconX from '~icons/ph/x';
import ScrollArea from '../ui/ScrollArea.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import { closeDrawer, drawerOpen, drawerView as view, setDrawerOpen } from '../../stores/drawer';

const route = useRoute();

/* 它是个“启动器”面板：路由一变就收起，避免盖在新页面上 */
watch(
  () => route.fullPath,
  () => {
    if (drawerOpen.value) closeDrawer();
  },
);
</script>

<style scoped>
/* ---------- 遮罩 ---------- */
.adg-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  background: color-mix(in srgb, var(--scrim) 42%, transparent);
  opacity: 0;
  transition: opacity 0.18s ease;
}
.adg-overlay[data-state='open'] {
  opacity: 1;
}

/* ---------- 面板：居中悬浮、从底部升起 ---------- */
.adg-panel {
  position: fixed;
  left: 50%;
  bottom: 16px;
  width: min(1040px, calc(100vw - 32px));
  max-height: min(76vh, 680px);
  z-index: var(--z-modal-content);
  display: flex;
  flex-direction: column;
  padding: 10px 0 0;
  margin: 0;
  border-radius: var(--r-xl);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
  outline: none;
  overflow: hidden;
  transform: translate3d(-50%, calc(100% + 32px), 0);
  transition: transform 0.26s cubic-bezier(0.32, 0.72, 0, 1);
}
.adg-panel[data-state='open'] {
  transform: translate3d(-50%, 0, 0);
}
/* 拖动中：跟手，不做过渡；位移量由 Reka 写在 --drawer-swipe-movement-y 上 */
.adg-panel[data-swiping] {
  transition: none;
  transform: translate3d(-50%, var(--drawer-swipe-movement-y, 0px), 0);
}
/* 首次插入时的起始样式：没有它，打开那一刻会直接出现在最终位置（不会滑上来） */
@starting-style {
  .adg-overlay[data-state='open'] {
    opacity: 0;
  }
  .adg-panel[data-state='open'] {
    transform: translate3d(-50%, calc(100% + 32px), 0);
  }
}

.adg-handle {
  flex: none;
  width: 36px;
  height: 4px;
  margin: 0 auto 8px;
  border-radius: var(--r-full);
  background: color-mix(in srgb, var(--text) 22%, transparent);
}

.adg-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 0 18px 10px;
}
.adg-heading {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.adg-title {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: var(--fw-title);
  color: var(--text);
}
.adg-sub {
  margin: 0;
  font-size: var(--fs-xs);
  color: var(--text-3);
}

/* ---------- 视图容器 ---------- */
.adg-body {
  flex: 1 1 auto;
  min-height: 0;
}
.adg-body-inner {
  padding: 8px 18px 18px;
}

@media (prefers-reduced-motion: reduce) {
  .adg-panel,
  .adg-overlay {
    transition: none;
  }
}
</style>
