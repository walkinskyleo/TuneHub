/**
 * 皮肤与布局的元数据（面板、命令层共用这一份，不各自硬编码）。
 *
 * 新增一个皮肤只要两步，不用动任何组件：
 *   1. 在 `styles/theme/skins/` 加一个 CSS，按 `[data-skin='新id']` 写变量；
 *   2. 在下面 SKINS 里登记一条，并在 `index.css` 里 @import 它。
 * id 必须与 CSS 里的属性选择器一致。
 */
import type { LayoutSizes, LayoutVisible } from '../types/layout';

export type SkinId = 'standard' | 'console' | 'soft' | 'island' | 'line';
export interface SkinPreset {
  id: SkinId;
  name: string;
  /** 面板里的一句话说明 */
  desc: string;
}

export const SKINS: SkinPreset[] = [
  { id: 'standard', name: '标准', desc: '系统原本的样子：胶囊控件、轻阴影、网易云式配色' },
  { id: 'console', name: '紧凑控制台', desc: '冷灰底色、方角控件、密度更高' },
  { id: 'soft', name: '柔白卡片', desc: '暖白 canvas + 大圆角卡片，阴影更柔' },
  { id: 'island', name: '浮岛', desc: '无描边、大圆角、重阴影，面板像浮在画布上' },
  { id: 'line', name: '白描', desc: '冷白画布 + 1px 细描边，几乎不用阴影；大圆角、绿色状态色' },
];

export const DEFAULT_SKIN: SkinId = 'standard';

const LEGACY_SKIN_IDS: Record<string, SkinId> = {
  /* 早期内部 id，等同现在的标准皮肤 */
  default: 'standard',
};

export function isSkinId(value: unknown): value is SkinId {
  return SKINS.some((s) => s.id === value);
}

/** 读盘值 → 合法 id；旧 id 顺手迁移，未知值回落到标准皮肤 */
export function normalizeSkinId(value: string | null): SkinId {
  if (!value) return DEFAULT_SKIN;
  if (isSkinId(value)) return value;
  return LEGACY_SKIN_IDS[value] ?? DEFAULT_SKIN;
}

export function skinName(id: SkinId): string {
  return SKINS.find((s) => s.id === id)?.name ?? id;
}

/* ==========================================================================
   布局预设：形态维度的清单
   与皮肤同理，新增布局只要在这里登记 + 在 layouts.css 里按 [data-layout='id'] 覆盖变量；
   需要结构性差异（例如图标栏）时，在全局样式里加覆盖块，不复制组件。
   ========================================================================== */
export type LayoutId = 'classic' | 'rail' | 'focus';

export interface LayoutPreset {
  id: LayoutId;
  name: string;
  desc: string;
  /** 切换到这个布局时写入的分区显隐（只在主动切换时写一次，之后用户自己调） */
  regions: LayoutVisible;
  /** 各栏默认比例（百分比，中栏不设；导航栏宽度走 --nav-w） */
  sizes: LayoutSizes;
}

export const LAYOUTS: LayoutPreset[] = [
  {
    id: 'classic',
    name: '三栏卡片',
    desc: '导航栏 + 中栏主卡，右栏与面板按需展开',
    regions: { nav: true, aside: false, inspector: false, panel: false, toolbar: false },
    sizes: { aside: 14, inspector: 20, panel: 30 },
  },
  {
    id: 'rail',
    name: '图标工具台',
    desc: '导航栏收成图标栏，工具条常显，把宽度让给内容',
    regions: { nav: true, aside: false, inspector: false, panel: false, toolbar: true },
    sizes: { aside: 14, inspector: 20, panel: 30 },
  },
  {
    id: 'focus',
    name: '专注单栏',
    desc: '收起导航栏与所有侧栏，页边距收窄，只留主内容',
    regions: { nav: false, aside: false, inspector: false, panel: false, toolbar: false },
    sizes: { aside: 14, inspector: 20, panel: 30 },
  },
];

export const DEFAULT_LAYOUT: LayoutId = 'classic';

export function isLayoutId(value: unknown): value is LayoutId {
  return LAYOUTS.some((l) => l.id === value);
}

export function normalizeLayoutId(value: string | null): LayoutId {
  return isLayoutId(value) ? value : DEFAULT_LAYOUT;
}
