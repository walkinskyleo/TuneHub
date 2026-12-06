import type { Component } from 'vue';
import { closeDrawer, drawerOpen, drawerView, openDrawer } from '../../stores/drawer';
import QuickPanel from './QuickPanel.vue';
import ThemeView from './ThemeView.vue';

/**
 * 抽屉内置视图注册表。
 * 新增一个用途只要两步：加一个视图组件，在下面登记一条（id → 标题 + 组件），
 * 宿主 AppDrawer 不用改；命令层与菜单通过 id 打开，不 import 视图组件。
 */
export interface DrawerViewDefinition {
  title: string;
  subtitle?: string;
  component: Component;
}

export const DRAWER_VIEWS = {
  quick: { title: '快捷面板', subtitle: '常用入口与最近编辑', component: QuickPanel },
  theme: { title: '主题', subtitle: '明暗、皮肤、布局、主色与背景', component: ThemeView },
} as const satisfies Record<string, DrawerViewDefinition>;

export type DrawerKey = keyof typeof DRAWER_VIEWS;

/** 按 id 打开（切换视图） */
export function openDrawerByKey(key: DrawerKey): void {
  openDrawer(DRAWER_VIEWS[key]);
}

/** 同一个视图再触发一次就收起；换视图则直接切过去 */
export function toggleDrawerByKey(key: DrawerKey): void {
  const def = DRAWER_VIEWS[key];
  if (drawerOpen.value && drawerView.value?.component === def.component) closeDrawer();
  else openDrawer(def);
}
