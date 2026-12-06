import { ref, shallowRef, type Component } from 'vue';

/**
 * 应用级底部抽屉：一个通用宿主。
 *
 * 用法与区域宿主（stores/regionViews）一致——打开时把「要显示什么」传进来，
 * 宿主 AppDrawer 只负责壳、动画、遮罩、标题与关闭，不认识具体视图。
 * 内置的两个视图在 components/drawer/views.ts 登记（quick / theme）。
 */
export interface DrawerView {
  /** 每次打开自增，用作组件 key，切视图时强制重建 */
  id: number;
  title?: string;
  subtitle?: string;
  component: Component;
  /** 传给视图组件的 props；事件用 onXxx 传 */
  props?: Record<string, unknown>;
}

export const drawerOpen = ref(false);
export const drawerView = shallowRef<DrawerView | null>(null);

let seq = 0;

/** 打开抽屉并切换到指定视图 */
export function openDrawer(view: Omit<DrawerView, 'id'>) {
  drawerView.value = { ...view, id: ++seq };
  drawerOpen.value = true;
}

/** Reka 的 open 状态回写；保留当前视图，下次打开还是它 */
export function setDrawerOpen(open: boolean) {
  drawerOpen.value = open;
}

/** 只收起，不清视图：再打开时回到同一个面板 */
export function closeDrawer() {
  drawerOpen.value = false;
}
