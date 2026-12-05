<template>
  <div class="inspector">
    <header class="inspector-head">
      <span class="inspector-title">{{ view?.title || '详情' }}</span>
      <UiIconButton label="收起右栏" size="sm" ghost @click="emit('close')">
        <IconX />
      </UiIconButton>
    </header>

    <ScrollArea v-if="view" class="inspector-sa">
      <div class="inspector-body">
        <component :is="view.component" :key="view.id" v-bind="view.props" />
      </div>
    </ScrollArea>
    <p v-else class="inspector-empty">点击作品或文件，详情会显示在这里</p>
  </div>
</template>

<script setup lang="ts">
import IconX from '~icons/ph/x';
import ScrollArea from '../ui/ScrollArea.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import { inspectorView as view } from '../../stores/inspector';

/** 右栏自己的关闭按钮：父层负责把这一栏一起收起来 */
const emit = defineEmits<{ close: [] }>();
</script>

<style scoped>
.inspector {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  min-height: 0;
  background: var(--surface);
}
.inspector-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 6px 0 var(--sp-3);
}
.inspector-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.inspector-sa {
  flex: 1 1 0;
  min-height: 0;
}
.inspector-body {
  padding: var(--sp-3) var(--sp-3) var(--pad-b);
}
.inspector-empty {
  margin: auto;
  padding: 24px 18px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  text-align: center;
}
</style>
