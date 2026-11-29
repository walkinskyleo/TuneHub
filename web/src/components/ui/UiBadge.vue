<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'default' | 'accent' | 'success' | 'warn' | 'danger' | 'info';
    pill?: boolean;
    plain?: boolean;
  }>(),
  { tone: 'default', pill: false, plain: false }
);
</script>

<template>
  <span
    class="ui-badge"
    :class="[tone !== 'default' && `ui-badge--${tone}`, pill && 'ui-badge--pill', plain && 'ui-badge--plain']"
  >
    <slot />
  </span>
</template>
