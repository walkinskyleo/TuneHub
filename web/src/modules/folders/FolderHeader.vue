<script setup lang="ts">
import IconUp from '~icons/ph/arrow-up-left';
import IconHome from '~icons/ph/house';
import IconScan from '~icons/ph/arrows-clockwise';
import IconBroom from '~icons/ph/broom';
import IconCheck from '~icons/ph/check';
import IconPencilSimple from '~icons/ph/pencil-simple';
import UiButton from '../../components/ui/UiButton.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';

interface Crumb {
  name: string;
  path: string;
}

defineProps<{
  crumbs: Crumb[];
  canGoUp: boolean;
  scanning: boolean;
  editing: boolean;
  editDisabled: boolean;
  /** 底部整理面板是不是开着（按钮高亮用） */
  organizing?: boolean;
}>();

const emit = defineEmits<{
  up: [];
  navigate: [path: string];
  scan: [];
  organize: [];
  edit: [];
}>();
</script>

<template>
  <header class="page-header folder-head">
    <div class="pathbar">
      <UiIconButton label="上一级" size="sm" ghost :disabled="!canGoUp" @click="emit('up')">
        <IconUp />
      </UiIconButton>
      <nav class="crumbs">
        <template v-for="(seg, i) in crumbs" :key="seg.path || 'local'">
          <span class="cr" :class="{ last: i === crumbs.length - 1, home: !seg.path }" @click="emit('navigate', seg.path)">
            <IconHome v-if="!seg.path" class="cr-ico" />{{ seg.name }}
          </span>
          <span class="sl" v-if="i < crumbs.length - 1">/</span>
        </template>
      </nav>
    </div>
    <div class="ph-actions">
      <UiButton
        class="organize-btn"
        size="sm"
        title="体检并修复目录问题"
        :aria-pressed="organizing"
        @click="emit('organize')"
      >
        <IconBroom /><span>整理</span>
      </UiButton>
      <UiButton
        class="scan-btn"
        size="sm"
        variant="primary"
        :disabled="scanning"
        title="增量 / 全量 / 重读元数据"
        @click="emit('scan')"
      >
        <IconScan /><span>扫描…</span>
      </UiButton>
      <UiButton
        class="folders-edit"
        size="sm"
        :variant="editing ? 'primary' : 'default'"
        :aria-pressed="editing"
        :disabled="editDisabled"
        @click="emit('edit')"
      >
        <IconCheck v-if="editing" />
        <IconPencilSimple v-else />
        {{ editing ? '完成' : '编辑' }}
      </UiButton>
    </div>
  </header>
</template>

<style scoped>
.folder-head {
  gap: 10px;
}
/* ---------- 路径栏 ---------- */
/* 路径栏在页头里，和「详情 / 扫描 / 编辑」同一行 */
.pathrow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
/* 下边距挪到行上，否则按钮会比路径栏高出一条、垂直对不齐 */
.pathrow .pathbar {
  margin-bottom: 0;
}
.scan-btn {
  flex: none;
}
.organize-btn {
  flex: none;
}
/* 无背景框：路径本身是导航，不再画一个盒子把它和内容隔开 */
.pathbar {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0;
}
.crumbs {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 1px;
  overflow: hidden;
  white-space: nowrap;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.cr {
  padding: 2px 5px;
  border-radius: var(--r-xs);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cr:hover {
  background: var(--surface-2);
  color: var(--text);
}
.cr.last {
  color: var(--text);
  font-weight: 500;
}
.cr.home {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-2);
}
.cr-ico {
  font-size: 13px;
}
.sl {
  color: var(--text-3);
  padding: 0 1px;
}
.folders-edit {
  flex: none;
}
</style>
