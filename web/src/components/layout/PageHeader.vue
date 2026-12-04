<script setup lang="ts">
withDefaults(
  defineProps<{
    meta?: string;
  }>(),
  { meta: '' },
);
</script>

<template>
  <header class="page-header">
    <div class="ph-main">
      <slot>
        <span v-if="meta" class="ph-meta">{{ meta }}</span>
      </slot>
    </div>
    <div v-if="$slots.actions" class="ph-actions">
      <slot name="actions" />
    </div>
  </header>
</template>
