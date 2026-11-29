<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'default' | 'primary' | 'ghost' | 'danger';
    size?: 'xs' | 'sm' | 'md' | 'lg';
    icon?: boolean;
    disabled?: boolean;
    type?: 'button' | 'submit';
  }>(),
  { variant: 'default', size: 'md', icon: false, disabled: false, type: 'button' }
);
</script>

<template>
  <button
    :type="type"
    class="ui-btn"
    :class="[
      variant !== 'default' && `ui-btn--${variant}`,
      size !== 'md' && `ui-btn--${size}`,
      icon && 'ui-btn--icon'
    ]"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
