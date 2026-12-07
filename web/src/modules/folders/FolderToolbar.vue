<script setup lang="ts">
import UiSearchInput from '../../components/ui/UiSearchInput.vue';

defineProps<{
  dirCount: number;
  fileCount: number;
  /** 已进入作品 / 分类边界：里面的目录不再有「未标记」这个可选层级 */
  locked?: boolean;
}>();

const filter = defineModel<string>({ default: '' });
</script>

<template>
  <div class="toolbar">
    <span class="dir-count">
      {{ dirCount }} 个文件夹<template v-if="fileCount"> · {{ fileCount }} 个文件</template>
    </span>

    <div class="levels" role="note" aria-label="层级图例">
      <span class="lvchip lv-root" title="你添进来的文件夹，可以有多个"><i class="dot"></i>资料库</span>
      <span class="lvchip lv-work" title="默认分类：一部作品一个文件夹"><i class="dot"></i>作品</span>
      <span class="lvchip lv-category" title="一个目录就是一个自定义分类"><i class="dot"></i>分类</span>
      <span v-if="!locked" class="lvchip lv-unmarked" title="未标记目录：直属文件归零散资产，可标为作品或分类"><i class="dot"></i>未标记</span>
    </div>

    <div class="filter">
      <UiSearchInput v-model="filter" size="sm" placeholder="筛选当前目录" />
    </div>
  </div>
</template>

<style scoped>
/* ---------- 列表工具栏：计数 / 层级图例 / 筛选 ---------- */
/* flex: none 与 margin 原本由页面的 `.folders-list-pane > .toolbar` 覆盖，这里直接写成最终值 */
.toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin: 4px 0 10px;
  flex: none;
}
.dir-count {
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.levels {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 14px;
  border-left: 1px solid var(--border);
}
.lvchip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: var(--fs-xs);
  cursor: help;
  white-space: nowrap;
}
.lvchip .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-3);
}
.lvchip:hover {
  background: var(--surface-3);
  color: var(--text-2);
}
.toolbar .filter {
  margin-left: auto;
  flex: none;
  width: var(--page-search-w);
}
.lv-root {
  color: var(--lv-root);
}
.lv-root .dot {
  background: var(--lv-root);
}
.lv-work .dot {
  background: var(--lv-work);
}
.lv-category .dot {
  background: var(--lv-category);
}
</style>
