import type { Component } from 'vue';

export type DropdownMenuItemType = 'item' | 'label' | 'separator';

export interface DropdownMenuItem {
  label?: string;
  description?: string;
  icon?: Component;
  disabled?: boolean;
  /** 默认 item；label/separator 不响应点击。 */
  type?: DropdownMenuItemType;
  /** 非空时渲染为子菜单，可继续嵌套。 */
  children?: DropdownMenuItem[];
  /** 点击叶子项时先调用，再触发根组件的 @select。 */
  onSelect?: (event: Event) => void;
}
