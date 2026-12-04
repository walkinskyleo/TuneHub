<template>
  <section ref="section" class="page">
    <nav class="tabs-bar" aria-label="设置分区">
      <div class="ui-tabs-list">
        <RouterLink to="/settings/general" class="ui-tabs-trigger" active-class="is-active">常规</RouterLink>
        <RouterLink to="/settings/filetypes" class="ui-tabs-trigger" active-class="is-active">文件类型</RouterLink>
        <RouterLink to="/settings/tags" class="ui-tabs-trigger" active-class="is-active">标签</RouterLink>
        <RouterLink to="/settings/artists" class="ui-tabs-trigger" active-class="is-active">艺人</RouterLink>
        <RouterLink to="/settings/appearance" class="ui-tabs-trigger" active-class="is-active">外观</RouterLink>
        <RouterLink to="/settings/plugins" class="ui-tabs-trigger" active-class="is-active">插件</RouterLink>
        <RouterLink to="/settings/about" class="ui-tabs-trigger" active-class="is-active">关于</RouterLink>
      </div>
    </nav>

    <RouterView v-slot="{ Component }">
      <KeepAlive>
        <component :is="Component" />
      </KeepAlive>
    </RouterView>
  </section>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();
const section = ref<HTMLElement | null>(null);

function resetScroll() {
  const scroller = section.value?.closest('.sarea-view');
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
/* 标题行已去掉，顶部留白改由 tab 栏自己给 */
.page {
  padding-top: 0;
}
/* Tab 栏钉在滚动容器顶部：左右负 margin 撑满整宽，底色挡住下面滚过的内容 */
.tabs-bar {
  position: sticky;
  top: 0;
  z-index: var(--z-raised);
  margin: 0 calc(-1 * var(--pad-x)) 16px;
  padding: 18px var(--pad-x) 12px;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}
</style>
