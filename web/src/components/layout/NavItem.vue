<script setup lang="ts">
import type { Component } from 'vue';
import UiTooltip from '../ui/UiTooltip.vue';

/**
 * 导航项：图标 + 名称。
 * 悬停提示走 UiTooltip（图标栏布局下只显示图标，全靠这条提示认路），
 * 所以这里不写原生 title，避免两个提示叠在一起。
 */
defineProps<{ to: string; label: string; icon: Component }>();
</script>

<template>
  <UiTooltip :text="label" side="right">
    <router-link :to="to" class="nav-item">
      <span class="nav-ico"><component :is="icon" /></span>
      <span class="nav-label">{{ label }}</span>
    </router-link>
  </UiTooltip>
</template>
