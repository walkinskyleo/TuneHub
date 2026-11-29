<script setup lang="ts">
withDefaults(defineProps<{ icon?: boolean; text?: string }>(), { icon: true });
</script>

<template>
  <div class="ui-empty">
    <slot name="icon">
      <span v-if="icon" class="ui-empty-ico">◌</span>
    </slot>
    <span v-if="text">{{ text }}</span>
    <slot />
  </div>
</template>
