<template>
  <section ref="wrap" class="plugin-page">
    <header class="plugin-bar">
      <div class="plugin-title">
        <span class="plugin-dot" :class="{ off: !plugin?.enabled }" aria-hidden="true"></span>
        <strong>{{ plugin?.name || id }}</strong>
        <span v-if="plugin" class="plugin-version">v{{ plugin.version }}</span>
        <span v-if="plugin?.description" class="plugin-desc">{{ plugin.description }}</span>
      </div>
      <div class="plugin-actions">
        <UiButton size="sm" variant="ghost" :disabled="!iframeSrc" @click="openWindow">新窗口打开</UiButton>
        <UiButton size="sm" variant="ghost" @click="toggleFullscreen">全屏</UiButton>
        <RouterLink class="plugin-manage" to="/settings/plugins">管理插件</RouterLink>
      </div>
    </header>

    <div v-if="!plugin" class="plugin-state">
      <div class="state-card">
        <h2>{{ store.loading ? '正在加载插件…' : '插件不存在' }}</h2>
        <p>{{ store.error || `没有找到 id 为 ${id} 的插件。` }}</p>
      </div>
    </div>
    <div v-else-if="!plugin.enabled" class="plugin-state">
      <div class="state-card">
        <h2>插件已停用</h2>
        <p>到「设置 → 插件」里重新启用后再打开。</p>
        <UiButton variant="primary" @click="router.push('/settings/plugins')">去设置</UiButton>
      </div>
    </div>
    <div v-else-if="!plugin.uiUrl" class="plugin-state">
      <div class="state-card">
        <h2>插件加载失败</h2>
        <p>{{ plugin.error || '这个插件没有可用的 UI 目录。' }}</p>
      </div>
    </div>
    <template v-else>
      <div v-if="plugin.error" class="plugin-warn">服务端没有完全加载：{{ plugin.error }}</div>
      <iframe
        ref="frame"
        class="plugin-frame"
        :src="iframeSrc"
        :title="plugin.name"
        allow="microphone; fullscreen; clipboard-write"
        @load="onFrameLoad"
      ></iframe>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  createEnvelope,
  isSaveFileRequest,
  parseEnvelope,
  THEME_TOKEN_NAMES,
  type HostContext,
  type HostResponse,
  type SaveFileRequest,
  type ThemeTokens,
} from '@tunehub/plugin-sdk/protocol';
import { usePluginsStore } from '../stores/plugins';
import { theme } from '../theme';
import UiButton from '../components/ui/UiButton.vue';

const route = useRoute();
const router = useRouter();
const store = usePluginsStore();
const wrap = ref<HTMLElement | null>(null);
const frame = ref<HTMLIFrameElement | null>(null);

const id = computed(() => String(route.params.id ?? ''));
const plugin = computed(() => store.items.find((item) => item.id === id.value) ?? null);
// 只在首次挂载时把主题写进 URL：之后主题变化走 postMessage，避免改 src 触发 iframe 重载（会打断播放/录音）。
const initialTheme = theme.value;
const iframeSrc = computed(() => (plugin.value?.uiUrl ? `${plugin.value.uiUrl}?theme=${initialTheme}` : ''));

onMounted(() => {
  void store.load();
  window.addEventListener('message', onMessage);
});

onBeforeUnmount(() => {
  window.removeEventListener('message', onMessage);
});

watch(theme, () => {
  void nextTick(sendTheme);
});

function onFrameLoad() {
  sendContext();
  sendLegacyTheme();
}

function collectTokens(): ThemeTokens {
  const style = getComputedStyle(document.documentElement);
  const tokens: ThemeTokens = {};
  for (const name of THEME_TOKEN_NAMES) {
    const value = style.getPropertyValue(`--${name}`).trim();
    if (value) tokens[name] = value;
  }
  return tokens;
}

