<template>
  <span v-if="item.checked !== undefined" class="ui-dropdown-menu-item-check" aria-hidden="true">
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
</template>

<script setup lang="ts">
import IconCheck from '~icons/ph/check';
import type { DropdownMenuItem } from '../../types/menu';

defineProps<{ item: DropdownMenuItem }>();
</script>
