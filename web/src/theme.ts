/**
 * 主题系统对外入口。
 *
 * 实现按层拆在 `./theme/` 目录：state（状态与持久化）、apply（写属性）、
 * presets（皮肤与布局元数据）、accent（主色覆盖）、background（背景覆盖）。
 * 组件统一从这里 import，不要直接引 `./theme/state` 之类的内部文件。
 *
 * 五个维度互相独立、可任意组合：
 *   明暗  data-theme  = light | dark
 *   皮肤  data-skin   = standard | console | soft | island
 *   主色  <html> 内联变量（优先级最高）
 *   布局  data-layout = classic | rail | focus
 *   背景  <html> 内联变量（只覆盖 --bg / --surface-2，按明暗收敛）
 */
export {
  theme,
  modeSetting,
  skin,
  layout,
  bgId,
  bgHex,
  setMode,
  setSkin,
  setLayout,
  setBackground,
  setCustomBackground,
  toggleTheme,
} from './theme/state';
export type { ThemeMode, ThemeModeSetting } from './theme/state';
export { SKINS, DEFAULT_SKIN, isSkinId, normalizeSkinId, skinName } from './theme/presets';
export type { SkinId, SkinPreset } from './theme/presets';
export { LAYOUTS, DEFAULT_LAYOUT, isLayoutId, normalizeLayoutId } from './theme/presets';
export type { LayoutId, LayoutPreset } from './theme/presets';
export { ACCENTS, accentHex, accentId, normalizeHex, setAccent, setCustomAccent } from './theme/accent';
export type { AccentPreset } from './theme/accent';
export { BACKGROUNDS, FOLLOW_SKIN, DEFAULT_BG_HEX, deriveLadder, resolveBackground } from './theme/background';
export type { AppliedBackground, BackgroundPreset } from './theme/background';
