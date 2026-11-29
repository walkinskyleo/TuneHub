<script setup lang="ts">
defineProps<{ ariaLabel?: string }>();
</script>

<template>
  <p class="ui-hint" :aria-label="ariaLabel"><slot /></p>
</template>
