<template>
  <section class="page">
    <TabsRoot v-model="tab">
      <div class="tabs-bar">
        <UiTabsList aria-label="设置分区">
          <UiTabsTrigger value="general">常规</UiTabsTrigger>
          <UiTabsTrigger value="filetypes">文件类型</UiTabsTrigger>
          <UiTabsTrigger value="tags">标签</UiTabsTrigger>
          <UiTabsTrigger value="appearance">外观</UiTabsTrigger>
          <UiTabsTrigger value="about">关于</UiTabsTrigger>
        </UiTabsList>
      </div>

      <TabsContent value="general">
        <div class="asset-group">
          <h3>资料库 <span class="count">只读信息；添加或移出请到「文件夹 → 本地」</span></h3>
          <ul v-if="roots.length" class="roots">
            <li v-for="r in roots" :key="r" class="mono">{{ r }}</li>
          </ul>
          <p v-else class="dim">还没有资料库目录。去<RouterLink class="link" to="/folders">文件夹 → 本地</RouterLink>添加一个。</p>
        </div>

        <div class="asset-group">
          <h3>端口 <span class="count">改端口需改 config.json / vite.config.ts 并重启</span></h3>
          <dl class="kv">
            <dt>服务端端口</dt>
            <dd class="mono">{{ config?.port ?? '—' }} <span class="dim">API 与数据接口</span></dd>
            <dt>前端端口</dt>
            <dd class="mono">
              {{ frontPort }}
              <span class="dim">{{ isDev ? 'Vite 开发服务器（改 vite.config.ts）' : '由服务端托管，与服务端同端口' }}</span>
            </dd>
            <dt>访问地址</dt>
            <dd class="mono">{{ pageOrigin }}</dd>
            <dt>数据库</dt>
            <dd class="mono">{{ config?.dbPath ?? '—' }}</dd>
          </dl>
        </div>

        <div class="actions">
          <UiButton variant="primary" :disabled="scanning" @click="scan">{{ scanning ? '扫描中…' : '重新扫描' }}</UiButton>
          <span v-if="stats.lastScan" class="dim">上次扫描：{{ new Date(stats.lastScan).toLocaleString() }}</span>
        </div>
      </TabsContent>

      <TabsContent value="filetypes">
        <FileTypesPanel />
      </TabsContent>

      <TabsContent value="tags">
        <TagsPanel />
      </TabsContent>

      <TabsContent value="appearance">
        <AppearancePanel />
      </TabsContent>

      <TabsContent value="about">
        <AboutPanel />
      </TabsContent>
    </TabsRoot>

    <ScanToast :result="scanResult" @close="scanResult = null">
      扫描完成：{{ scanResult?.files }} 文件 / {{ scanResult?.works }} 作品 /
      {{ scanResult?.textIndexed }} 文本索引 / 耗时 {{ scanResult?.durationMs }}ms / 错误
      {{ scanResult?.errors }}
    </ScanToast>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { TabsContent, TabsRoot } from 'reka-ui';
import { api, type AppConfig, type ScanResult, type Stats } from '../../api';
import ScanToast from '../../components/ScanToast.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiTabsList from '../../components/ui/UiTabsList.vue';
import UiTabsTrigger from '../../components/ui/UiTabsTrigger.vue';
import AppearancePanel from './AppearancePanel.vue';
import AboutPanel from './AboutPanel.vue';
import FileTypesPanel from './FileTypesPanel.vue';
import TagsPanel from './TagsPanel.vue';
import { useBlockingStore } from '../../stores/blocking';
import { trackScanProgress } from '../../composables/scanProgress';

const blocking = useBlockingStore();

const tab = ref<'general' | 'filetypes' | 'tags' | 'appearance' | 'about'>('general');
const config = ref<AppConfig | null>(null);
const roots = ref<string[]>([]);
const scanning = ref(false);
const scanResult = ref<ScanResult | null>(null);
const stats = ref<Stats>({ works: 0, assets: 0, artists: 0, textAssets: 0, lastScan: null });

// 端口展示：开发时前端由 Vite 服务器提供（页面自身所在端口），生产时由 Fastify 静态托管。
const isDev = import.meta.env.DEV;
const pageOrigin = window.location.origin;
const frontPort = computed(() => (isDev ? window.location.port || '80' : String(config.value?.port ?? window.location.port)));

onMounted(async () => {
  config.value = await api.config();
  const h = await api.hierarchy();
  roots.value = h.roots.map((r) => r.path);
  stats.value = await api.stats();
});

async function scan() {
  scanning.value = true;
  const stop = trackScanProgress();
  try {
    // 增量扫描：变的作品才读文件；没变的直接复用，几百毫秒内会结束
    await blocking.run(
      { label: '正在扫描资料库…', detail: '只重读发生变动的作品，完成后刷新统计' },
      async () => {
        scanResult.value = await api.scan();
        stats.value = await api.stats();
      }
    );
  } catch (e) {
    window.alert('扫描失败：' + (e as Error).message);
  } finally {
    stop();
    scanning.value = false;
  }
}
</script>

<style scoped>
/* 标题行已去掉，顶部留白改由 tab 栏自己给 */
.page {
  padding-top: 0;
}
/* Tab 栏钉在滚动容器顶部：左右负 margin 撑满整宽，底色挡住下面滚过的内容 */
.tabs-bar {
  position: sticky;
  top: 0;
  z-index: var(--z-raised);
  margin: 0 calc(-1 * var(--pad-x)) 16px;
  padding: 18px var(--pad-x) 12px;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}
.roots {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.roots li {
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface);
  color: var(--text-2);
  font-size: var(--fs-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kv {
  display: grid;
  grid-template-columns: 88px 1fr;
  gap: 6px 12px;
  margin: 0;
  font-size: var(--fs-sm);
}
.kv dt {
  color: var(--text-3);
}
.kv dd {
  margin: 0;
  color: var(--text-2);
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.94em;
}
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.link {
  color: var(--accent);
  text-decoration: none;
}
.link:hover {
  text-decoration: underline;
}
</style>
