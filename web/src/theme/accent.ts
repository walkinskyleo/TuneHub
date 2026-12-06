import { ref } from 'vue';
import { PREF, readPref, writePref } from '../storage';

export interface AccentPreset {
  id: string;
  name: string;
  accent: string;
}

/** 预设色板：只存主色，深/浅两档由主色实时混出来 */
export const ACCENTS: AccentPreset[] = [
  { id: 'red', name: '朱红', accent: '#ec4141' },
  { id: 'blue', name: '海蓝', accent: '#3b82f6' },
  { id: 'green', name: '松绿', accent: '#10b981' },
  { id: 'purple', name: '薰紫', accent: '#8b5cf6' },
  { id: 'amber', name: '琥珀', accent: '#f59e0b' },
];

const KEY_ID = PREF.accentId;
const KEY_HEX = PREF.accentHex;

const DEFAULT_HEX = ACCENTS[0]?.accent ?? '#ec4141';

/** 当前选中的预设 id（自定义时为 'custom'） */
export const accentId = ref<string>(readPref(KEY_ID) ?? 'red');
/** 当前实际使用的主色 */
export const accentHex = ref<string>(readPref(KEY_HEX) ?? DEFAULT_HEX);

/** 把 #abc / #aabbcc / aabbcc 统一成 #aabbcc，非法返回 null */
export function normalizeHex(input: string): string | null {
  const s = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return '#' + s.split('').map((c) => c + c).join('').toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(s)) return '#' + s.toLowerCase();
  return null;
}

/**
 * 主色是最外一层覆盖：写内联变量到 <html>，优先级高于任何皮肤。
 * 因此皮肤不能也不该去改 --accent 系，否则会和自选色打架。
 */
function applyHex(hex: string) {
  const root = document.documentElement;
  root.style.setProperty('--accent', hex);
  root.style.setProperty('--accent-strong', `color-mix(in srgb, ${hex} 82%, #000)`);
  root.style.setProperty('--accent-weak', `color-mix(in srgb, ${hex} 12%, transparent)`);
}

function persist(id: string, hex: string) {
  writePref(KEY_ID, id);
  writePref(KEY_HEX, hex);
}

/** 选一个预设色 */
export function setAccent(id: string) {
  const p = ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
  if (!p) return;
  accentId.value = p.id;
  accentHex.value = p.accent;
  applyHex(p.accent);
  persist(p.id, p.accent);
}

/** 自定义任意色；色值非法返回 false，不做改动 */
export function setCustomAccent(input: string): boolean {
  const hex = normalizeHex(input);
  if (!hex) return false;
  accentId.value = 'custom';
  accentHex.value = hex;
  applyHex(hex);
  persist('custom', hex);
  return true;
}

applyHex(accentHex.value);
