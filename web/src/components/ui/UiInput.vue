<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'xs';
    placeholder?: string;
    type?: string;
    disabled?: boolean;
    ariaLabel?: string;
  }>(),
  { size: 'md', type: 'text', disabled: false }
);

const model = defineModel<string>({ default: '' });
</script>

<template>
  <input
    v-model="model"
    class="ui-input"
    :class="size !== 'md' && `ui-input--${size}`"
    :type="type"
    :placeholder="placeholder"
    :disabled="disabled"
    :aria-label="ariaLabel"
  />
</template>
