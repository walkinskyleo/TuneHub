<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string;
    meta?: string;
  }>(),
  { title: '', meta: '' },
);
</script>

<template>
  <header class="page-header">
    <div class="ph-main">
      <slot>
        <h1 v-if="title" class="ph-title">{{ title }}</h1>
      </slot>
      <span v-if="meta" class="ph-meta">{{ meta }}</span>
    </div>
    <div v-if="$slots.actions" class="ph-actions">
      <slot name="actions" />
    </div>
  </header>
</template>
