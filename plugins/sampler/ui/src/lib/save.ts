import type { PluginBridge } from '@tunehub/plugin-sdk/bridge';

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{ description?: string; accept: Record<string, string[]> }>;
}

interface SaveWritable {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface SaveHandle {
  readonly name: string;
  createWritable(): Promise<SaveWritable>;
}

declare global {
  interface Window {
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<SaveHandle>;
  }
}

export interface SaveOutcome {
  saved: boolean;
  canceled?: boolean;
  /** 保存位置；浏览器下载时为 null。 */
  path: string | null;
  /** 保存方式，用于提示文案。 */
  method: 'picker' | 'host' | 'download';
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 选择导出位置：
 * 1. 浏览器支持 File System Access API 时，直接弹“另存为”；
 * 2. 否则交给宿主（桌面端会弹系统保存对话框）；
 * 3. 最后退回浏览器下载。
 */
export async function saveBlob(blob: Blob, name: string, bridge: PluginBridge): Promise<SaveOutcome> {
  const picker = window.showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker({
        suggestedName: name,
        types: [{ description: 'MP3 音频', accept: { 'audio/mpeg': ['.mp3'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { saved: true, path: handle.name, method: 'picker' };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return { saved: false, canceled: true, path: null, method: 'picker' };
      }
      // 权限/环境不支持时继续走宿主。
    }
  }

  if (!bridge.standalone) {
    const response = await bridge.requestSaveFile({
      name,
      mime: blob.type || 'audio/mpeg',
      extensions: ['.mp3'],
      data: await blob.arrayBuffer(),
    });
    if (response.ok) {
      return { saved: true, path: response.path ?? null, method: 'host' };
    }
    if (response.canceled) {
      return { saved: false, canceled: true, path: null, method: 'host' };
    }
  }

  download(blob, name);
  return { saved: true, path: null, method: 'download' };
}
