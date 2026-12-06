<template>
  <!-- 直接复用设置页的「外观」面板：明暗 / 皮肤 / 布局 / 主色 / 背景，一处维护 -->
  <div class="theme-view">
    <AppearancePanel />
  </div>
</template>

<script setup lang="ts">
import AppearancePanel from '../../modules/system/AppearancePanel.vue';
</script>

<style scoped>
/* 抽屉里不需要每个分组再套一层卡片底：拍平内边距与底色，只留分组间距 */
.theme-view :deep(.asset-group) {
  background: transparent;
  padding: 0;
  border-radius: 0;
}
.theme-view :deep(.asset-group + .asset-group) {
  margin-top: 22px;
}
.theme-view :deep(.asset-group h3) {
  margin-bottom: 10px;
}
</style>
