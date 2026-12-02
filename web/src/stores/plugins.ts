import { ref } from 'vue';
import { defineStore } from 'pinia';
import { api, type PluginInfo } from '../api';
import { appBus } from '../core/events';

/**
 * 已安装插件（Pinia）。
 *
 * 侧栏入口与设置页共用这一份数据：设置页启停后侧栏立即跟着变，
 * 不需要刷新页面；插件本身的路由是懒加载 iframe，也不受 KeepAlive 影响。
 */
export const usePluginsStore = defineStore('plugins', () => {
  const items = ref<PluginInfo[]>([]);
  const loaded = ref(false);
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function load(force = false) {
    if (loading.value) return;
    if (loaded.value && !force) return;
    loading.value = true;
    error.value = null;
    try {
      const res = await api.plugins();
      items.value = res.items;
      loaded.value = true;
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  async function setEnabled(id: string, enabled: boolean) {
    const res = await api.setPluginEnabled(id, enabled);
    const index = items.value.findIndex((item) => item.id === id);
    if (index >= 0) items.value[index] = res.item;
    appBus.emit('plugin:enabled-changed', { id: res.item.id, enabled: res.item.enabled });
    return res.item;
  }

  return { items, loaded, loading, error, load, setEnabled };
});
