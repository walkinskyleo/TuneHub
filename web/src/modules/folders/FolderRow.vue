<script setup lang="ts">
import { computed } from 'vue';
import IconFolder from '~icons/ph/folder';
import IconFile from '~icons/ph/file';
import IconDotsThreeVertical from '~icons/ph/dots-three-vertical';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiDropdownMenu from '../../components/ui/UiDropdownMenu/UiDropdownMenu.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import type { FsEntry } from '../../api';
import type { DropdownMenuItem } from '../../types/menu';
import { fmtSize } from '../../utils';
import { levelShort, uiLevel } from './folderDisplay';

const props = defineProps<{
  entry: FsEntry;
  selected: boolean;
  active: boolean;
  editing: boolean;
  locked: boolean;
  /** 当前所在边界：作品 / 分类；锁定时用于行徽标 */
  ownerLabel?: string;
  /** 目录标为分类时显示的实际分类名 */
  categoryName?: string;
  /** 菜单项由页面按当前缓存/标记状态生成，行组件只负责渲染和转发点击 */
  menuItems: DropdownMenuItem[];
}>();

const emit = defineEmits<{
  open: [];
  select: [value: boolean | 'indeterminate'];
}>();

const level = computed(() => uiLevel(props.entry.level));
/** 锁定在作品 / 分类里时，「未标记」不再成立，改成「作品内 / 分类内」；分类目录显示真实分类名 */
const levelText = computed(() => {
  if (level.value === 'category') return props.categoryName || levelShort('category');
  if (level.value) return levelShort(level.value);
  return props.locked ? `${props.ownerLabel || '作品'}内` : '-';
});
const levelClass = computed(() => {
  if (level.value) return `lv-${level.value}`;
  return props.locked ? 'lv-inside' : 'lv-unmarked';
});
</script>

<template>
  <div
    class="row"
    :class="{ sel: selected, dir: entry.isDir, active }"
    @click="emit('open')"
  >
    <UiCheckbox
      v-if="editing && entry.isDir && !locked"
      size="sm"
      :model-value="selected"
      :aria-label="`选择 ${entry.name}`"
      @click.stop
      @update:model-value="(v) => emit('select', v)"
    />
    <span v-else class="cb-sp"></span>

    <span class="ico" :class="{ 'is-dir': entry.isDir }">
      <component :is="entry.isDir ? IconFolder : IconFile" />
    </span>
    <span class="name" :title="entry.name">{{ entry.name }}</span>
    <span v-if="!entry.isDir" class="size">{{ fmtSize(entry.size) }}</span>

    <template v-if="entry.isDir">
      <span class="lvl" :class="levelClass" :title="levelText">
        <i class="dot"></i><span class="lvl-text">{{ levelText }}</span>
      </span>
      <span v-if="entry.ignored" class="ignored-badge">已忽略</span>
    </template>

    <span class="row-menu" @click.stop>
      <UiDropdownMenu :items="menuItems" side="bottom" align="end">
        <template #default="{ open }">
          <UiIconButton label="更多操作" size="sm" ghost :active="open">
            <IconDotsThreeVertical />
          </UiIconButton>
        </template>
      </UiDropdownMenu>
    </span>
  </div>
</template>

<style scoped>
/* ---------- 列表行 ---------- */
/* 行高必须与 FoldersView.vue 里的 ROW_H 保持一致，否则虚拟滚动会漂移 */
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  padding: 0 14px;
  border-radius: var(--r-md);
}
.row:last-child {
  border-bottom: 0;
}
.row.dir {
  cursor: pointer;
}
.row:not(.dir) {
  cursor: pointer;
}
.row.dir:hover,
.row:not(.dir):hover {
  background: var(--surface-2);
}
.row.sel,
.row.active {
  background: var(--accent-weak);
}
.ico {
  flex: none;
  display: inline-flex;
  font-size: 15px;
  color: var(--text-3);
}
.ico.is-dir {
  color: color-mix(in srgb, var(--accent) 75%, var(--text-3));
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-md);
}
.size {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.lvl {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: 120px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.lvl-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lvl .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-3);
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
.lv-inside {
  color: var(--text-3);
}
.lv-inside .dot {
  background: var(--text-3);
}
/* 未标记在列表里只留短横线，不写文字 */
.lv-unmarked {
  justify-content: center;
}
.lv-unmarked .dot {
  display: none;
}
.ignored-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
}
.row-menu {
  flex: none;
  display: flex;
  align-items: center;
  margin-left: 2px;
}
.row-menu :deep(.ui-icon-btn) {
  color: var(--text-3);
}
.row-menu :deep(.ui-icon-btn:hover:not(:disabled)),
.row-menu :deep(.ui-icon-btn--active) {
  color: var(--text);
}
.cb-sp {
  flex: none;
  width: 16px;
}
</style>
