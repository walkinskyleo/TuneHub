<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string;
    size?: 'sm' | 'md' | 'lg';
    ghost?: boolean;
    active?: boolean;
    disabled?: boolean;
  }>(),
  { size: 'md', ghost: false, active: false, disabled: false }
);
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
    :title="label"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
