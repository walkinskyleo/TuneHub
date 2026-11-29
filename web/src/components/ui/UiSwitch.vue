<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui';

withDefaults(defineProps<{ size?: 'sm' | 'md'; ariaLabel?: string; disabled?: boolean }>(), {
  size: 'md',
  disabled: false
});

const model = defineModel<boolean>({ default: false });
</script>

<template>
  <SwitchRoot
    v-model="model"
    class="ui-switch"
    :class="size === 'sm' && 'ui-switch--sm'"
    :aria-label="ariaLabel"
    :disabled="disabled"
  >
    <SwitchThumb class="ui-switch-thumb" />
  </SwitchRoot>
</template>
