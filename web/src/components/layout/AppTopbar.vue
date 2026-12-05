<template>
  <header class="topbar">
    <div class="tb-left">
      <span class="tb-mark" aria-hidden="true"><BrandMark /></span>

      <!-- 目前只有「查看」是真菜单，其余是外形占位 -->
      <nav class="tb-menus" aria-label="主菜单">
        <template v-for="m in MENUS" :key="m.key">
          <UiDropdownMenu
            v-if="m.key === 'view'"
            :items="viewItems"
            align="start"
            :side-offset="2"
          >
            <template #default="{ open }">
              <button
                type="button"
                class="tb-menu tb-menu--btn"
                :class="{ 'is-open': open }"
                aria-label="查看菜单"
              >
                {{ m.label }}
              </button>
            </template>
          </UiDropdownMenu>
          <span v-else class="tb-menu">{{ m.label }}</span>
        </template>
      </nav>

      <div class="tb-nav">
        <UiTooltip text="后退">
          <UiIconButton label="后退" size="sm" ghost @click="back()"><IconCaretLeft /></UiIconButton>
        </UiTooltip>
        <UiTooltip text="前进">
          <UiIconButton label="前进" size="sm" ghost @click="forward()"><IconCaretRight /></UiIconButton>
        </UiTooltip>
      </div>
    </div>

    <!-- 命令框单独占中列：左右两边等宽，所以它在窗口正中间 -->
    <button
      type="button"
      class="tb-command"
      :title="`${title || 'TuneHub'} · 点击搜索`"
      aria-label="搜索"
      @click="openSearch()"
    >
      <IconSearch class="tb-command-ico" />
      <span class="tb-command-text">{{ title || 'TuneHub' }}</span>
    </button>

    <div class="tb-end">
      <div class="tb-right">
        <UiTooltip :text="isDark ? '浅色模式' : '深色模式'">
          <UiIconButton :label="isDark ? '切换到浅色' : '切换到深色'" size="sm" ghost @click="toggleTheme">
            <IconSun v-if="isDark" />
            <IconMoon v-else />
          </UiIconButton>
        </UiTooltip>
        <UiTooltip text="设置">
          <UiIconButton label="设置" size="sm" ghost @click="go('/settings')"><IconGear /></UiIconButton>
        </UiTooltip>

        <!-- 三个分区开关：和「查看」菜单同源，隐藏时图标压暗 -->
        <span class="tb-sep" aria-hidden="true" />
        <UiTooltip :text="isRegionOn('left') ? '隐藏主侧边栏' : '显示主侧边栏'">
          <UiIconButton
            label="主侧边栏"
            size="sm"
            ghost
            :class="{ 'tb-toggle--off': !isRegionOn('left') }"
            @click="runCommand('layout.left')"
          >
            <IconPanelLeft />
          </UiIconButton>
        </UiTooltip>
        <UiTooltip :text="isRegionOn('right') ? '隐藏辅助侧边栏' : '显示辅助侧边栏'">
          <UiIconButton
            label="辅助侧边栏"
            size="sm"
            ghost
            :class="{ 'tb-toggle--off': !isRegionOn('right') }"
            @click="runCommand('layout.right')"
          >
            <IconPanelRight />
          </UiIconButton>
        </UiTooltip>
        <UiTooltip :text="isRegionOn('panel') ? '隐藏面板' : '显示面板'">
          <UiIconButton
            label="面板"
            size="sm"
            ghost
            :class="{ 'tb-toggle--off': !isRegionOn('panel') }"
            @click="runCommand('layout.panel')"
          >
            <IconPanelBottom />
          </UiIconButton>
        </UiTooltip>
      </div>
      <WindowControls v-if="isDesktop" />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import IconCaretLeft from '~icons/ph/caret-left';
import IconCaretRight from '~icons/ph/caret-right';
import IconSearch from '~icons/ph/magnifying-glass';
import IconSun from '~icons/ph/sun';
import IconMoon from '~icons/ph/moon';
import IconGear from '~icons/ph/gear-six';
import IconPanelLeft from '~icons/ph/columns-plus-left';
import IconPanelRight from '~icons/ph/columns-plus-right';
import IconPanelBottom from '~icons/ph/rows-plus-bottom';
import BrandMark from '../BrandMark.vue';
import WindowControls from '../WindowControls.vue';
import UiDropdownMenu from '../ui/UiDropdownMenu/UiDropdownMenu.vue';
import type { DropdownMenuItem } from '../ui/UiDropdownMenu/types';
import UiIconButton from '../ui/UiIconButton.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { isDesktop } from '../../desktop';
import { theme, toggleTheme } from '../../theme';
import {
  back,
  formatKeybinding,
  forward,
  getCommand,
  go,
  isRegionOn,
  openSearch,
  runCommand,
} from '../../control';

const MENUS = [
  { key: 'file', label: '文件' },
  { key: 'edit', label: '编辑' },
  { key: 'select', label: '选择' },
  { key: 'view', label: '查看' },
  { key: 'goto', label: '转到' },
  { key: 'run', label: '运行' },
  { key: 'terminal', label: '终端' },
  { key: 'help', label: '帮助' },
] as const;

/** 「查看」菜单里出现的命令，顺序即显示顺序 */
const VIEW_COMMANDS = [
  'layout.fullscreen',
  'layout.zen',
  'layout.left',
  'layout.right',
  'layout.bottom',
  'layout.panel',
] as const;

defineProps<{ title?: string }>();

const isDark = computed(() => theme.value === 'dark');

/** 一条命令 → 一个菜单项；勾选、快捷键、可用性全部来自命令元数据 */
function commandItem(id: string): DropdownMenuItem {
  const cmd = getCommand(id);
  if (!cmd) return { label: id, disabled: true };
  const usable = cmd.enabled ? cmd.enabled() : true;
  return {
    label: cmd.title,
    shortcut: cmd.keybinding ? formatKeybinding(cmd.keybinding) : undefined,
    checked: cmd.checked ? cmd.checked() : undefined,
    disabled: !usable,
    description: !usable ? cmd.hint : undefined,
    onSelect: () => runCommand(id),
  };
}

const viewItems = computed<DropdownMenuItem[]>(() => {
  const items: DropdownMenuItem[] = [];
  for (const id of VIEW_COMMANDS) {
    if (id === 'layout.left') items.push({ type: 'separator' });
    items.push(commandItem(id));
  }
  return items;
});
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
  border-radius: 4px;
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
.tb-menu--btn.is-open {
  background: var(--surface-3);
  color: var(--text);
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
  border-radius: 6px;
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
/* 关掉的分区把图标压暗，一眼能看出哪一栏被收起了 */
.tb-toggle--off {
  opacity: 0.45;
}
</style>
