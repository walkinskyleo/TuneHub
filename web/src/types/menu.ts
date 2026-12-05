import type { Component } from 'vue';

export type DropdownMenuItemType = 'item' | 'label' | 'separator';

/** 菜单项数据：DropdownMenu 和 Menubar 共用，不绑定具体 UI 组件 */
export interface DropdownMenuItem {
  label?: string;
  description?: string;
  icon?: Component;
  disabled?: boolean;
  /** 默认 item；label/separator 不响应点击。 */
  type?: DropdownMenuItemType;
  /** 非空时渲染为子菜单，可继续嵌套。 */
  children?: DropdownMenuItem[];
  /** 给了就显示开关位：true 打勾，false 留空（用于「显示/隐藏某某」这类菜单项）。 */
  checked?: boolean;
  /** 右侧快捷键提示，纯展示，例如 'Ctrl+B'。 */
  shortcut?: string;
  /** 点击叶子项时先调用，再触发根组件的 @select。 */
  onSelect?: (event: Event) => void;
}
