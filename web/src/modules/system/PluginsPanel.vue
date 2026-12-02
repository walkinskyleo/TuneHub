<template>
  <div class="plugins-panel">
    <div class="asset-group">
      <h3>
        已安装插件 <span class="count">{{ store.items.length }} 个 · 代码与数据都在 plugins/ 与数据目录，不写进核心</span>
      </h3>

      <p v-if="store.error" class="plugin-error">读取插件列表失败：{{ store.error }}</p>

      <div v-if="!store.loading && store.items.length === 0" class="plugin-empty">
        <p>还没有插件。</p>
        <p class="dim">
          把插件目录放到仓库的 <code>plugins/&lt;id&gt;/</code>，带上 <code>plugin.json</code> 与构建好的 <code>ui/</code>，再点刷新。
        </p>
      </div>

      <ul v-else class="plugin-list">
        <li v-for="item in store.items" :key="item.id" class="plugin-item" :class="{ 'is-off': !item.enabled }">
          <div class="plugin-main">
            <div class="plugin-head">
              <span class="plugin-name">{{ item.name }}</span>
              <span class="plugin-version">v{{ item.version }}</span>
              <span class="plugin-id">{{ item.id }}</span>
              <span v-if="item.error" class="plugin-error-chip">加载失败</span>
            </div>
            <p v-if="item.description" class="plugin-desc">{{ item.description }}</p>
            <p v-if="item.error" class="plugin-error">{{ item.error }}</p>
            <p class="plugin-data mono" :title="item.dataDir">数据：{{ item.dataDir }}</p>
          </div>
          <div class="plugin-side">
            <UiSwitch
              :model-value="item.enabled"
              :aria-label="`${item.enabled ? '停用' : '启用'} ${item.name}`"
              :disabled="busyId === item.id"
              @update:model-value="(value: boolean) => toggle(item, value)"
            />
            <UiButton
              size="sm"
              variant="ghost"
              :disabled="!item.enabled || !item.uiUrl || !!item.error || busyId === item.id"
              @click="router.push(`/plugin/${item.id}`)"
            >
              打开
            </UiButton>
          </div>
        </li>
      </ul>

      <div class="plugin-actions">
        <UiButton size="sm" :disabled="store.loading" @click="refresh">刷新列表</UiButton>
        <span class="dim">停用/启用立即生效；插件 UI 在独立 iframe 中运行，切走页面即停止。</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { PluginInfo } from '../../api';
import UiButton from '../../components/ui/UiButton.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import { usePluginsStore } from '../../stores/plugins';
import { pushToast } from '../../stores/toast';

const store = usePluginsStore();
const router = useRouter();
const busyId = ref<string | null>(null);

onMounted(() => {
  void store.load(true);
});

async function refresh() {
  await store.load(true);
}

async function toggle(item: PluginInfo, enabled: boolean) {
  busyId.value = item.id;
  try {
    await store.setEnabled(item.id, enabled);
    pushToast(`${item.name} 已${enabled ? '启用' : '停用'}`, 'success');
  } catch (e) {
    pushToast(`操作失败：${(e as Error).message}`, 'error');
  } finally {
    busyId.value = null;
  }
}
</script>

<style scoped>
.plugins-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-width: 980px;
}

.plugin-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.plugin-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface);
}

.plugin-item.is-off {
  opacity: 0.68;
}

.plugin-main {
  flex: 1;
  min-width: 0;
}

.plugin-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}

.plugin-name {
  font-weight: 600;
}

.plugin-version,
.plugin-id {
  color: var(--text-3);
  font-size: var(--fs-xs);
}

.plugin-id::before {
  content: '·';
  margin-right: 6px;
}

.plugin-desc {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.plugin-error,
.plugin-error-chip {
  color: var(--danger);
  font-size: var(--fs-xs);
}

.plugin-error {
  margin: 4px 0 0;
}

.plugin-error-chip {
  padding: 1px 6px;
  border-radius: var(--r-full);
  background: var(--danger-weak, var(--surface-2));
}

.plugin-data {
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-side {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.plugin-empty {
  padding: 22px 16px;
  border: 1px dashed var(--border);
  border-radius: var(--r-md);
  color: var(--text-2);
}

.plugin-empty p {
  margin: 0 0 6px;
}

.plugin-empty code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--surface-2);
  font-size: 0.92em;
}

.plugin-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 2px;
}
</style>
