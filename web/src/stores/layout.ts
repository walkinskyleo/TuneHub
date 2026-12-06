import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useStorage } from '@vueuse/core';
import { PREF, createDebouncedPrefStorage } from '../storage';
import { LAYOUTS, setLayout, type LayoutId } from '../theme';
import { REGIONS } from '../layout/regions';
import { defaultVisible, migrateSizes, migrateVisible } from '../layout/migrate';
import type { LayoutRegion, LayoutSizes, LayoutVisible } from '../types/layout';

function validSize(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * 主框架分区状态（Pinia）。
 *
 * 显隐和尺寸都落在 localStorage：顶栏「查看」菜单、顶栏开关、命令层、LayoutMain 共用这一份。
 * 默认值、禅模式范围、尺寸约束都来自 layout/regions.ts——这里不再手写分区清单。
 */
export const useLayoutStore = defineStore('layout', () => {
  const stored = createDebouncedPrefStorage(100);

  const visible = useStorage<LayoutVisible>(PREF.layoutVisible, defaultVisible(), stored, {
    // 旧版存的是 left/right；读一次就换成 aside/inspector
    mergeDefaults: (value) => migrateVisible(value),
  });

  const sizes = useStorage<LayoutSizes>(PREF.layoutSizes, migrateSizes(null), stored, {
    mergeDefaults: (value) => migrateSizes(value),
  });

  /** 禅模式进入前的显隐；不持久化 */
  const zenSaved = ref<LayoutVisible | null>(null);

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
    const cur = sizes.value;
    sizes.value = {
      aside: validSize(next.aside, cur.aside),
      inspector: validSize(next.inspector, cur.inspector),
      panel: validSize(next.panel, cur.panel),
    };
  }

  /** 禅模式：收起所有带 zen 的分区（顶栏与播放栏保留）；再点一次恢复进来之前的显隐 */
  function toggleZen() {
    if (zenSaved.value) {
      visible.value = { ...visible.value, ...zenSaved.value };
      zenSaved.value = null;
      return;
    }
    const saved: LayoutVisible = {};
    for (const spec of REGIONS) {
      if (!spec.zen || !spec.toggle) continue;
      const key = spec.key as LayoutRegion;
      saved[key] = isRegionOn(key);
    }
    zenSaved.value = saved;
    const next: LayoutVisible = { ...visible.value };
    for (const key of Object.keys(saved) as LayoutRegion[]) next[key] = false;
    visible.value = next;
  }

  /**
   * 应用一个布局预设：先切形态（data-layout 属性 + 持久化），再把该预设的
   * 分区显隐与栏宽写一次。只在用户主动切布局时调用——启动时只恢复属性，
   * 不动用户改过的显隐，否则每次开 App 都会把他们的调整覆盖掉。
   */
  function applyPreset(id: LayoutId) {
    const preset = LAYOUTS.find((l) => l.id === id);
    if (!preset) return;
    setLayout(preset.id);
    visible.value = { ...visible.value, ...preset.regions };
    sizes.value = { ...sizes.value, ...preset.sizes };
  }

  return {
    visible,
    sizes,
    isRegionOn,
    setRegion,
    toggleRegion,
    setSizes,
    applyPreset,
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
