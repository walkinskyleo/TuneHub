<script setup lang="ts">
import type { VNode } from 'vue';
import { DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui';
import UiDropdownMenuContent from './UiDropdownMenuContent.vue';
import type { DropdownMenuItem } from '../../../types/menu';

defineSlots<{
  default?: (props: { open: boolean }) => VNode[];
  item?: (props: { item: DropdownMenuItem }) => VNode[];
}>();

withDefaults(
  defineProps<{
    items: DropdownMenuItem[];
    disabled?: boolean;
    modal?: boolean;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
    sideOffset?: number;
    collisionPadding?: number;
    contentClass?: string;
  }>(),
  {
    disabled: false,
    modal: true,
    side: 'bottom',
    align: 'start',
    sideOffset: 8,
    collisionPadding: 8
  }
);

const emit = defineEmits<{ select: [item: DropdownMenuItem, event: Event] }>();

function handleSelect(item: DropdownMenuItem, event: Event) {
  emit('select', item, event);
}
</script>

<template>
  <DropdownMenuRoot v-slot="{ open }" :modal="modal">
    <!--
      触发器只留菜单这一层。不要在外面再套 Tooltip 触发器：两层 as-child
      合并到同一个按钮后，菜单的点击会失效（踩过）。需要悬停提示就用原生 title。
    -->
    <DropdownMenuTrigger v-if="$slots.default" as-child :disabled="disabled">
      <slot :open="open" />
    </DropdownMenuTrigger>

    <DropdownMenuPortal>
      <UiDropdownMenuContent
        :items="items"
        :side="side"
        :align="align"
        :side-offset="sideOffset"
        :collision-padding="collisionPadding"
        :content-class="contentClass"
        @select="handleSelect"
      >
        <template v-if="$slots.item" #item="slotProps">
          <slot name="item" v-bind="slotProps" />
        </template>
      </UiDropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
