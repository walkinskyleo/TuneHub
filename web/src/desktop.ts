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
}

declare global {
  interface Window {
    tunehub?: TuneHubDesktop;
  }
}

export const desktop: TuneHubDesktop | undefined =
  typeof window === 'undefined' ? undefined : window.tunehub;

export const isDesktop = Boolean(desktop?.isDesktop);
