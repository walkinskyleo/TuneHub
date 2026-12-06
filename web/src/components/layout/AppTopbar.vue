<template>
  <header class="topbar">
    <div class="tb-left">
      <span class="tb-mark" aria-hidden="true"><BrandMark /></span>

      <!-- 菜单定义在 menus.ts；顶栏用 Menubar，键盘左右切菜单 -->
      <MenubarRoot class="tb-menus" aria-label="主菜单" :loop="true">
        <MenubarMenu v-for="m in menus" :key="m.key" :value="m.key">
          <MenubarTrigger class="tb-menu tb-menu--btn" :aria-label="`${m.label}菜单`">
            {{ m.label }}
          </MenubarTrigger>
          <MenubarPortal>
            <UiMenubarContent :items="m.items" />
          </MenubarPortal>
        </MenubarMenu>
      </MenubarRoot>

      <div class="tb-nav">
        <UiTooltip text="后退">
          <UiIconButton label="后退" size="sm" ghost :title="false" @click="back()"><IconCaretLeft /></UiIconButton>
        </UiTooltip>
        <UiTooltip text="前进">
          <UiIconButton label="前进" size="sm" ghost :title="false" @click="forward()"><IconCaretRight /></UiIconButton>
        </UiTooltip>
      </div>
    </div>

    <!-- 命令框单独占中列：左右两边等宽，所以它在窗口正中间 -->
    <button
      type="button"
      class="tb-command"
      :title="`${pageTitle || 'TuneHub'} · 点击搜索`"
      aria-label="搜索"
      @click="openSearch()"
    >
      <IconSearch class="tb-command-ico" />
      <span class="tb-command-text">{{ pageTitle || 'TuneHub' }}</span>
    </button>

    <div class="tb-end">
      <div class="tb-right">
        <UiTooltip :text="`快捷面板（${formatKeybinding('mod+shift+d')}）`">
          <UiIconButton label="快捷面板" size="sm" ghost :title="false" @click="runCommand('layout.drawer')">
            <IconTrayUp />
          </UiIconButton>
        </UiTooltip>
        <UiTooltip :text="isDark ? '浅色模式' : '深色模式'">
          <UiIconButton :label="isDark ? '切换到浅色' : '切换到深色'" size="sm" ghost :title="false" @click="toggleTheme">
            <IconSun v-if="isDark" />
            <IconMoon v-else />
          </UiIconButton>
        </UiTooltip>
        <UiTooltip text="设置">
          <UiIconButton label="设置" size="sm" ghost :title="false" @click="go('/settings')"><IconGear /></UiIconButton>
        </UiTooltip>

        <!-- 底栏收起但还在出声：右上角留一个跳动的均衡器，点一下把播放器叫回来 -->
        <UiTooltip v-if="playingHidden" text="播放中 · 点击显示播放器">
          <button
            type="button"
            class="tb-playing"
            aria-label="播放中，点击显示播放器"
            @click="runCommand('player.bar')"
          >
            <span class="tb-eq" aria-hidden="true"><i /><i /><i /></span>
          </button>
        </UiTooltip>

        <!-- 分区开关：和「查看」菜单同源，顺序与文案都来自注册表，隐藏时图标压暗 -->
        <span class="tb-sep" aria-hidden="true" />
        <UiTooltip
          v-for="t in toggles"
          :key="t.key"
          :text="`${isRegionOn(t.key) ? '隐藏' : '显示'}${t.label}`"
        >
          <UiIconButton
            :label="t.label"
            size="sm"
            ghost
            :title="false"
            :class="{ 'tb-toggle--off': !isRegionOn(t.key) }"
            @click="runCommand(`layout.${t.key}`)"
          >
            <component :is="t.icon" />
          </UiIconButton>
        </UiTooltip>
      </div>
      <WindowControls v-if="isDesktop" />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useRoute } from 'vue-router';
import { MenubarMenu, MenubarPortal, MenubarRoot, MenubarTrigger } from 'reka-ui';
import IconCaretLeft from '~icons/ph/caret-left';
import IconCaretRight from '~icons/ph/caret-right';
import IconSearch from '~icons/ph/magnifying-glass';
import IconSun from '~icons/ph/sun';
import IconMoon from '~icons/ph/moon';
import IconGear from '~icons/ph/gear-six';
import IconPanelLeft from '~icons/ph/columns-plus-left';
import IconPanelRight from '~icons/ph/columns-plus-right';
import IconPanelBottom from '~icons/ph/rows-plus-bottom';
import IconTrayUp from '~icons/ph/tray-arrow-up';
import BrandMark from '../BrandMark.vue';
import WindowControls from '../WindowControls.vue';
import UiMenubarContent from '../ui/UiMenubar/UiMenubarContent.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { buildMenus, type AppMenu } from './menus';
import { isDesktop } from '../../desktop';
import { theme, toggleTheme } from '../../theme';
import { usePlayerStore } from '../../stores/player';
import { COMMAND_ORDER, REGION_MAP } from '../../layout/regions';
import type { LayoutRegion } from '../../types/layout';
import {
  back,
  formatKeybinding,
  forward,
  go,
  isRegionOn,
  openSearch,
  runCommand,
} from '../../control';

