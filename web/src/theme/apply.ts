import type { ThemeMode } from './state';
import type { LayoutId, SkinId } from './presets';

/**
 * 唯一的主题施加函数：只写 <html> 上的属性，CSS 靠属性选择器接住。
 *
 * 保持“一个维度一个属性”，组件与皮肤都不用知道彼此：
 *   data-theme  = light | dark            明暗（也是插件协议里的 ThemeName）
 *   data-skin   = standard | console | …  皮肤
 *   data-layout = classic | rail | focus  布局
 * 主色三件套（--accent / -weak / -strong）由 accent 模块内联写入，优先级高于皮肤。
 */
export function applyMode(mode: ThemeMode): void {
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
}

export function applySkin(skin: SkinId): void {
  document.documentElement.dataset.skin = skin;
}

export function applyLayout(layout: LayoutId): void {
  document.documentElement.dataset.layout = layout;
}
