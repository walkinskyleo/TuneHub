<script setup lang="ts">
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui';
import IconCheck from '~icons/ph/check';
import IconMinus from '~icons/ph/minus';

withDefaults(defineProps<{ size?: 'sm' | 'md'; ariaLabel?: string; disabled?: boolean }>(), {
  size: 'md',
  disabled: false
});

const model = defineModel<boolean | 'indeterminate'>({ default: false });
</script>

<template>
  <CheckboxRoot
    v-model="model"
    class="ui-checkbox"
    :class="size === 'sm' && 'ui-checkbox--sm'"
    :aria-label="ariaLabel"
    :disabled="disabled"
  >
    <CheckboxIndicator class="ui-checkbox-ind">
      <IconMinus v-if="model === 'indeterminate'" />
      <IconCheck v-else />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>
