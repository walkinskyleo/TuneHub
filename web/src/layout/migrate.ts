import { REGIONS } from './regions';
import type { LayoutRegion, LayoutSizes, LayoutVisible } from '../types/layout';

/** 各栏默认比例：导航栏是固定宽度（--nav-w），不在这里 */
export const DEFAULT_SIZES: LayoutSizes = { aside: 14, inspector: 20, panel: 30 };

/** 旧分区名 → 新分区名；值只在内存里迁一次，下次写入自然落新键 */
const LEGACY_KEYS: Record<string, string> = { left: 'aside', right: 'inspector' };

function validSize(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** 注册表里的默认显隐（只有带 toggle 的区域） */
export function defaultVisible(): LayoutVisible {
  const out: LayoutVisible = {};
  for (const r of REGIONS) {
    if (r.toggle) out[r.key as LayoutRegion] = r.defaultOn ?? false;
  }
  return out;
}

/**
 * localStorage 不可信：只认识注册表里的键，旧键按 LEGACY_KEYS 改名。
 * 旧版 top/bottom 直接丢掉——顶栏与播放栏已经常驻。
 */
export function migrateVisible(raw: unknown): LayoutVisible {
  const out = defaultVisible();
  if (!raw || typeof raw !== 'object') return out;
  for (const [oldKey, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'boolean') continue;
    const key = (LEGACY_KEYS[oldKey] ?? oldKey) as LayoutRegion;
    if (key in out) out[key] = value;
  }
  return out;
}

/** 同上：尺寸也只认新键，旧 left/right 的宽度留给 aside/inspector */
export function migrateSizes(raw: unknown): LayoutSizes {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    aside: validSize(src.aside ?? src.left, DEFAULT_SIZES.aside),
    inspector: validSize(src.inspector ?? src.right, DEFAULT_SIZES.inspector),
    panel: validSize(src.panel, DEFAULT_SIZES.panel),
  };
}

/* 开发期自检：迁移规则有样例兜着，改错会立刻在控制台报出来 */
if (import.meta.env.DEV) {
  const visible = migrateVisible({ left: false, right: true, panel: true, toolbar: true });
  if (visible.aside !== false || visible.inspector !== true || visible.panel !== true || visible.toolbar !== true) {
    console.warn('[layout] migrateVisible 样例不通过', visible);
  }
  const sizes = migrateSizes({ left: 18, right: 26, panel: 40 });
  if (sizes.aside !== 18 || sizes.inspector !== 26 || sizes.panel !== 40) {
    console.warn('[layout] migrateSizes 样例不通过', sizes);
  }
}
