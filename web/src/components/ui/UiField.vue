<script setup lang="ts">
withDefaults(defineProps<{ label?: string; forId?: string }>(), {});
</script>

<template>
  <label class="ui-field">
    <span v-if="label" class="ui-field-label">{{ label }}</span>
    <slot />
  </label>
</template>
