<script setup lang="ts">
import { computed, type VNode } from 'vue';
import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem as RekaDropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from 'reka-ui';
import IconCaretRight from '~icons/ph/caret-right';
import IconCheck from '~icons/ph/check';
import type { DropdownMenuItem } from './types';

defineOptions({ name: 'UiDropdownMenuContent' });

defineSlots<{
  item?: (props: { item: DropdownMenuItem }) => VNode[];
}>();

const props = withDefaults(
  defineProps<{
    items: DropdownMenuItem[];
    sub?: boolean;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
    sideOffset?: number;
    collisionPadding?: number;
    contentClass?: string;
  }>(),
  {
    sub: false,
    side: 'bottom',
    align: 'start',
    sideOffset: 8,
    collisionPadding: 8
  }
);

const emit = defineEmits<{ select: [item: DropdownMenuItem, event: Event] }>();

const contentProps = computed(() =>
  props.sub
    ? { sideOffset: 4, alignOffset: -4, collisionPadding: 8 }
    : {
        side: props.side,
        align: props.align,
        sideOffset: props.sideOffset,
        collisionPadding: props.collisionPadding
      }
);

function handleSelect(item: DropdownMenuItem, event: Event) {
  item.onSelect?.(event);
  emit('select', item, event);
}

function forwardSelect(item: DropdownMenuItem, event: Event) {
  emit('select', item, event);
}
</script>

<template>
  <component
    :is="sub ? DropdownMenuSubContent : DropdownMenuContent"
    class="ui-dropdown-menu-content"
    :class="contentClass"
    v-bind="contentProps"
  >
    <div class="ui-dropdown-menu-viewport">
      <div v-if="!items.length" class="ui-dropdown-menu-empty">暂无菜单项</div>

      <DropdownMenuGroup v-else class="ui-dropdown-menu-group">
        <template v-for="(item, index) in items" :key="index">
          <DropdownMenuLabel v-if="item.type === 'label'" class="ui-dropdown-menu-label">
            {{ item.label }}
          </DropdownMenuLabel>

          <DropdownMenuSeparator
            v-else-if="item.type === 'separator'"
            class="ui-dropdown-menu-separator"
          />

          <DropdownMenuSub v-else-if="item.children?.length">
            <DropdownMenuSubTrigger
              as="button"
              type="button"
              :disabled="item.disabled"
              :text-value="item.label"
              class="ui-dropdown-menu-item"
            >
              <slot name="item" :item="item">
                <component
                  :is="item.icon"
                  v-if="item.icon"
                  class="ui-dropdown-menu-item-icon"
                  aria-hidden="true"
                />
                <span class="ui-dropdown-menu-item-main">
                  <span class="ui-dropdown-menu-item-label">{{ item.label }}</span>
                  <span v-if="item.description" class="ui-dropdown-menu-item-description">
                    {{ item.description }}
                  </span>
                </span>
              </slot>
              <IconCaretRight class="ui-dropdown-menu-chevron" aria-hidden="true" />
            </DropdownMenuSubTrigger>

            <UiDropdownMenuContent
              sub
              :items="item.children"
              @select="forwardSelect"
            >
              <template v-if="$slots.item" #item="slotProps">
                <slot name="item" v-bind="slotProps" />
              </template>
            </UiDropdownMenuContent>
          </DropdownMenuSub>

          <RekaDropdownMenuItem
            v-else
            :disabled="item.disabled"
            :text-value="item.label"
            class="ui-dropdown-menu-item"
            @select="handleSelect(item, $event)"
          >
            <slot name="item" :item="item">
              <span
                v-if="item.checked !== undefined"
                class="ui-dropdown-menu-item-check"
                aria-hidden="true"
              >
                <IconCheck v-if="item.checked" />
              </span>
              <component
                :is="item.icon"
                v-if="item.icon"
                class="ui-dropdown-menu-item-icon"
                aria-hidden="true"
              />
              <span class="ui-dropdown-menu-item-main">
                <span class="ui-dropdown-menu-item-label">{{ item.label }}</span>
                <span v-if="item.description" class="ui-dropdown-menu-item-description">
                  {{ item.description }}
                </span>
              </span>
              <span v-if="item.shortcut" class="ui-dropdown-menu-shortcut">{{ item.shortcut }}</span>
            </slot>
          </RekaDropdownMenuItem>
        </template>
      </DropdownMenuGroup>
    </div>
  </component>
</template>
