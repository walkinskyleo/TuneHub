<script setup lang="ts">
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import type { FolderLevel } from '../../api';

defineProps<{
  selCount: number;
  dirCount: number;
  allSelected: boolean;
  scanning: boolean;
}>();

const emit = defineEmits<{
  toggleAll: [value: boolean | 'indeterminate'];
  batch: [level: FolderLevel];
  clear: [];
}>();
</script>

<template>
  <div class="batch-bar" role="toolbar" aria-label="批量编辑">
    <UiCheckbox
      size="sm"
      :model-value="allSelected ? true : selCount ? 'indeterminate' : false"
      :aria-label="allSelected ? '取消全选当前目录' : '全选当前目录'"
      @update:model-value="(v) => emit('toggleAll', v)"
    />
    <span class="batch-dim">已选 <b>{{ selCount }}</b> / {{ dirCount }}</span>
    <UiButton size="sm" variant="primary" :disabled="!selCount || scanning" @click="emit('batch', 'work')">标为作品</UiButton>
    <UiButton size="sm" :disabled="!selCount || scanning" @click="emit('batch', 'sub')">标为资产组</UiButton>
    <UiButton size="sm" :disabled="!selCount || scanning" @click="emit('batch', 'unmarked')">取消标记</UiButton>
    <UiButton size="sm" variant="ghost" :disabled="!selCount" @click="emit('clear')">清空选择</UiButton>
  </div>
</template>
