<script setup lang="ts">
import IconFolder from '~icons/ph/folder';
import IconPick from '~icons/ph/folder-open';
import IconWarn from '~icons/ph/warning-circle';
import IconDotsThreeVertical from '~icons/ph/dots-three-vertical';
import UiButton from '../../components/ui/UiButton.vue';
import UiDropdownMenu from '../../components/ui/UiDropdownMenu/UiDropdownMenu.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import type { FolderLevel, HierarchyOrphan } from '../../api';
import type { DropdownMenuItem } from '../../types/menu';
import { levelShort, shortPath } from './folderDisplay';

defineProps<{
  roots: { path: string; level: FolderLevel }[];
  orphans: HierarchyOrphan[];
  scanning: boolean;
  /** 菜单项由页面生成（onSelect 里是页面的 API 调用），这里只负责渲染 */
  rootMenu: (path: string) => DropdownMenuItem[];
  orphanMenu: (orphan: HierarchyOrphan) => DropdownMenuItem[];
}>();

const emit = defineEmits<{
  go: [path: string];
  pickRoot: [];
}>();
</script>

<template>
  <div class="local">
    <div class="local-head">
      <span class="local-tip">这里是「本地」：曲径看到的全部资料库目录。想再管一个文件夹，把它添进来即可。</span>
      <UiButton size="sm" :disabled="scanning" @click="emit('pickRoot')">
        <IconPick /><span>添加资料库目录…</span>
      </UiButton>
    </div>

    <div class="list" v-if="roots.length">
      <div v-for="r in roots" :key="r.path" class="row dir" :title="r.path" @click="emit('go', r.path)">
        <span class="ico is-dir"><IconFolder /></span>
        <span class="name">{{ shortPath(r.path) }}</span>
        <span class="rpath">{{ r.path }}</span>
        <span class="acts" @click.stop>
          <UiButton size="xs" @click="emit('go', r.path)">打开</UiButton>
          <UiDropdownMenu :items="rootMenu(r.path)" side="bottom" align="end">
            <template #default="{ open }">
              <UiIconButton label="更多操作" size="sm" ghost :active="open">
                <IconDotsThreeVertical />
              </UiIconButton>
            </template>
          </UiDropdownMenu>
        </span>
      </div>
    </div>

    <UiEmpty v-else>
      <template #icon><IconFolder class="ui-empty-ico" /></template>
      <span>还没有资料库目录。点右上角「添加资料库目录…」，选一个装着作品的文件夹。</span>
    </UiEmpty>

    <div class="warn" v-if="orphans.length">
      <div class="warn-head">
        <IconWarn />
        <span>
          有 <b>{{ orphans.length }}</b> 个标记不在任何资料库里，扫描不会走到它们。
        </span>
      </div>
      <div class="warn-row" v-for="o in orphans" :key="o.path">
        <span class="warn-lv" :class="'lv-' + o.level">{{ levelShort(o.level) }}</span>
        <span class="warn-p" :title="o.path">{{ o.path }}</span>
        <span class="row-menu" @click.stop>
          <UiDropdownMenu :items="orphanMenu(o)" side="bottom" align="end">
            <template #default="{ open }">
              <UiIconButton label="更多操作" size="sm" ghost :active="open">
                <IconDotsThreeVertical />
              </UiIconButton>
            </template>
          </UiDropdownMenu>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ---------- 「本地」：资料库目录清单 ---------- */
.local {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.local-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.local-tip {
  flex: 1;
  min-width: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.6;
}
.rpath {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 46%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
/* ---------- 根目录行 ---------- */
/* scoped 样式不能跨组件复用：这几条行骨架与 FolderRow.vue 保持一致，改行高时两边一起改 */
.list {
  background: var(--surface);
  border: 0;
  border-radius: var(--r-lg);
  overflow: hidden;
}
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
.row.dir:hover {
  background: var(--surface-2);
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
.acts {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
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
/* 「本地」里的无效标记提示 */
.warn {
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--warn) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--warn) 34%, transparent);
}
.warn-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.warn-head svg {
  flex: none;
  color: var(--warn);
  font-size: 16px;
}
.warn-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 0 0 24px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.warn-lv {
  flex: none;
  padding: 1px 6px;
  border-radius: var(--r-xs);
  background: var(--surface-3);
  color: var(--text-3);
}
.warn-p {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}
</style>
