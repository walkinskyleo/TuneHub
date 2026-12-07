import { ref, watch } from 'vue';
import { PREF, readPref, writePref } from '../storage';
import { normalizeHex } from './accent';
import { applyLayout, applyMode, applySkin } from './apply';
import { BACKGROUNDS, DEFAULT_BG_HEX, FOLLOW_SKIN, applyBackground } from './background';
import { normalizeLayoutId, normalizeSkinId, type LayoutId, type SkinId } from './presets';

export type ThemeMode = 'light' | 'dark';
/** 用户在面板里的选择：比实际明暗多一个「跟随系统」 */
export type ThemeModeSetting = ThemeMode | 'system';

const KEY_MODE = PREF.theme;
const KEY_SKIN = PREF.skin;
const KEY_LAYOUT = PREF.layout;
const KEY_BG_ID = PREF.bgId;
const KEY_BG_HEX = PREF.bgHex;

const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

function readMode(): ThemeModeSetting {
  const saved = readPref(KEY_MODE);
  return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
}

function resolveMode(setting: ThemeModeSetting): ThemeMode {
  if (setting !== 'system') return setting;
  return darkQuery?.matches ? 'dark' : 'light';
}

function readSkin(): SkinId {
  return normalizeSkinId(readPref(KEY_SKIN));
}

/** 背景选择：'skin' 跟随皮肤 / 预设 id / 'custom'（需要合法 hex） */
function readBg(): { id: string; hex: string } {
  const id = readPref(KEY_BG_ID) ?? FOLLOW_SKIN;
  const hex = normalizeHex(readPref(KEY_BG_HEX) ?? '');
  if (id === 'custom') {
    return hex ? { id, hex } : { id: FOLLOW_SKIN, hex: DEFAULT_BG_HEX };
  }
  const preset = BACKGROUNDS.find((b) => b.id === id);
  return preset ? { id: preset.id, hex: preset.hex } : { id: FOLLOW_SKIN, hex: DEFAULT_BG_HEX };
}

/** 实际明暗：插件桥、`?theme=`、顶栏图标都读这个，值域只有 light / dark */
export const theme = ref<ThemeMode>(resolveMode(readMode()));
/** 用户选择：light / dark / system */
export const modeSetting = ref<ThemeModeSetting>(readMode());
export const skin = ref<SkinId>(readSkin());
export const layout = ref<LayoutId>(normalizeLayoutId(readPref(KEY_LAYOUT)));
const initialBg = readBg();
/** 背景选择：'skin'（跟随皮肤）/ 预设 id / 'custom' */
export const bgId = ref<string>(initialBg.id);
/** 背景参考色；实际应用值按当前明暗收敛 */
export const bgHex = ref<string>(initialBg.hex);

/** 当前生效的背景色；跟随皮肤时为 null */
function activeBackgroundHex(): string | null {
  return bgId.value === FOLLOW_SKIN ? null : bgHex.value;
}

applyMode(theme.value);
applySkin(skin.value);
applyLayout(layout.value);
applyBackground(activeBackgroundHex(), theme.value);

/* 系统明暗变化只在「跟随系统」时生效；显式选了浅/深色就不动 */
darkQuery?.addEventListener('change', () => {
  if (modeSetting.value === 'system') theme.value = resolveMode('system');
});

watch(modeSetting, (setting) => {
  writePref(KEY_MODE, setting);
  theme.value = resolveMode(setting);
});

/* 明暗变化：除了换 data-theme，背景覆盖要按新的明度带重新派生 */
watch(theme, (mode) => {
  applyMode(mode);
  applyBackground(activeBackgroundHex(), mode);
});

watch(skin, (id) => {
  applySkin(id);
  writePref(KEY_SKIN, id);
});

watch(layout, (id) => {
  applyLayout(id);
  writePref(KEY_LAYOUT, id);
});

export function setMode(setting: ThemeModeSetting): void {
  modeSetting.value = setting;
}

/**
 * 换皮肤 = 回到该皮肤自己的背景。
 * 背景阶梯是叠在「某一套皮肤」的明暗关系上算的，换皮肤不重算会和阴影、文字、提示色打架；
 * 所以这里直接把背景覆盖清掉（点当前皮肤不算切换，不会误清）。
 */
export function setSkin(id: SkinId): void {
  if (id === skin.value) return;
  skin.value = id;
  setBackground(FOLLOW_SKIN);
}

/** 选背景：FOLLOW_SKIN 跟随皮肤，或 BACKGROUNDS 里的预设 id */
export function setBackground(id: string): void {
  if (id === FOLLOW_SKIN) {
    bgId.value = FOLLOW_SKIN;
    writePref(KEY_BG_ID, FOLLOW_SKIN);
    applyBackground(null, theme.value);
    return;
  }
  const preset = BACKGROUNDS.find((b) => b.id === id);
  if (!preset) return;
  bgId.value = preset.id;
  bgHex.value = preset.hex;
  writePref(KEY_BG_ID, preset.id);
  writePref(KEY_BG_HEX, preset.hex);
  applyBackground(preset.hex, theme.value);
}

/** 自定义背景；色值非法返回 false。会按当前明暗收敛后再应用 */
export function setCustomBackground(input: string): boolean {
  const hex = normalizeHex(input);
  if (!hex) return false;
  bgId.value = 'custom';
  bgHex.value = hex;
  writePref(KEY_BG_ID, 'custom');
  writePref(KEY_BG_HEX, hex);
  applyBackground(hex, theme.value);
  return true;
}

/**
 * 只切形态本身（data-layout 属性 + 持久化）。
 * 分区显隐与栏宽由布局 store 的 applyPreset 负责写——那里才拿得到 Pinia 实例，
 * 也避免主题层反向依赖业务 store。
 */
export function setLayout(id: LayoutId): void {
  layout.value = id;
}

/** 顶栏快捷开关：跟随系统时切到当前明暗的反面，之后就是普通明暗切换 */
export function toggleTheme(): void {
  modeSetting.value = theme.value === 'dark' ? 'light' : 'dark';
}
