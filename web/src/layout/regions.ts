import type { LayoutRegion, RegionKey } from '../types/layout';

/**
 * 区域注册表：应用外壳每个分区的唯一事实来源。
 *
 * 这里只放「至少两处会读」的字段——默认显隐、禅模式、命令、菜单、顶栏开关、
 * 尺寸约束都从这里派生；纯视觉细节留在 LayoutMain / hosts.ts，别往这里堆。
 */
export interface RegionSpec {
  key: RegionKey;
  /** 菜单与悬停提示里的名字 */
  label: string;
  /** 宿主形态：bar = 贯穿整宽的一条；pane = Splitter 面板；main = 主内容 */
  kind: 'bar' | 'pane' | 'main';
  /** 内容来源：static 由 hosts.ts 提供组件；view 由 stores/regionViews 提供动态页面 */
  content: 'static' | 'view';
  /** 显隐方式：mount = 直接装卸；collapse = 折叠到 0（保留挂载，承载页面状态）；缺省 = 常驻 */
  toggle?: 'mount' | 'collapse';
  /** 默认显示；只有 toggle 区域才有 */
  defaultOn?: boolean;
  /** 禅模式是否一起收起 */
  zen?: boolean;
  /** 有值时生成 `layout.<key>` 命令（菜单 / 快捷键 / 命令面板共用） */
  command?: { keywords?: string; keybinding?: string };
  /** Splitter 面板的百分比约束 */
  size?: { min: number; max: number };
  /** 动态宿主外壳是否套 ScrollArea */
  scroll?: boolean;
  /** 动态宿主没有内容时的提示 */
  empty?: string;
}

/** 结构顺序：LayoutMain 按 key 摆放，不依赖数组顺序 */
export const REGIONS: RegionSpec[] = [
  { key: 'topbar', label: '顶栏', kind: 'bar', content: 'static' },
  {
    key: 'toolbar',
    label: '工具条',
    kind: 'bar',
    content: 'static',
    toggle: 'mount',
    defaultOn: false,
    zen: true,
    command: { keywords: 'toolbar 工具条 导航条' },
  },
  {
    key: 'nav',
    label: '导航栏',
    kind: 'bar',
    content: 'static',
    toggle: 'mount',
    defaultOn: true,
    zen: true,
    command: { keywords: 'sidebar 侧栏 左栏 导航 主侧边栏', keybinding: 'mod+b' },
  },
  {
    key: 'aside',
    label: '左栏',
    kind: 'pane',
    content: 'view',
    toggle: 'mount',
    defaultOn: false,
    zen: true,
    size: { min: 12, max: 40 },
    scroll: true,
    empty: '这里会显示辅助内容',
  },
  { key: 'main', label: '主内容', kind: 'main', content: 'static' },
  {
    key: 'inspector',
    label: '右侧栏',
    kind: 'pane',
    content: 'view',
    toggle: 'mount',
    defaultOn: false,
    zen: true,
    command: { keywords: 'inspector 详情 右栏 辅助侧边栏' },
    size: { min: 14, max: 44 },
    scroll: true,
    empty: '点击作品或文件，详情会显示在这里',
  },
  {
    key: 'panel',
    label: '底部面板',
    kind: 'pane',
    content: 'view',
    toggle: 'collapse',
    defaultOn: false,
    zen: true,
    command: { keywords: 'panel 面板 底部 工具' },
    size: { min: 12, max: 55 },
    scroll: false,
    empty: '这里会显示工具面板',
  },
  { key: 'player', label: '播放栏', kind: 'bar', content: 'static' },
];

export const REGION_MAP = Object.fromEntries(REGIONS.map((r) => [r.key, r])) as Record<RegionKey, RegionSpec>;

/**
 * 「查看」菜单与顶栏开关的顺序；两者共用，所以单独列一次。
 * 目前只有四个可开关区域会生成命令（播放器由 player.bar 命令单独提供）。
 */
export const COMMAND_ORDER: LayoutRegion[] = ['nav', 'inspector', 'panel', 'toolbar'];

/* 开发期自检：加区域时漏字段、菜单顺序漂移，都会在这里叫出来 */
if (import.meta.env.DEV) {
  const keys = REGIONS.map((r) => r.key);
  if (new Set(keys).size !== keys.length) console.warn('[layout] 区域 key 重复');
  for (const r of REGIONS) {
    if (r.content === 'view' && !r.empty) console.warn(`[layout] 动态区域 ${r.key} 缺少 empty 文案`);
    if (r.kind === 'pane' && !r.size) console.warn(`[layout] 面板区域 ${r.key} 缺少尺寸约束`);
    if (r.command && !r.label) console.warn(`[layout] 命令区域 ${r.key} 缺少 label`);
    if (r.toggle && typeof r.defaultOn !== 'boolean') console.warn(`[layout] 可开关区域 ${r.key} 缺少 defaultOn`);
  }
  const commandKeys = REGIONS.filter((r) => r.command).map((r) => r.key as LayoutRegion);
  const sameOrder =
    COMMAND_ORDER.length === commandKeys.length && COMMAND_ORDER.every((k) => commandKeys.includes(k));
  if (!sameOrder) console.warn('[layout] COMMAND_ORDER 与注册表里的命令区域不一致', COMMAND_ORDER, commandKeys);
}
