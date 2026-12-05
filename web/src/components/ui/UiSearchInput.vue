<script setup lang="ts">
import IconSearch from '~icons/ph/magnifying-glass';
import IconX from '~icons/ph/x';

withDefaults(
  defineProps<{ placeholder?: string; size?: 'sm' | 'md' | 'xs'; clearable?: boolean }>(),
  { placeholder: '搜索…', size: 'md', clearable: true }
);

const model = defineModel<string>({ default: '' });
const emit = defineEmits<{ enter: [] }>();
</script>

<template>
  <div class="ui-search" :class="size !== 'md' && `ui-search--${size}`">
    <IconSearch class="ui-search-ico" aria-hidden="true" />
    <input v-model="model" name="q" :placeholder="placeholder" @keyup.enter="emit('enter')" />
    <button v-if="clearable && model" type="button" class="ui-search-clear" aria-label="清除" @click="model = ''">
      <IconX />
    </button>
  </div>
</template>
