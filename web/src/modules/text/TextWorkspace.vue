<template>
  <section class="page text-page">
    <div class="text-list">
      <div class="toolbar">
        <UiSearchInput v-model="q" placeholder="搜索歌词 / 笔记 / 提示词…" />
      </div>
      <div class="toolbar">
        <UiButton size="sm" :disabled="selected.size < 2" @click="doCompare">
          <IconColumns /><span>并排对比 ({{ selected.size }})</span>
        </UiButton>
        <UiButton size="sm" :disabled="!selected.size" @click="clearSel">
          <IconXCircle /><span>清空</span>
        </UiButton>
      </div>
      <ScrollArea class="items-sa" view-class="items">
        <div v-for="t in list" :key="t.id" class="text-item" :class="{ on: current?.id === t.id }" @click="open(t.id)">
          <UiCheckbox
            size="sm"
            :model-value="selected.has(t.id)"
            @click.stop
            @update:model-value="toggleSel(t.id)"
          />
          <div class="tmeta">
            <div class="tname">{{ t.base_title || fileName(t) }}</div>
            <div class="tsub">{{ t.work_title || '未关联作品' }} · {{ roleLabel(t.role) }} · {{ fmtSize(t.size) }}</div>
          </div>
        </div>
        <div class="empty" v-if="!list.length">没有文本资产，先扫描一次。</div>
      </ScrollArea>
    </div>

    <ScrollArea class="panes-sa" axis="x" view-class="text-panes">
      <template v-if="compareItems.length > 1">
        <div v-for="t in compareItems" :key="t.id" class="pane">
          <div class="pane-head">{{ t.base_title || fileName(t) }}</div>
          <ScrollArea class="pane-scroll"><pre class="pane-body">{{ t.text_content }}</pre></ScrollArea>
        </div>
      </template>
      <div v-else-if="current" class="single">
        <div class="pane-head">{{ current.base_title || fileName(current) }} <span class="dim">· {{ current.work_title }}</span></div>
        <ScrollArea class="pane-scroll"><pre class="pane-body">{{ current.text_content }}</pre></ScrollArea>
      </div>
      <div v-else class="empty">在左侧勾选 ≥2 个文本可并排对比；点击单个可查看。</div>
    </ScrollArea>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import IconColumns from '~icons/ph/columns';
import IconXCircle from '~icons/ph/x-circle';
import { api, type TextAsset } from '../../api';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import { fileName, fmtSize, roleLabel } from '../../utils';

const route = useRoute();
const q = ref('');
const list = ref<TextAsset[]>([]);
const selected = ref<Set<number>>(new Set());
const current = ref<TextAsset | null>(null);
const compareItems = ref<TextAsset[]>([]);

async function load() {
  list.value = await api.textList(q.value || undefined);
}

watch(q, load);

function toggleSel(id: number) {
  const next = new Set(selected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected.value = next;
}

function clearSel() {
  selected.value = new Set();
  compareItems.value = [];
}

async function doCompare() {
  compareItems.value = await api.compare([...selected.value]);
  current.value = null;
}

async function open(id: number) {
  current.value = await api.text(id);
  compareItems.value = [];
}

onMounted(async () => {
  await load();
  const openId = Number(route.query.open);
  if (openId) {
    try {
      await open(openId);
    } catch {
      /* ignore */
    }
  }
});
</script>
