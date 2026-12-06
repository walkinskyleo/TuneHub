<template>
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

    <!-- 详情层：盖在内容区上，作品页列表留在下边不卸载 -->
    <AppDetailLayer />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import AppDetailLayer from './AppDetailLayer.vue';

/** 插件页要随路由卸载，其余页面进 KeepAlive */
const route = useRoute();
const isPluginRoute = computed(() => route.path.startsWith('/plugin/'));
</script>

<style scoped>
/* 详情层是绝对定位，锚在内容区上 */
.content {
  position: relative;
}
</style>
