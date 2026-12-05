import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useStorage } from '@vueuse/core';
import { PREF, createDebouncedPrefStorage } from '../storage';
import type { LayoutRegion, LayoutSizes, LayoutVisible } from '../types/layout';

const DEFAULT_SIZES: LayoutSizes = { left: 14, right: 20, panel: 30 };

function validSize(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * 主框架分区状态（Pinia）。
 * 显隐和尺寸都落在 localStorage：顶栏「查看」菜单、工具栏、命令层、LayoutMain 共用这一份。
 */
export const useLayoutStore = defineStore('layout', () => {
  const stored = createDebouncedPrefStorage(100);

  const visible = useStorage<LayoutVisible>(
    PREF.layoutVisible,
    { right: false, panel: false, toolbar: false },
    stored,
    { mergeDefaults: true },
  );

  const sizes = useStorage<LayoutSizes>(PREF.layoutSizes, DEFAULT_SIZES, stored, {
    mergeDefaults: (storedSizes, defaults) => ({
      left: validSize(storedSizes?.left, defaults.left),
      right: validSize(storedSizes?.right, defaults.right),
      panel: validSize(storedSizes?.panel, defaults.panel),
    }),
  });

  /** 禅模式进入前的显隐；不持久化 */
  const zenSaved = ref<Pick<LayoutVisible, 'toolbar' | 'left' | 'right' | 'panel'> | null>(null);

  function setVisible(next: LayoutVisible) {
    visible.value = { ...next };
  }

  function isRegionOn(region: LayoutRegion): boolean {
    return visible.value[region] !== false;
  }

  function setRegion(region: LayoutRegion, on: boolean) {
    visible.value = { ...visible.value, [region]: on };
  }

  function toggleRegion(region: LayoutRegion) {
    setRegion(region, !isRegionOn(region));
  }

  function setSizes(next: Partial<LayoutSizes>) {
    sizes.value = {
      left: validSize(next.left, sizes.value.left),
      right: validSize(next.right, sizes.value.right),
      panel: validSize(next.panel, sizes.value.panel),
    };
  }

  /** 禅模式：收起工具栏和所有侧栏，标题栏保留；退出时恢复进来之前的显隐 */
  function toggleZen() {
    if (zenSaved.value) {
      visible.value = { ...visible.value, ...zenSaved.value };
      zenSaved.value = null;
      return;
    }
    zenSaved.value = {
      toolbar: visible.value.toolbar,
      left: visible.value.left,
      right: visible.value.right,
      panel: visible.value.panel,
    };
    visible.value = {
      ...visible.value,
      toolbar: false,
      left: false,
      right: false,
      panel: false,
    };
  }

  return {
    visible,
    sizes,
    setVisible,
    isRegionOn,
    setRegion,
    toggleRegion,
    setSizes,
    toggleZen,
  };
});

/* 兼容现有 import：组件/命令层仍然 import 这些函数，不需要各自取 store。 */
export function isRegionOn(region: LayoutRegion) {
  return useLayoutStore().isRegionOn(region);
}
export function setRegion(region: LayoutRegion, on: boolean) {
  useLayoutStore().setRegion(region, on);
}
export function toggleRegion(region: LayoutRegion) {
  useLayoutStore().toggleRegion(region);
}
export function toggleZen() {
  useLayoutStore().toggleZen();
}