/** 页面标题进命令框：顶栏不再需要外部传 title */
const route = useRoute();
const pageTitle = computed(() => String(route.meta.title ?? ''));

const isDark = computed(() => theme.value === 'dark');

const player = usePlayerStore();
/** 底栏收起、但歌还在放：右上角显示跳动的均衡器，点它恢复底栏 */
const playingHidden = computed(() => player.playing && !player.visible);

/** 顶栏只放这几个分区开关；工具栏在条上，不放这里 */
const TOGGLE_ICONS: Partial<Record<LayoutRegion, Component>> = {
  nav: IconPanelLeft,
  inspector: IconPanelRight,
  panel: IconPanelBottom,
};
const toggles = computed(() =>
  COMMAND_ORDER.filter((key) => TOGGLE_ICONS[key]).map((key) => ({
    key,
    label: REGION_MAP[key].label,
    icon: TOGGLE_ICONS[key] as Component,
  })),
);

/** 菜单项里会读取布局/播放器状态，放 computed 里让勾选和禁用态跟着变 */
const menus = computed<AppMenu[]>(() => buildMenus());
</script>

<style scoped>
/* 标题栏做成 IDE 那种窄条：三列等宽两侧 + 中间自适应，命令框就落在窗口正中间 */
.topbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}
.tb-left {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
}
.tb-mark {
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  font-size: 17px;
  color: var(--accent);
}
.tb-menus {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 1px;
  min-width: 0;
  overflow: hidden;
}
.tb-menu {
  flex: none;
  padding: 0 6px;
  border-radius: var(--r-xs);
  color: var(--text-2);
  font-size: 12px;
  line-height: 22px;
  white-space: nowrap;
  cursor: default;
  transition: background 0.12s, color 0.12s;
}
.tb-menu:hover {
  background: var(--surface-3);
  color: var(--text);
}
/* 能开菜单的那一格才有手型，打开时保持高亮 */
.tb-menu--btn {
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 12px;
  line-height: 22px;
  padding: 0 6px;
  cursor: pointer;
}
.tb-menu--btn[data-state='open'],
.tb-menu--btn[data-highlighted] {
  background: var(--surface-3);
  color: var(--text);
}
/* menubar 是键盘可达的，补一个明确的焦点环 */
.tb-menu--btn:focus-visible {
  outline: none;
  box-shadow: var(--ring);
}
/* 前后退紧贴命令框左边，不参与居中 */
.tb-nav {
  flex: none;
  margin-left: auto;
}
.tb-command {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: clamp(180px, 26vw, 400px);
  max-width: 100%;
  height: 24px;
  min-width: 0;
  padding: 0 10px;
  border: 0;
  border-radius: var(--r-sm);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
}
.tb-command:hover {
  background: var(--surface-3);
  color: var(--text);
}
.tb-command:focus-visible {
  outline: none;
  box-shadow: var(--ring);
}
.tb-command-ico {
  flex: none;
  font-size: 13px;
  opacity: 0.8;
}
.tb-command-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tb-end {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  min-width: 0;
  align-self: stretch;
}
/* 顶栏现在没有底色，落在壳层的缝隙色上：ghost 按钮的 hover 用更亮一档 */
.topbar :deep(.ui-icon-btn--ghost:hover) {
  background: var(--surface-3);
}
.tb-sep {
  flex: none;
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--border);
}
/* 底栏收起时的「还在播」标记：三根跳动的均衡器条，颜色跟主色走 */
.tb-playing {
  flex: none;
  display: grid;
  place-items: center;
  width: var(--h-sm);
  height: var(--h-sm);
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
  animation: tb-playing-in 0.16s ease-out;
}
.tb-playing:hover {
  background: var(--surface-3);
}
.tb-playing:focus-visible {
  outline: none;
  box-shadow: var(--ring);
}
.tb-eq {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 14px;
}
.tb-eq i {
  width: 3px;
  height: 4px;
  border-radius: 1px;
  background: currentColor;
  animation: tb-eq 0.9s ease-in-out infinite;
}
.tb-eq i:nth-child(2) {
  animation-delay: 0.15s;
}
.tb-eq i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes tb-eq {
  0%,
  100% {
    height: 4px;
    opacity: 0.65;
  }
  50% {
    height: 14px;
    opacity: 1;
  }
}
@keyframes tb-playing-in {
  from {
    opacity: 0;
    transform: scale(0.8);
  }
}
@media (prefers-reduced-motion: reduce) {
  .tb-playing {
    animation: none;
  }
  .tb-eq i {
    animation: none;
  }
  .tb-eq i:nth-child(1) {
    height: 5px;
  }
  .tb-eq i:nth-child(2) {
    height: 10px;
  }
  .tb-eq i:nth-child(3) {
    height: 7px;
  }
}
/* 关掉的分区把图标压暗，一眼能看出哪一栏被收起了 */
.tb-toggle--off {
  opacity: 0.45;
}
</style>
