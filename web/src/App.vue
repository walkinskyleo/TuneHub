<template>
  <TooltipProvider :delay-duration="300">
    <LayoutMain
      :visible="layout.visible"
      :sizes="layout.sizes"
      @update:visible="layout.setVisible"
      @update:sizes="layout.setSizes"
    >
      <template #top>
        <AppTopbar :title="pageTitle" />
      </template>

      <template #toolbar>
        <AppToolbar />
      </template>

      <template #left>
        <AppSidebar />
      </template>

      <div class="content">
        <div class="content-inner">
          <!-- 顶层页面缓存：回到访问过的页面直接复用 DOM，筛选/滚动/选中都保留；
               插件页例外：iframe 必须随路由卸载，否则切走后插件声音还在播。 -->
          <RouterView v-slot="{ Component }">
            <component :is="Component" v-if="isPluginRoute" />
            <KeepAlive v-else :max="8">
              <component :is="Component" />
            </KeepAlive>
          </RouterView>
        </div>

        <!-- 详情层：盖在内容区上，首页列表留在下边不卸载 -->
        <AppDetailLayer />
      </div>

      <!-- 右栏是通用容器：任何页面都能通过 stores/inspector 把组件页面放进来 -->
      <template #right>
        <AppInspector @close="closeRightPane" />
      </template>

      <template #panel>
        <div class="blank-pane" />
      </template>

      <template #bottom>
        <PlayerBar />
      </template>
    </LayoutMain>

    <UiToaster />
    <UiNetProgress />
    <UiBlocking />
    <AppMediaOverlay />
    <SearchPalette :open="searchOpen" @update:open="setSearchOpen" />
  </TooltipProvider>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { TooltipProvider } from 'reka-ui';
import LayoutMain from './components/layout/LayoutMain.vue';
import AppTopbar from './components/layout/AppTopbar.vue';
import AppToolbar from './components/layout/AppToolbar.vue';
import AppSidebar from './components/layout/AppSidebar.vue';
import AppDetailLayer from './components/layout/AppDetailLayer.vue';
import AppInspector from './components/layout/AppInspector.vue';
import AppMediaOverlay from './components/media/AppMediaOverlay.vue';
import PlayerBar from './components/PlayerBar.vue';
import UiToaster from './components/ui/UiToast/UiToaster.vue';
import UiBlocking from './components/ui/UiBlocking.vue';
import UiNetProgress from './components/ui/UiNetProgress.vue';
import SearchPalette from './components/search/SearchPalette.vue';
import { hideRegion, installGlobalShortcuts } from './control';
import { closeInspector, inspectorView } from './stores/inspector';
import { useLayoutStore } from './stores/layout';
import { searchOpen, setSearchOpen } from './stores/nav';

const layout = useLayoutStore();
const route = useRoute();
const pageTitle = computed(() => String(route.meta.title ?? ''));
const isPluginRoute = computed(() => route.path.startsWith('/plugin/'));

/* 右栏有内容时自动展开；点面板里的 ✕ 则清空内容并收起 */
watch(inspectorView, (view) => {
  if (!view) return;
  layout.setRegion('right', true);
});

function closeRightPane() {
  closeInspector();
  hideRegion('right');
}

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

<style scoped>
/* 详情层是绝对定位，锚在内容区上 */
.content {
  position: relative;
}

/* 右栏 / 面板的占位：先给一块面板底色，内容以后再填 */
.blank-pane {
  flex: 1 1 0;
  min-height: 0;
  background: var(--surface);
}
</style>
