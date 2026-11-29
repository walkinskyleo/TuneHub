<template>
  <div class="win-controls">
    <button type="button" class="win-btn" title="最小化" aria-label="最小化" @click="desktop?.minimize()">
      <IconMinus />
    </button>
    <button
      type="button"
      class="win-btn"
      :title="maximized ? '向下还原' : '最大化'"
      :aria-label="maximized ? '向下还原' : '最大化'"
      @click="toggle"
    >
      <IconCopySimple v-if="maximized" />
      <IconSquare v-else />
    </button>
    <button type="button" class="win-btn win-btn--close" title="关闭" aria-label="关闭" @click="desktop?.close()">
      <IconX />
    </button>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import IconMinus from '~icons/ph/minus';
import IconSquare from '~icons/ph/square';
import IconCopySimple from '~icons/ph/copy-simple';
import IconX from '~icons/ph/x';
import { desktop } from '../desktop';

const maximized = ref(false);
let off: (() => void) | undefined;

async function toggle() {
  const value = await desktop?.toggleMaximize();
  if (typeof value === 'boolean') maximized.value = value;
}

onMounted(async () => {
  if (!desktop) return;
  maximized.value = await desktop.isMaximized();
  off = desktop.onMaximizedChange((value) => {
    maximized.value = value;
  });
});

onBeforeUnmount(() => off?.());
</script>
