/**
 * 桌面外壳（Electron）注入的窗口能力。浏览器里打开时 window.tunehub 是 undefined，
 * 所有调用点都要先看 isDesktop。
 */
export interface TuneHubDesktop {
  isDesktop: true;
  platform: NodeJS.Platform | string;
  minimize(): void;
  close(): void;
  toggleMaximize(): Promise<boolean>;
  isMaximized(): Promise<boolean>;
  onMaximizedChange(cb: (maximized: boolean) => void): () => void;
  /** 弹系统保存对话框并写入文件；供插件 iframe 的“另存为”使用。 */
  saveFile?(options: {
    name: string;
    mime: string;
    data: ArrayBuffer;
  }): Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
}

declare global {
  interface Window {
    tunehub?: TuneHubDesktop;
  }
}

export const desktop: TuneHubDesktop | undefined =
  typeof window === 'undefined' ? undefined : window.tunehub;

export const isDesktop = Boolean(desktop?.isDesktop);
