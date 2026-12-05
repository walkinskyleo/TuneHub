import { fetch, j } from './client';
import type { PluginInfo } from './types';

/** 插件：已安装插件清单与启用状态。 */
export const pluginsApi = {
  /** 已安装插件列表（含启用状态、UI 地址与加载错误）。 */
  plugins() {
    return fetch('/api/plugins').then((r) => j<{ items: PluginInfo[] }>(r));
  },
  setPluginEnabled(id: string, enabled: boolean) {
    return fetch(`/api/plugins/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    }).then((r) => j<{ item: PluginInfo }>(r));
  },
};
