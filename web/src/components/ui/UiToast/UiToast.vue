<template>
  <ToastRoot
    :open="open"
    :duration="duration"
    :type="kind === 'error' ? 'foreground' : 'background'"
    class="ui-toast"
    :class="`ui-toast--${kind}`"
    @update:open="emit('update:open', $event)"
  >
    <template #default="{ remaining, duration: total }">
      <component :is="icons[kind]" class="ui-toast-icon" aria-hidden="true" />
      <div class="ui-toast-body">
        <ToastTitle class="ui-toast-title">{{ text }}</ToastTitle>
      </div>
      <ToastClose class="ui-toast-close" aria-label="关闭通知">
        <IconX />
      </ToastClose>
      <span
        v-if="total > 0 && remaining > 0"
        class="ui-toast-progress"
        :style="{ width: `${(remaining / total) * 100}%` }"
        aria-hidden="true"
      ></span>
    </template>
  </ToastRoot>
</template>

<script setup lang="ts">
import { ToastClose, ToastRoot, ToastTitle } from 'reka-ui';
import type { Component } from 'vue';
import IconCheckCircle from '~icons/ph/check-circle';
import IconInfo from '~icons/ph/info';
import IconX from '~icons/ph/x';
import IconXCircle from '~icons/ph/x-circle';
import type { ToastKind } from '../../../stores/toast';

defineProps<{
  text: string;
  kind: ToastKind;
  duration: number;
  open: boolean;
}>();

const emit = defineEmits<{ 'update:open': [boolean] }>();

const icons: Record<ToastKind, Component> = {
  info: IconInfo,
  success: IconCheckCircle,
  error: IconXCircle,
};
</script>
