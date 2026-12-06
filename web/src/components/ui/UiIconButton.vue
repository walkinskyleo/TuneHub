<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    label: string;
    size?: 'sm' | 'md' | 'lg';
    ghost?: boolean;
    active?: boolean;
    disabled?: boolean;
    /**
     * 原生悬停提示：默认用 label。
     * 外面已经套了 UiTooltip 时传 false，否则两个提示会叠在一起。
     */
    title?: string | false;
  }>(),
  { size: 'md', ghost: false, active: false, disabled: false }
);

const nativeTitle = computed(() => (props.title === undefined ? props.label : props.title));
</script>

<template>
  <button
    type="button"
    class="ui-icon-btn"
    :class="[
      size !== 'md' && `ui-icon-btn--${size}`,
      ghost && 'ui-icon-btn--ghost',
      active && 'ui-icon-btn--active'
    ]"
    :aria-label="label"
    :title="nativeTitle || undefined"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
