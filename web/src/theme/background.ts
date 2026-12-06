import { normalizeHex } from './accent';
import type { ThemeMode } from './state';

/**
 * 背景覆盖层：主题系统里比皮肤更外层的一层，和主色同级（内联变量写在 <html> 上）。
 *
 * 选中背景预设或自定义色时，按当前明暗派生**一整套中性阶梯**：
 *   --bg / --surface / --surface-2 / --surface-3 / --border / --canvas / --track
 * 区域、页层、浮层的 token（--region-*-bg、--surface-page、--surface-overlay）是这些
 * 角色的别名，会自动跟随。文字、状态色、提示反色与阴影仍用皮肤的值——皮肤验证过的
 * 对比组合不动，只重算「画布 ↔ 卡片 ↔ 边框」这组，由下面的明度带与阶梯规则保证安全。
 *
 * 不引入 @ant-design/colors：它是品牌色 10 阶 palette，不保证对比度，和这里的
 * 中性表面阶梯不是一类问题；自研规则还能按现有皮肤校准（约 50 行，零依赖）。
 */

export interface BackgroundPreset {
  id: string;
  name: string;
  /** 参考色；实际应用值按当前明暗收敛，面板展示的也是收敛后的值 */
  hex: string;
}

/** 「跟随皮肤」：清空覆盖，回到皮肤自己的画布 */
export const FOLLOW_SKIN = 'skin';

export const BACKGROUNDS: BackgroundPreset[] = [
  { id: 'mist', name: '雾白', hex: '#edf1f5' },
  { id: 'ice', name: '冷雾', hex: '#d9e8f7' },
  { id: 'pine', name: '松石', hex: '#dcecdf' },
  { id: 'sand', name: '暖砂', hex: '#f1e5cf' },
  { id: 'rose', name: '藕粉', hex: '#f7e0e7' },
  { id: 'dusk', name: '暮紫', hex: '#e9e3f7' },
];

export const DEFAULT_BG_HEX = BACKGROUNDS[0]?.hex ?? '#edf1f5';

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function hexToHsl(hex: string): Hsl {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = ln - c / 2;
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/**
 * 明度带与饱和上限：用户给色相与大致明度，明度被夹进当前模式的带宽、饱和度封顶。
 * 带宽要放得够开，否则预设与自定义色会被抹平成几乎一样（这就是最初「变化不明显」的原因）：
 * 浅色允许 86–97% 的明度、45% 的饱和度；深色 4–14%、36%。
 * 下限仍保证正文与卡片在带内可读——画布再深也不会暗到配不上皮肤的深色文字。
 */
const BAND: Record<ThemeMode, { lMin: number; lMax: number; sMax: number }> = {
  light: { lMin: 86, lMax: 97, sMax: 45 },
  /* 深色上限压到 14%：再亮画布就比卡片（--surface）还亮了，层次会反掉 */
  dark: { lMin: 4, lMax: 14, sMax: 36 },
};

/**
 * 中性阶梯：相对画布明度的偏移（百分点）与饱和度系数。
 * 浅色：卡片比画布亮，下沉区 / 边框 / 滑轨比画布暗；深色全部往上加、缝隙最亮一档。
 * 偏移按默认皮肤校准（light：bg 97 → surface 100 / surface-2 95 / surface-3 92 / border 89；
 * dark：bg 10 → surface 14 / surface-2 17.5 / surface-3 21 / border 19）。
 * 卡片接近中性（sat ×0.25），低层保留一点色相，避免出现荧光卡片。
 */
interface LadderRule {
  surface: number;
  surface2: number;
  surface3: number;
  border: number;
  track: number;
  sat: Record<'surface' | 'surface2' | 'surface3' | 'border' | 'track', number>;
}

const LADDER: Record<ThemeMode, LadderRule> = {
  light: {
    surface: 4,
    surface2: -2,
    surface3: -5,
    border: -8,
    track: -4,
    sat: { surface: 0.25, surface2: 0.45, surface3: 0.5, border: 0.4, track: 0.5 },
  },
  dark: {
    surface: 4,
    surface2: 7.5,
    surface3: 11,
    border: 9,
    track: 12,
    sat: { surface: 0.25, surface2: 0.45, surface3: 0.5, border: 0.4, track: 0.5 },
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export interface AppliedBackground {
  /** 画布色（--bg） */
  bg: string;
  /** 卡片 / 面（--surface） */
  surface: string;
  /** 缝隙 / 下沉区域（--surface-2） */
  surface2: string;
  /** 更深一档（--surface-3） */
  surface3: string;
  /** 描边（--border） */
  border: string;
  /** 分区画布（--canvas），与 surface-2 同色 */
  canvas: string;
  /** 滑轨（--track） */
  track: string;
}

/**
 * 纯函数：任意色 → 当前明暗下的一整套中性阶梯；非法色返回 null。
 * 以后要做「一个基色生成整套皮肤」时也可以复用它。
 */
export function deriveLadder(hex: string, mode: ThemeMode): AppliedBackground | null {
  const normalized = normalizeHex(hex);
  if (!normalized) return null;
  const { h, s, l } = hexToHsl(normalized);
  const band = BAND[mode];
  const rule = LADDER[mode];
  const sat = Math.min(s, band.sMax);
  const bgL = clamp(l, band.lMin, band.lMax);
  const step = (delta: number, satFactor: number) =>
    hslToHex(h, sat * satFactor, clamp(bgL + delta, 0, 100));
  const surface2 = step(rule.surface2, rule.sat.surface2);
  return {
    bg: hslToHex(h, sat, bgL),
    surface: step(rule.surface, rule.sat.surface),
    surface2,
    surface3: step(rule.surface3, rule.sat.surface3),
    border: step(rule.border, rule.sat.border),
    canvas: surface2,
    track: step(rule.track, rule.sat.track),
  };
}

/** 旧名字：背景解析就是这套阶梯（面板预览也用它） */
export const resolveBackground = deriveLadder;

/** 背景覆盖会写的全部 token：跟随皮肤时逐条清除，避免残留上一套阶梯 */
const LADDER_VARS = [
  '--bg',
  '--surface',
  '--surface-2',
  '--surface-3',
  '--border',
  '--canvas',
  '--track',
] as const;

/** 写（或清除）背景覆盖；传 null 表示跟随皮肤 */
export function applyBackground(hex: string | null, mode: ThemeMode): void {
  const root = document.documentElement;
  if (!hex) {
    for (const name of LADDER_VARS) root.style.removeProperty(name);
    return;
  }
  const ladder = deriveLadder(hex, mode);
  if (!ladder) return;
  root.style.setProperty('--bg', ladder.bg);
  root.style.setProperty('--surface', ladder.surface);
  root.style.setProperty('--surface-2', ladder.surface2);
  root.style.setProperty('--surface-3', ladder.surface3);
  root.style.setProperty('--border', ladder.border);
  root.style.setProperty('--canvas', ladder.canvas);
  root.style.setProperty('--track', ladder.track);
}
