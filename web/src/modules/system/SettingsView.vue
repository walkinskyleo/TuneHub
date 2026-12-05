<template>
  <section class="page">
    <div class="page-toolbar settings-tabs">
      <nav class="tabs-bar" aria-label="设置分区">
        <div class="ui-tabs-list">
          <RouterLink to="/settings/general" class="ui-tabs-trigger" active-class="is-active">常规</RouterLink>
          <RouterLink to="/settings/filetypes" class="ui-tabs-trigger" active-class="is-active">文件类型</RouterLink>
          <RouterLink to="/settings/scan" class="ui-tabs-trigger" active-class="is-active">扫描规则</RouterLink>
          <RouterLink to="/settings/tags" class="ui-tabs-trigger" active-class="is-active">标签</RouterLink>
          <RouterLink to="/settings/artists" class="ui-tabs-trigger" active-class="is-active">艺人</RouterLink>
          <RouterLink to="/settings/appearance" class="ui-tabs-trigger" active-class="is-active">外观</RouterLink>
          <RouterLink to="/settings/plugins" class="ui-tabs-trigger" active-class="is-active">插件</RouterLink>
          <RouterLink to="/settings/about" class="ui-tabs-trigger" active-class="is-active">关于</RouterLink>
        </div>
      </nav>
    </div>

    <ScrollArea ref="sa" class="page-body">
      <div class="settings-body">
        <RouterView v-slot="{ Component }">
          <KeepAlive>
            <component :is="Component" />
          </KeepAlive>
        </RouterView>
      </div>
    </ScrollArea>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import ScrollArea from '../../components/ui/ScrollArea.vue';

const route = useRoute();
const sa = ref<InstanceType<typeof ScrollArea> | null>(null);

function resetScroll() {
  const scroller = sa.value?.view;
  if (scroller) scroller.scrollTop = 0;
}

onMounted(resetScroll);

watch(
  () => route.path,
  async () => {
    await nextTick();
    resetScroll();
  }
);
</script>

<style scoped>
.page {
  height: 100%;
  padding: 0;
}
.settings-tabs {
  padding-top: 0;
  padding-bottom: 0;
}
.tabs-bar {
  display: flex;
  align-items: center;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs-bar::-webkit-scrollbar {
  display: none;
}
.settings-body {
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
</style>
