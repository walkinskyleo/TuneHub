import {
  createEnvelope,
  isHostContext,
  isHostResponse,
  isThemeName,
  parseEnvelope,
  type HostContext,
  type HostResponse,
  type PluginMessageType,
  type SaveFileRequest,
} from './protocol';

export interface PluginBridgeOptions {
  /** 收到首份宿主上下文（ready 之后）。 */
  onContext?: (context: HostContext) => void;
  /** 宿主主题切换。 */
  onTheme?: (context: HostContext) => void;
  /** 兼容尚未迁移的插件宿主消息。 */
  onLegacyTheme?: (theme: 'light' | 'dark') => void;
  /** 父窗口，默认 window.parent；传 null 表示独立运行。 */
  parent?: Window | null;
}

export type SaveFileInput = Omit<SaveFileRequest, 'requestId' | 'action'>;

export interface PluginBridge {
  readonly standalone: boolean;
  readonly context: HostContext | null;
  /** 向宿主发消息；独立运行时静默丢弃。 */
  send(type: PluginMessageType, payload?: unknown): void;
  requestFullscreen(enter?: boolean): void;
  /** 请求宿主弹出“另存为”并写文件；宿主不支持时返回 ok=false。 */
  requestSaveFile(file: SaveFileInput): Promise<HostResponse>;
  disconnect(): void;
}

/** 宿主侧工具：向某个 iframe 窗口发一条信封消息。 */
export function postEnvelope(target: Window, type: PluginMessageType, payload?: unknown): void {
  try {
    target.postMessage(createEnvelope(type, payload), window.location.origin);
  } catch {
    /* iframe 已卸载 */
  }
}

/**
 * 在插件 iframe 内连接宿主。
 *
 * - 只接受来自 parent、且 origin 与当前页一致的消息；
 * - 注册监听后主动发 ready，宿主收到后再发 context；
 * - 兼容旧的 `{ type: 'tunehub:theme', theme }` 消息。
 */
export function connectHostBridge(options: PluginBridgeOptions = {}): PluginBridge {
  const parent =
    options.parent !== undefined
      ? options.parent
      : typeof window !== 'undefined' && window.parent !== window
        ? window.parent
        : null;
  const targetOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  let context: HostContext | null = null;
  let connected = parent !== null;
  const pending = new Map<string, (response: HostResponse) => void>();

  function newRequestId(): string {
    try {
      return crypto.randomUUID();
    } catch {
      return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }

  function send(type: PluginMessageType, payload?: unknown): void {
    if (!parent) return;
    try {
      parent.postMessage(createEnvelope(type, payload), targetOrigin);
    } catch {
      /* 父窗口已卸载 */
    }
  }

  function onMessage(event: MessageEvent): void {
    if (!parent || event.source !== parent) return;
    if (event.origin !== targetOrigin) return;

    // 旧协议：宿主在迁移期仍会发 tunehub:theme。
    const legacy = event.data as { type?: string; theme?: unknown } | null;
    if (legacy?.type === 'tunehub:theme' && isThemeName(legacy.theme)) {
      options.onLegacyTheme?.(legacy.theme);
      return;
    }

    const envelope = parseEnvelope(event.data);
    if (!envelope) return;

    if (envelope.type === 'response' && isHostResponse(envelope.payload)) {
      const resolve = pending.get(envelope.payload.requestId);
      if (resolve) {
        pending.delete(envelope.payload.requestId);
        resolve(envelope.payload);
      }
      return;
    }
    if (envelope.type === 'context' && isHostContext(envelope.payload)) {
      context = envelope.payload;
      options.onContext?.(envelope.payload);
      return;
    }
    if (envelope.type === 'theme' && isHostContext(envelope.payload)) {
      context = envelope.payload;
      options.onTheme?.(envelope.payload);
    }
  }

  if (parent) {
    window.addEventListener('message', onMessage);
    // 让插件脚本先把监听器挂完，再告诉宿主“可以发上下文了”。
    queueMicrotask(() => send('ready'));
  }

  return {
    standalone: parent === null,
    get context() {
      return context;
    },
    send,
    requestFullscreen(enter?: boolean) {
      send('fullscreen', enter === undefined ? {} : { enter });
    },
    requestSaveFile(file: SaveFileInput): Promise<HostResponse> {
      if (!parent) {
        return Promise.resolve({ requestId: '', ok: false, error: '当前不在宿主中' });
      }
      const requestId = newRequestId();
      return new Promise<HostResponse>((resolve) => {
        const timer = window.setTimeout(() => {
          pending.delete(requestId);
          resolve({ requestId, ok: false, error: '宿主没有响应' });
        }, 120_000);
        pending.set(requestId, (response) => {
          window.clearTimeout(timer);
          resolve(response);
        });
        send('request', { requestId, action: 'save-file', ...file } satisfies SaveFileRequest);
      });
    },
    disconnect() {
      if (!connected) return;
      connected = false;
      if (parent) window.removeEventListener('message', onMessage);
      for (const [requestId, resolve] of pending) {
        resolve({ requestId, ok: false, error: '插件已卸载' });
      }
      pending.clear();
    },
  };
}
