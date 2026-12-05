/** LayoutMain 的分区：没给插槽的分区不会渲染 */
export type LayoutRegion = 'top' | 'toolbar' | 'left' | 'panel' | 'right' | 'bottom';

export type LayoutVisible = Partial<Record<LayoutRegion, boolean>>;

/** 左右栏和底栏的比例（百分比）；中栏不设尺寸，自动吃剩余 */
export interface LayoutSizes {
  left: number;
  right: number;
  panel: number;
}
