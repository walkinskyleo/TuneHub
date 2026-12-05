import { shallowRef, type Component } from 'vue';

/**
 * 右侧「辅助侧边栏」的内容：任何页面都可以把组件页面塞进来
 * （文件夹页的作品/文件详情就是这么放进去的）。
 */
export interface InspectorView {
  /** 每次打开自增，用作组件 key，切内容时强制重建 */
  id: number;
  /** 面板顶部标题；不传就只显示关闭按钮 */
  title?: string;
  component: Component;
  /** 传给组件的 props；事件用 onXxx 传 */
  props?: Record<string, unknown>;
}

export const inspectorView = shallowRef<InspectorView | null>(null);

let seq = 0;

export function openInspector(view: Omit<InspectorView, 'id'>) {
  inspectorView.value = { ...view, id: ++seq };
}

export function closeInspector() {
  inspectorView.value = null;
}
