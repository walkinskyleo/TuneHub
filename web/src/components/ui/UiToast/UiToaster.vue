<template>
  <ToastProvider label="通知" swipe-direction="right">
    <ToastPortal>
      <ToastViewport class="ui-toast-viewport" label="通知">
        <UiToast
          v-for="t in toasts"
          :key="t.id"
          :text="t.text"
          :kind="t.kind"
          :duration="t.duration"
          :open="t.open"
          @update:open="onOpenChange(t.id, $event)"
        />
      </ToastViewport>
    </ToastPortal>
  </ToastProvider>
</template>

<script setup lang="ts">
import { ToastPortal, ToastProvider, ToastViewport } from 'reka-ui';
import { dismissToast, toasts } from '../../../stores/toast';
import UiToast from './UiToast.vue';

function onOpenChange(id: number, open: boolean) {
  if (!open) dismissToast(id);
}
</script>