function hostContext(): HostContext | null {
  const current = plugin.value;
  if (!current) return null;
  return {
    theme: theme.value,
    tokens: collectTokens(),
    plugin: { id: current.id, version: current.version },
  };
}

function post(type: 'context' | 'theme' | 'fullscreen' | 'response', payload?: unknown) {
  frame.value?.contentWindow?.postMessage(createEnvelope(type, payload), window.location.origin);
}

function sendContext() {
  const context = hostContext();
  if (context) post('context', context);
}

function sendTheme() {
  const context = hostContext();
  if (context) post('theme', context);
  sendLegacyTheme();
}

function sendLegacyTheme() {
  frame.value?.contentWindow?.postMessage({ type: 'tunehub:theme', theme: theme.value }, window.location.origin);
}

function onMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin) return;
  const source = frame.value?.contentWindow;
  if (!source || event.source !== source) return;

  const envelope = parseEnvelope(event.data);
  if (envelope?.type === 'ready') {
    sendContext();
    return;
  }
  if (envelope?.type === 'fullscreen') {
    const enter = (envelope.payload as { enter?: unknown } | undefined)?.enter;
    void toggleFullscreen(typeof enter === 'boolean' ? enter : undefined);
    return;
  }
  if (envelope?.type === 'request' && isSaveFileRequest(envelope.payload)) {
    void handleSaveRequest(envelope.payload, source);
    return;
  }

  // 旧插件协议保持兼容。
  if ((event.data as { type?: string } | null)?.type === 'tunehub:fullscreen') {
    void toggleFullscreen();
  }
}

function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function handleSaveRequest(request: SaveFileRequest, source: Window) {
  const reply = (response: HostResponse) => {
    source.postMessage(createEnvelope('response', response), window.location.origin);
  };
  const base: HostResponse = { requestId: request.requestId, ok: false };
  try {
    const save = window.tunehub?.saveFile;
    if (save) {
      const result = await save({ name: request.name, mime: request.mime, data: request.data });
      reply({ ...base, ...result });
      return;
    }
    downloadFile(new Blob([request.data], { type: request.mime }), request.name);
    reply({ ...base, ok: true });
  } catch (error) {
    reply({ ...base, error: error instanceof Error ? error.message : '保存失败' });
  }
}

async function toggleFullscreen(enter?: boolean) {
  if (!wrap.value) return;
  const shouldEnter = enter ?? !document.fullscreenElement;
  if (shouldEnter && !document.fullscreenElement) {
    await wrap.value.requestFullscreen();
  } else if (!shouldEnter && document.fullscreenElement) {
    await document.exitFullscreen();
  }
}

function openWindow() {
  if (!iframeSrc.value) return;
  window.open(iframeSrc.value, '_blank', 'noopener');
}
</script>

<style scoped>
.plugin-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--surface-page);
}

.plugin-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  height: 42px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}

.plugin-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.plugin-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  flex: none;
}

.plugin-dot.off {
  background: var(--text-3);
}

.plugin-version {
  color: var(--text-3);
  font-size: var(--fs-xs);
}

.plugin-desc {
  color: var(--text-3);
  font-size: var(--fs-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.plugin-manage {
  margin-left: 4px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  text-decoration: none;
}

.plugin-manage:hover {
  color: var(--accent);
}

.plugin-frame {
  flex: 1;
  width: 100%;
  min-height: 0;
  border: 0;
  background: var(--bg);
}

.plugin-state {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px;
}

.state-card {
  max-width: 520px;
  text-align: center;
}

.state-card h2 {
  margin: 0 0 8px;
  font-size: 16px;
}

.state-card p {
  margin: 0 0 16px;
  color: var(--text-2);
  font-size: var(--fs-sm);
  line-height: 1.7;
}

.plugin-warn {
  flex: none;
  padding: 6px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--danger);
  font-size: var(--fs-xs);
}

.plugin-page:fullscreen {
  height: 100vh;
}

.plugin-page:fullscreen .plugin-bar {
  display: none;
}
</style>
