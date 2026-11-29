/**
 * 桌面外壳（Electron）注入的窗口能力。浏览器里打开时 window.tunebox 是 undefined，
 * 所有调用点都要先看 isDesktop。
 */
export interface TuneboxDesktop {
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
    tunebox?: TuneboxDesktop;
  }
}

export const desktop: TuneboxDesktop | undefined =
  typeof window === 'undefined' ? undefined : window.tunebox;

export const isDesktop = Boolean(desktop?.isDesktop);
