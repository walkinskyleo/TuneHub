<template>
  <div class="toast-host" aria-live="polite" aria-atomic="false">
    <TransitionGroup name="toast-item">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="`toast--${t.kind}`" role="status">
        <span class="toast-dot"></span>
        <span class="toast-text">{{ t.text }}</span>
        <button class="toast-x" aria-label="关闭" @click="dismissToast(t.id)">
          <IconX />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import { toasts, dismissToast } from '../stores/toast';
import IconX from '~icons/ph/x';
</script>

<style scoped>
/* 全局提示：和扫描提示同一套视觉，固定右下角（让开底部播放条），不占文档流 */
.toast-host {
  position: fixed;
  bottom: 90px;
  right: 24px;
  z-index: 60;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-end;
  gap: 8px;
  max-width: min(420px, calc(100vw - 48px));
  pointer-events: none;
}
.toast {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  padding: 10px 10px 10px 16px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  box-shadow: var(--shadow-md);
  font-size: 13px;
  line-height: 1.5;
  color: var(--text);
  pointer-events: auto;
}
.toast-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}
.toast--success {
  border-color: color-mix(in srgb, var(--success) 32%, transparent);
}
.toast--success .toast-dot {
  background: var(--success);
}
.toast--error {
  border-color: color-mix(in srgb, var(--danger) 40%, transparent);
}
.toast--error .toast-dot {
  background: var(--danger);
}
.toast-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.toast-x {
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
.toast-x:hover {
  background: var(--surface-3);
  color: var(--text);
}
.toast-item-enter-active,
.toast-item-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.toast-item-enter-from,
.toast-item-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
