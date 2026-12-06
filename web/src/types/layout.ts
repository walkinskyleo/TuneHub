/**
 * 布局分区的键。
 *
 * 常驻区域（topbar / main / player）也在里面，但只有带显隐开关的分区才进
 * `LayoutVisible`；`player` 的显隐归 player store（队列为空 / 手动收起底栏），
 * 不在这里再存一份。
 */
export type RegionKey =
  | 'topbar'
  | 'toolbar'
  | 'nav'
  | 'aside'
  | 'main'
  | 'inspector'
  | 'panel'
  | 'player';

/** 可显隐的分区（= LayoutVisible 的键），与 `layout/regions.ts` 的 toggle 区域一一对应 */
export type LayoutRegion = Exclude<RegionKey, 'topbar' | 'main' | 'player'>;

export type LayoutVisible = Partial<Record<LayoutRegion, boolean>>;

/** 左右栏和底部面板的比例（百分比）；导航栏是固定宽度，走 CSS 变量 --nav-w */
export interface LayoutSizes {
  aside: number;
  inspector: number;
  panel: number;
}
