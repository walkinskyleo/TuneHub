<template>
  <component
    :is="content"
    class="ui-dropdown-menu-content topbar-menu"
    v-bind="contentProps"
  >
    <div class="ui-dropdown-menu-viewport">
      <div v-if="!items.length" class="ui-dropdown-menu-empty">暂无菜单项</div>

      <MenubarGroup v-else class="ui-dropdown-menu-group">
        <template v-for="(item, index) in items" :key="index">
          <MenubarLabel v-if="item.type === 'label'" class="ui-dropdown-menu-label">
            {{ item.label }}
          </MenubarLabel>

          <MenubarSeparator
            v-else-if="item.type === 'separator'"
            class="ui-dropdown-menu-separator"
          />

          <MenubarSub v-else-if="item.children?.length">
            <MenubarSubTrigger
              class="ui-dropdown-menu-item"
              :disabled="item.disabled"
              :text-value="item.label"
            >
              <UiMenuEntryBody :item="item" />
              <IconCaretRight class="ui-dropdown-menu-chevron" aria-hidden="true" />
            </MenubarSubTrigger>

            <UiMenubarContent sub :items="item.children" />
          </MenubarSub>

          <MenubarItem
            v-else
            class="ui-dropdown-menu-item"
            :disabled="item.disabled"
            :text-value="item.label"
            @select="select(item, $event)"
          >
            <UiMenuEntryBody :item="item" />
          </MenubarItem>
        </template>
      </MenubarGroup>
    </div>
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarLabel,
  MenubarSeparator,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
} from 'reka-ui';
import IconCaretRight from '~icons/ph/caret-right';
import UiMenuEntryBody from '../UiMenuEntryBody.vue';
import type { DropdownMenuItem } from '../../../types/menu';

defineOptions({ name: 'UiMenubarContent' });

const props = withDefaults(
  defineProps<{
    items: DropdownMenuItem[];
    sub?: boolean;
    align?: 'start' | 'center' | 'end';
    sideOffset?: number;
    collisionPadding?: number;
  }>(),
  { sub: false, align: 'start', sideOffset: 2, collisionPadding: 8 },
);

const content = computed(() => (props.sub ? MenubarSubContent : MenubarContent));
const contentProps = computed(() =>
  props.sub
    ? { sideOffset: 4, alignOffset: -4, collisionPadding: 8 }
    : {
        align: props.align,
        sideOffset: props.sideOffset,
        collisionPadding: props.collisionPadding,
      },
);

function select(item: DropdownMenuItem, event: Event) {
  item.onSelect?.(event);
}
</script>
