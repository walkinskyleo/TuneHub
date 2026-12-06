<template>
  <Transition name="toast">
    <div v-if="result" class="scan-toast" role="status">
      <span class="st-dot"></span>
      <span class="st-body"><slot /></span>
      <button class="st-x" @click="dismiss" aria-label="关闭">
        <IconX />
      </button>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';
import IconX from '~icons/ph/x';

const props = withDefaults(defineProps<{ result: unknown; duration?: number }>(), { duration: 6000 });
const emit = defineEmits<{ close: [] }>();

let timer: ReturnType<typeof setTimeout> | undefined;
function clearTimer() {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
}
function dismiss() {
  clearTimer();
  emit('close');
}

watch(
  () => props.result,
  (v) => {
    clearTimer();
    if (v) timer = setTimeout(() => emit('close'), props.duration);
  },
  { immediate: true }
);
onBeforeUnmount(clearTimer);
</script>

<style scoped>
/* 浮动提示：固定在右上角，不占文档流，出现/消失都不挤压页面 */
.scan-toast {
  position: fixed;
  top: 76px;
  right: 28px;
  z-index: var(--z-toast);
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(560px, calc(100vw - 56px));
  padding: 10px 10px 10px 16px;
  border-radius: var(--r-full);
  background: var(--surface-overlay);
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  box-shadow: var(--shadow-md);
  font-size: 13px;
  line-height: 1.5;
  color: var(--text);
}
.st-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}
.st-body {
  flex: 1;
  min-width: 0;
}
.st-x {
  flex: none;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  font-size: 13px;
}
.st-x:hover {
  background: var(--surface-3);
  color: var(--text);
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
