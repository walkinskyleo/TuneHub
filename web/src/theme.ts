import { ref, watch } from 'vue';
import { PREF, readPref, writePref } from './storage';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = PREF.theme;

function preferred(): ThemeMode {
  const saved = readPref(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const theme = ref<ThemeMode>(preferred());

function apply(t: ThemeMode) {
  document.documentElement.dataset.theme = t;
}

apply(theme.value);

watch(theme, (t) => {
  apply(t);
  writePref(STORAGE_KEY, t);
});

export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
}
