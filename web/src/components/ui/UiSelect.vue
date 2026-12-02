<script setup lang="ts">
import type { Component } from 'vue';
import { computed } from 'vue';
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectViewport
} from 'reka-ui';
import IconCaretDown from '~icons/ph/caret-down';
import IconCheck from '~icons/ph/check';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  /** 传 ~icons/ph/xxx 组件；仅作装饰，不参与可访问名称。 */
  icon?: Component;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    options: SelectOption[];
    size?: 'xs' | 'sm' | 'md';
    placeholder?: string;
    ariaLabel?: string;
    disabled?: boolean;
    id?: string;
    name?: string;
    sideOffset?: number;
    align?: 'start' | 'center' | 'end';
  }>(),
  { size: 'md', placeholder: '请选择', sideOffset: 6, align: 'start' }
);

const model = defineModel<string>({ required: true });
const emit = defineEmits<{ (e: 'select', value: string): void }>();

const selectedOption = computed(() => props.options.find((o) => o.value === model.value));
</script>

<template>
  <SelectRoot v-slot="{ open }" v-model="model" :disabled="disabled" :name="name">
    <SelectTrigger
      :id="id"
      class="ui-select-trigger"
      :class="size !== 'md' && `ui-select-trigger--${size}`"
      :aria-label="ariaLabel"
    >
      <span class="ui-select-value">
        <slot name="default" :value="model" :option="selectedOption" :open="open">
          {{ selectedOption?.label ?? placeholder }}
        </slot>
      </span>
      <SelectIcon class="ui-select-icon"><IconCaretDown /></SelectIcon>
    </SelectTrigger>

    <SelectPortal>
      <SelectContent
        class="ui-select-content"
        position="popper"
        :side-offset="sideOffset"
        :align="align"
        :collision-padding="8"
      >
        <SelectViewport class="ui-select-viewport">
          <div v-if="!options.length" class="ui-select-empty">
            <slot name="empty">暂无可选项</slot>
          </div>

          <SelectItem
            v-for="o in options"
            :key="o.value"
            :value="o.value"
            :disabled="o.disabled"
            class="ui-select-item"
            @select="emit('select', o.value)"
          >
            <component :is="o.icon" v-if="o.icon" class="ui-select-item-icon" aria-hidden="true" />
            <span class="ui-select-item-main">
              <slot name="item" :option="o" :selected="o.value === model">
                <SelectItemText class="ui-select-item-label">{{ o.label }}</SelectItemText>
                <span v-if="o.description" class="ui-select-item-desc">{{ o.description }}</span>
              </slot>
            </span>
            <SelectItemIndicator class="ui-select-item-indicator"><IconCheck /></SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
