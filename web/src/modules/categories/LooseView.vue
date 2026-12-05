<script setup lang="ts">
import AssetLibraryView from '../assets/AssetLibraryView.vue';
import PageHeader from '../../components/layout/PageHeader.vue';
</script>

<template>
  <section class="page loose-page">
    <PageHeader meta="零散资产 · 未归属作品/容器的文件">
      <template #actions>
        <router-link to="/folders" class="loose-link">到文件夹整理</router-link>
      </template>
    </PageHeader>
    <div class="loose-assets">
      <AssetLibraryView loose embedded />
    </div>
  </section>
</template>

<style scoped>
.loose-page {
  height: 100%;
  min-height: 0;
}
.loose-assets {
  flex: 1;
  min-height: 0;
}
.loose-link {
  color: var(--accent);
  font-size: var(--fs-sm);
}
.loose-assets :deep(.page-header) {
  display: none;
}
</style>
