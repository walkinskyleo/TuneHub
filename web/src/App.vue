<template>
  <TooltipProvider :delay-duration="300">
    <LayoutMain />

    <!-- 全局浮层：不属于任何布局分区 -->
    <UiToaster />
    <UiNetProgress />
    <UiBlocking />
    <AppMediaOverlay />
    <SearchPalette :open="searchOpen" @update:open="setSearchOpen" />
    <AppDrawer />
  </TooltipProvider>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { TooltipProvider } from 'reka-ui';
import LayoutMain from './components/layout/LayoutMain.vue';
import AppDrawer from './components/layout/AppDrawer.vue';
import AppMediaOverlay from './components/media/AppMediaOverlay.vue';
import UiToaster from './components/ui/UiToast/UiToaster.vue';
import UiBlocking from './components/ui/UiBlocking.vue';
import UiNetProgress from './components/ui/UiNetProgress.vue';
import SearchPalette from './components/search/SearchPalette.vue';
import { installGlobalShortcuts } from './control';
import { searchOpen, setSearchOpen } from './stores/nav';

/* 全局快捷键（F11 / Ctrl+B 等）由命令层统一处理，这里只负责挂载 */
let uninstallShortcuts: (() => void) | null = null;
onMounted(() => {
  uninstallShortcuts = installGlobalShortcuts();
});
onUnmounted(() => {
  uninstallShortcuts?.();
  uninstallShortcuts = null;
});
</script>
