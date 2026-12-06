<script setup lang="ts">
import IconFolder from '~icons/ph/folder';
import IconFile from '~icons/ph/file';
import IconDotsThreeVertical from '~icons/ph/dots-three-vertical';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiDropdownMenu from '../../components/ui/UiDropdownMenu/UiDropdownMenu.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import type { FsEntry } from '../../api';
import type { DropdownMenuItem } from '../../types/menu';
import { fmtSize } from '../../utils';
import { levelShort } from './folderDisplay';

defineProps<{
  entry: FsEntry;
  selected: boolean;
  active: boolean;
  editing: boolean;
  locked: boolean;
  /** 菜单项由页面按当前缓存/标记状态生成，行组件只负责渲染和转发点击 */
  menuItems: DropdownMenuItem[];
}>();

const emit = defineEmits<{
  open: [];
  select: [value: boolean | 'indeterminate'];
}>();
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
      <span class="lvl" :class="'lv-' + (entry.level || 'unmarked')">
        <i class="dot"></i>{{ levelShort(entry.level) }}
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
  width: 70px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.lvl .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-3);
}
.lv-root {
  color: var(--accent);
}
.lv-root .dot {
  background: var(--accent);
}
.lv-work .dot {
  background: var(--success);
}
.ignored-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
}
.lv-container .dot {
  background: var(--warn);
}
.lv-sub .dot {
  background: #8b5cf6;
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
