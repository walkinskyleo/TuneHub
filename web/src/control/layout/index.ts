import type { LayoutRegion } from '../../components/layout/LayoutMain.vue';
import { isRegionOn, setRegion, toggleRegion, toggleZen } from '../../stores/layout';
import { toggleTheme } from '../../theme';

export { isRegionOn, toggleRegion, toggleZen, toggleTheme };

export function showRegion(region: LayoutRegion) {
  setRegion(region, true);
}

export function hideRegion(region: LayoutRegion) {
  setRegion(region, false);
}

/** 整窗全屏（F11）；Electron 与浏览器都走这个 API */
export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}
