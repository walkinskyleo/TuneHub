import type { Component } from 'vue';
import type { RegionKey } from '../types/layout';
import AppTopbar from '../components/layout/AppTopbar.vue';
import AppToolbar from '../components/layout/AppToolbar.vue';
import AppNavbar from '../components/layout/AppNavbar.vue';
import AppMain from '../components/layout/AppMain.vue';
import AppRegionHost from '../components/layout/AppRegionHost.vue';
import PlayerBar from '../components/PlayerBar.vue';
import { REGIONS } from './regions';

/**
 * 区域 → 宿主组件。
 *
 * 静态区域直接给组件；动态区域（aside / inspector / panel）统一用 AppRegionHost，
 * 它会去 stores/regionViews 取当前页面。换某个区域的内容 = 换这张表里的一行，
 * 或对动态区域调用 openRegion。
 */
export const HOSTS: Record<RegionKey, Component> = {
  topbar: AppTopbar,
  toolbar: AppToolbar,
  nav: AppNavbar,
  aside: AppRegionHost,
  main: AppMain,
  inspector: AppRegionHost,
  panel: AppRegionHost,
  player: PlayerBar,
};

if (import.meta.env.DEV) {
  const missing = REGIONS.filter((r) => !HOSTS[r.key]).map((r) => r.key);
  if (missing.length) console.warn('[layout] 以下区域缺少宿主组件：', missing);
}
