<script setup lang="ts">
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import type { FolderLevel } from '../../api';

defineProps<{
  selCount: number;
  dirCount: number;
  allSelected: boolean;
  scanning: boolean;
  /** 选中目录里有已标记项，或内部已有作品 / 分类时为 false */
  canMark: boolean;
  /** 选中的目录里有已标记项时，「取消标记」才有意义 */
  canUnmark: boolean;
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
    <span v-if="selCount && !canMark" class="batch-hint">所选目录里有已标记项，或内部已有作品 / 分类</span>
    <UiButton
      size="sm"
      variant="primary"
      :disabled="!selCount || scanning || !canMark"
      :title="canMark ? '把所选目录标为作品分类' : '所选目录不可再标记'"
      @click="emit('batch', 'work')"
    >标为作品分类</UiButton>
    <UiButton size="sm" :disabled="!selCount || scanning || !canUnmark" @click="emit('batch', 'unmarked')">取消标记</UiButton>
    <UiButton size="sm" variant="ghost" :disabled="!selCount" @click="emit('clear')">清空选择</UiButton>
  </div>
</template>

<style scoped>
.batch-hint {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
</style>
