<script setup lang="ts">
withDefaults(
  defineProps<{ rows?: number; placeholder?: string; disabled?: boolean; ariaLabel?: string }>(),
  { rows: 4, disabled: false }
);

const model = defineModel<string>({ default: '' });
</script>

<template>
  <textarea
    v-model="model"
    class="ui-textarea"
    :rows="rows"
    :placeholder="placeholder"
    :disabled="disabled"
    :aria-label="ariaLabel"
  />
</template>
