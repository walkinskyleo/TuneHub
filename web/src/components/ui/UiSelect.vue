<script setup lang="ts">
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectViewport
} from 'reka-ui';
import IconCaretDown from '~icons/ph/caret-down';

export interface SelectOption {
  value: string;
  label: string;
}

const props = withDefaults(
  defineProps<{
    options: SelectOption[];
    size?: 'xs' | 'sm' | 'md';
    placeholder?: string;
    ariaLabel?: string;
  }>(),
  { size: 'md', placeholder: '请选择' }
);

const model = defineModel<string>({ required: true });

/**
 * 弹层被 Teleport 到 body：scoped 样式无法命中，因此这里直接内联兜底一遍，
 * 保证任何环境下都有不透明面板（background 用 token，跟随深浅色）。
 */
const contentStyle = {
  minWidth: '160px',
  maxHeight: '300px',
  overflow: 'auto',
  padding: '4px',
  background: 'var(--surface)',
  backgroundColor: 'var(--surface)',
  color: 'var(--text)',
  border: '1px solid var(--border)',
  borderRadius: '12px',
  boxShadow: '0 16px 48px rgba(17, 24, 39, 0.16)'
};

function labelOf(value: string): string {
  return props.options.find((o) => o.value === value)?.label ?? props.placeholder;
}
</script>

<template>
  <SelectRoot v-model="model">
    <SelectTrigger
      class="ui-select-trigger"
      :class="size !== 'md' && `ui-select-trigger--${size}`"
      :aria-label="ariaLabel"
    >
      <span>{{ labelOf(model) }}</span>
      <SelectIcon class="ui-select-icon"><IconCaretDown /></SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        class="ui-select-content"
        position="popper"
        :side-offset="4"
        :style="contentStyle"
      >
        <SelectViewport class="ui-select-viewport">
          <SelectItem v-for="o in options" :key="o.value" :value="o.value" class="ui-select-item">
            <SelectItemText>{{ o.label }}</SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<style scoped>
.ui-select-icon {
  color: var(--text-3);
}
</style>
