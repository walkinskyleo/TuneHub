<template>
  <section class="page">
    <div class="page-head">
      <h2 class="page-title">设置</h2>
      <p class="page-sub">资料库、分类规则、文件类型、界面外观与关于</p>
    </div>

    <TabsRoot v-model="tab">
      <UiTabsList aria-label="设置分区">
        <UiTabsTrigger value="general">常规</UiTabsTrigger>
        <UiTabsTrigger value="filetypes">文件类型</UiTabsTrigger>
        <UiTabsTrigger value="appearance">外观</UiTabsTrigger>
        <UiTabsTrigger value="about">关于</UiTabsTrigger>
      </UiTabsList>

      <TabsContent value="general">
        <div class="asset-group">
          <h3>资料库 <span class="count">你添进来的文件夹，每行一个绝对路径，可多个</span></h3>
          <div class="field">
            <UiTextarea v-model="rootsText" :rows="4" placeholder="D:\抖音创作\1.音乐" />
          </div>
        </div>

        <div class="asset-group">
          <h3>分类规则 <span class="count">供不同目录结构的用户自定义，改完点「保存」后重新扫描生效</span></h3>

          <div class="field">
            <label class="dim">艺术家映射（每行「目录前缀=艺术家名」，数字前缀会自动剥除）</label>
            <UiTextarea v-model="artistsText" :rows="5" />
          </div>

          <div class="field">
            <label class="dim">平台目录名（每行一个）</label>
            <UiTextarea v-model="platformsText" :rows="5" />
          </div>

          <div class="field">
            <label class="dim">状态关键词（每行「状态=关键词1,关键词2」）</label>
            <UiTextarea v-model="statusText" :rows="5" />
          </div>
        </div>

        <div class="actions">
          <UiButton variant="primary" @click="save">保存</UiButton>
          <UiButton :disabled="scanning" @click="scan">{{ scanning ? '扫描中…' : '重新扫描' }}</UiButton>
        </div>

        <div v-if="stats.lastScan" class="dim">上次扫描：{{ new Date(stats.lastScan).toLocaleString() }}</div>
      </TabsContent>

      <TabsContent value="filetypes">
        <FileTypesPanel />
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
import { onMounted, ref } from 'vue';
import { TabsContent, TabsRoot } from 'reka-ui';
import { api, type ClassificationConfig, type ScanResult, type Stats } from '../../api';
import ScanToast from '../../components/ScanToast.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiTabsList from '../../components/ui/UiTabsList.vue';
import UiTabsTrigger from '../../components/ui/UiTabsTrigger.vue';
import UiTextarea from '../../components/ui/UiTextarea.vue';
import AppearancePanel from './AppearancePanel.vue';
import AboutPanel from './AboutPanel.vue';
import FileTypesPanel from './FileTypesPanel.vue';

const tab = ref<'general' | 'filetypes' | 'appearance' | 'about'>('general');
const rootsText = ref('');
const artistsText = ref('');
const platformsText = ref('');
const statusText = ref('');
const scanning = ref(false);
const scanResult = ref<ScanResult | null>(null);
const stats = ref<Stats>({ works: 0, assets: 0, artists: 0, textAssets: 0, lastScan: null });

onMounted(async () => {
  const c = await api.config();
  rootsText.value = c.roots.join('\n');
  artistsText.value = c.classification.artists.map((a) => `${a.prefix}=${a.name}`).join('\n');
  platformsText.value = c.classification.platforms.join('\n');
  statusText.value = Object.entries(c.classification.statusKeywords)
    .map(([k, v]) => `${k}=${v.join(',')}`)
    .join('\n');
  stats.value = await api.stats();
});

function parseClassification(): ClassificationConfig {
  const artists = artistsText.value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf('=');
      if (i < 0) return { prefix: line, name: line };
      return { prefix: line.slice(0, i).trim(), name: line.slice(i + 1).trim() };
    });
  const platforms = platformsText.value.split('\n').map((s) => s.trim()).filter(Boolean);
  const statusKeywords: Record<string, string[]> = {};
  for (const line of statusText.value.split('\n').map((s) => s.trim()).filter(Boolean)) {
    const i = line.indexOf('=');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    if (k && v.length) statusKeywords[k] = v;
  }
  return { artists, platforms, statusKeywords, structuralDirs: [] };
}

async function save() {
  const roots = rootsText.value.split('\n').map((s) => s.trim()).filter(Boolean);
  await api.saveConfig({ roots, classification: parseClassification() });
  window.alert('已保存');
}

async function scan() {
  scanning.value = true;
  try {
    scanResult.value = await api.scan();
    stats.value = await api.stats();
  } catch (e) {
    window.alert('扫描失败：' + (e as Error).message);
  } finally {
    scanning.value = false;
  }
}
</script>
