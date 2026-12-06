/**
 * 宿主 ↔ 插件 iframe 的消息契约。
 *
 * 设计借鉴 Nova 的 views.ts：统一 `{ type, payload }` 信封、ready 握手、
 * 按 source/origin 校验。这里只放纯数据与校验，不碰 DOM，宿主和插件都能引用。
 */

export const PLUGIN_PROTOCOL_VERSION = 1 as const;

export type ThemeName = 'light' | 'dark';

/**
 * 允许跨 iframe 的设计 token 白名单。
 * 只发插件的界面用得上的语义 token：颜色、字号字重、控件高度、圆角、描边宽度、阴影。
 * 不发 --z-* / --pad-* / --layout-gap / --canvas / --pane-radius 这类宿主内部布局变量——
 * 插件是整页 iframe，有自己的排版，拿了也用不上。
 */
export const THEME_TOKEN_NAMES = [
  'bg',
  'surface',
  'surface-2',
  'surface-3',
  'border',
  'border-w',
  'text',
  'text-2',
  'text-3',
  'accent',
  'accent-weak',
  'accent-strong',
  'track',
  'danger',
  'danger-weak',
  'warn',
  'warn-weak',
  'success',
  'success-weak',
  'info',
  'info-weak',
  'radius',
  'radius-sm',
  'tooltip-bg',
  'tooltip-text',
  'sp-1',
  'sp-2',
  'sp-3',
  'sp-4',
  'sp-5',
  'sp-6',
  'r-sm',
  'r-md',
  'r-lg',
  'r-full',
  'r-control',
  'h-xs',
  'h-sm',
  'h-md',
  'h-lg',
  'fs-xs',
  'fs-sm',
  'fs-md',
  'fs-lg',
  'fs-title',
  'fw-medium',
  'fw-semibold',
  'fw-bold',
  'font-ui',
  'shadow-sm',
  'shadow-md',
  'elev-1',
  'elev-2',
  'elev-3',
  'ring',
  'cb-size',
] as const;

export type ThemeTokenName = (typeof THEME_TOKEN_NAMES)[number];
export type ThemeTokens = Partial<Record<ThemeTokenName, string>>;

export interface PluginIdentity {
  id: string;
  version: string;
}

/** 宿主在 ready 后发给插件的上下文。 */
export interface HostContext {
  theme: ThemeName;
  tokens: ThemeTokens;
  plugin: PluginIdentity;
}

export interface FullscreenPayload {
  /** true 进入全屏，false 退出；不传则由宿主切换。 */
  enter?: boolean;
}

export type PluginMessageType = 'ready' | 'context' | 'theme' | 'fullscreen' | 'request' | 'response';

/** 插件请求宿主执行的、需要特权的操作。目前只有“另存为”。 */
export interface SaveFileRequest {
  requestId: string;
  action: 'save-file';
  name: string;
  mime: string;
  extensions: string[];
  data: ArrayBuffer;
}

export interface HostResponse {
  requestId: string;
  ok: boolean;
  canceled?: boolean;
  path?: string;
  error?: string;
}

export interface Envelope<T = unknown> {
  __tunehub: true;
  v: typeof PLUGIN_PROTOCOL_VERSION;
  type: PluginMessageType;
  payload?: T;
}

const MESSAGE_TYPES: ReadonlySet<string> = new Set<PluginMessageType>([
  'ready',
  'context',
  'theme',
  'fullscreen',
  'request',
  'response',
]);

const MAX_SAVE_BYTES = 200 * 1024 * 1024;

/** 校验“另存为”请求，避免宿主被任意 payload 触发特权操作。 */
export function isSaveFileRequest(value: unknown): value is SaveFileRequest {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<SaveFileRequest>;
  if (data.action !== 'save-file') return false;
  if (typeof data.requestId !== 'string' || !data.requestId) return false;
  if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 160) return false;
  if (typeof data.mime !== 'string' || data.mime.length > 100) return false;
  if (!Array.isArray(data.extensions) || data.extensions.length > 8) return false;
  if (!data.extensions.every((ext) => typeof ext === 'string' && /^\.[a-z0-9]{1,8}$/i.test(ext))) return false;
  if (!(data.data instanceof ArrayBuffer)) return false;
  if (data.data.byteLength === 0 || data.data.byteLength > MAX_SAVE_BYTES) return false;
  return true;
}

export function isHostResponse(value: unknown): value is HostResponse {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<HostResponse>;
  return typeof data.requestId === 'string' && typeof data.ok === 'boolean';
}

const TOKEN_SET: ReadonlySet<string> = new Set(THEME_TOKEN_NAMES);

export function isThemeName(value: unknown): value is ThemeName {
  return value === 'light' || value === 'dark';
}

export function isThemeTokenName(value: string): value is ThemeTokenName {
  return TOKEN_SET.has(value);
}

/** 从任意键值对里挑出合法 token，并丢掉非字符串 / 空值。 */
export function pickTokens(source: Record<string, unknown>): ThemeTokens {
  const tokens: ThemeTokens = {};
  for (const name of THEME_TOKEN_NAMES) {
    const value = source[name];
    if (typeof value === 'string' && value.trim()) tokens[name] = value.trim();
  }
  return tokens;
}

export function isEnvelope(value: unknown): value is Envelope {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<Envelope>;
  return data.__tunehub === true && data.v === PLUGIN_PROTOCOL_VERSION && MESSAGE_TYPES.has(String(data.type));
}

/** 解析并校验入站消息；版本不符、类型未知、字段缺失一律返回 null。 */
export function parseEnvelope(value: unknown): Envelope | null {
  return isEnvelope(value) ? value : null;
}

export function createEnvelope<T = unknown>(type: PluginMessageType, payload?: T): Envelope<T> {
  return { __tunehub: true, v: PLUGIN_PROTOCOL_VERSION, type, payload };
}

export function isHostContext(value: unknown): value is HostContext {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<HostContext>;
  if (!isThemeName(data.theme)) return false;
  if (!data.tokens || typeof data.tokens !== 'object') return false;
  if (!data.plugin || typeof data.plugin !== 'object') return false;
  return typeof data.plugin.id === 'string' && typeof data.plugin.version === 'string';
}
