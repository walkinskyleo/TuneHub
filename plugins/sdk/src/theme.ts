import { connectHostBridge, type PluginBridge } from './bridge';
import {
  THEME_TOKEN_NAMES,
  isThemeName,
  type HostContext,
  type ThemeName,
  type ThemeTokens,
} from './protocol';

/**
 * 宿主 token 缺失或插件独立运行时的兜底值。
 * 只保证“可见、可用”，不追求和宿主每个色值完全一致。
 */
export const FALLBACK_TOKENS: Record<ThemeName, ThemeTokens> = {
  dark: {
    bg: '#17181c',
    surface: '#1f2126',
    'surface-2': '#272a30',
    'surface-3': '#31353c',
    border: '#2e3238',
    text: '#e7e9ee',
    'text-2': '#a3a9b4',
    'text-3': '#717784',
    accent: '#f05a5a',
    'accent-weak': '#3a2325',
    'accent-strong': '#ec4141',
    track: '#3a3f47',
    danger: '#f87171',
    'danger-weak': '#3b2020',
    warn: '#fbbf24',
    'warn-weak': '#3a2c12',
    success: '#34d399',
    'success-weak': '#12302a',
    info: '#60a5fa',
    'info-weak': '#17253a',
    radius: '12px',
    'radius-sm': '8px',
    'border-w': '1px',
    'tooltip-bg': '#e7e9ee',
    'tooltip-text': '#17181c',
    'sp-1': '4px',
    'sp-2': '8px',
    'sp-3': '12px',
    'sp-4': '16px',
    'sp-5': '20px',
    'sp-6': '24px',
    'r-sm': '6px',
    'r-md': '8px',
    'r-lg': '12px',
    'r-full': '999px',
    'r-control': '999px',
    'h-xs': '22px',
    'h-sm': '28px',
    'h-md': '34px',
    'h-lg': '40px',
    'fs-xs': '12px',
    'fs-sm': '13px',
    'fs-md': '14px',
    'fs-lg': '16px',
    'fs-title': '24px',
    'fw-medium': '500',
    'fw-semibold': '600',
    'fw-bold': '700',
    'font-ui': "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    'shadow-sm': '0 1px 2px rgba(0,0,0,.4)',
    'shadow-md': '0 8px 24px rgba(0,0,0,.45)',
    'elev-1': '0 1px 2px rgba(0,0,0,.4)',
    'elev-2': '0 8px 24px rgba(0,0,0,.45)',
    'elev-3': '0 20px 56px rgba(0,0,0,.55)',
    ring: '0 0 0 3px rgba(240,90,90,.24)',
    'cb-size': '18px',
  },
  light: {
    bg: '#f6f7f9',
    surface: '#ffffff',
    'surface-2': '#f2f3f5',
    'surface-3': '#eceef1',
    border: '#e9eaee',
    text: '#1c1f26',
    'text-2': '#6b7280',
    'text-3': '#9ca3af',
    accent: '#ec4141',
    'accent-weak': '#fdecec',
    'accent-strong': '#d63333',
    track: '#e6e7eb',
    danger: '#dc2626',
    'danger-weak': '#fee2e2',
    warn: '#d97706',
    'warn-weak': '#fef3c7',
    success: '#059669',
    'success-weak': '#d1fae5',
    info: '#3b82f6',
    'info-weak': '#dbeafe',
    radius: '12px',
    'radius-sm': '8px',
    'border-w': '1px',
    'tooltip-bg': '#23262c',
    'tooltip-text': '#fff',
    'sp-1': '4px',
    'sp-2': '8px',
    'sp-3': '12px',
    'sp-4': '16px',
    'sp-5': '20px',
    'sp-6': '24px',
    'r-sm': '6px',
    'r-md': '8px',
    'r-lg': '12px',
    'r-full': '999px',
    'r-control': '999px',
    'h-xs': '22px',
    'h-sm': '28px',
    'h-md': '34px',
    'h-lg': '40px',
    'fs-xs': '12px',
    'fs-sm': '13px',
    'fs-md': '14px',
    'fs-lg': '16px',
    'fs-title': '24px',
    'fw-medium': '500',
    'fw-semibold': '600',
    'fw-bold': '700',
    'font-ui': "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    'shadow-sm': '0 1px 2px rgba(17,24,39,.04)',
    'shadow-md': '0 6px 20px rgba(17,24,39,.06)',
    'elev-1': '0 1px 2px rgba(17,24,39,.04)',
    'elev-2': '0 6px 20px rgba(17,24,39,.06)',
    'elev-3': '0 16px 48px rgba(17,24,39,.16)',
    ring: '0 0 0 3px rgba(236,65,65,.24)',
    'cb-size': '18px',
  },
};

export function initialTheme(): ThemeName {
  if (typeof window === 'undefined') return 'dark';
  const fromQuery = new URLSearchParams(window.location.search).get('theme');
  if (isThemeName(fromQuery)) return fromQuery;
  try {
    const stored = window.localStorage.getItem('tunehub:theme');
    if (isThemeName(stored)) return stored;
  } catch {
    /* 隐私模式 */
  }
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** 把 token 写到根节点；传空字符串会移除该变量。 */
export function applyTokens(tokens: ThemeTokens): void {
  const root = document.documentElement;
  for (const name of THEME_TOKEN_NAMES) {
    const value = tokens[name];
    if (value) root.style.setProperty(`--${name}`, value);
    else root.style.removeProperty(`--${name}`);
  }
}

export interface ThemeHandle {
  readonly standalone: boolean;
  readonly theme: ThemeName;
  apply(theme: ThemeName, tokens?: ThemeTokens): void;
  disconnect(): void;
}

export interface ThemeOptions {
  fallback?: ThemeName;
  /** 主题或 token 变化后回调；用于重绘 Canvas / waveforms 等非 CSS 内容。 */
  onChange?: (theme: ThemeName, tokens: ThemeTokens) => void;
}

/**
 * 连接宿主主题；独立运行时用 URL / localStorage / 系统偏好兜底。
 * 插件只需在入口调用一次，并在卸载时 disconnect。
 */
export function connectTheme(options: ThemeOptions = {}): ThemeHandle {
  let current: ThemeName = options.fallback ?? initialTheme();
  let lastTokens: ThemeTokens = {};

  const apply = (theme: ThemeName, tokens?: ThemeTokens): void => {
    current = theme;
    if (tokens) lastTokens = tokens;
    const merged = { ...FALLBACK_TOKENS[theme], ...lastTokens };
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    applyTokens(merged);
    options.onChange?.(theme, merged);
  };

  apply(current);

  const bridge: PluginBridge = connectHostBridge({
    onContext: (context: HostContext) => apply(context.theme, context.tokens),
    onTheme: (context: HostContext) => apply(context.theme, context.tokens),
    onLegacyTheme: (theme) => apply(theme),
  });

  if (bridge.context) apply(bridge.context.theme, bridge.context.tokens);

  return {
    get standalone() {
      return bridge.standalone;
    },
    get theme() {
      return current;
    },
    apply,
    disconnect() {
      bridge.disconnect();
    },
  };
}
