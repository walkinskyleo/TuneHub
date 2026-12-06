import { shallowReactive, type Component } from 'vue';
import { useLayoutStore } from './layout';

/** 能装页面内容的区域：左栏 / 右侧栏 / 底部面板（都是宿主） */
export type ViewRegion = 'aside' | 'inspector' | 'panel';

export interface RegionView {
  /** 每次打开自增，用作组件 key，切内容时强制重建 */
  id: number;
  /** 区域头部标题；不传就用注册表里的 label */
  title?: string;
  component: Component;
  /** 传给组件的 props；事件用 onXxx 传 */
  props?: Record<string, unknown>;
}

/** 三个动态区域各一份内容；null = 空态 */
export const regionViews = shallowReactive<Record<ViewRegion, RegionView | null>>({
  aside: null,
  inspector: null,
  panel: null,
});

let seq = 0;

export function regionView(key: ViewRegion): RegionView | null {
  return regionViews[key];
}

/** 放入内容并展开该区域（页面里只管「打开什么」，显隐由这里统一处理） */
export function openRegion(key: ViewRegion, view: Omit<RegionView, 'id'>): void {
  regionViews[key] = { ...view, id: ++seq };
  useLayoutStore().setRegion(key, true);
}

/** 清空内容但保留区域（导航换页时右栏留在原地显示空态） */
export function clearRegion(key: ViewRegion): void {
  regionViews[key] = null;
}

/** 关闭区域：清内容 + 收起（区域自带的 ✕ 按钮走这里） */
export function closeRegion(key: ViewRegion): void {
  regionViews[key] = null;
  useLayoutStore().setRegion(key, false);
}

/** 这个区域现在装的是不是某个组件（例如整理面板的按钮高亮） */
export function isRegionView(key: ViewRegion, component: Component): boolean {
  return regionViews[key]?.component === component;
}
