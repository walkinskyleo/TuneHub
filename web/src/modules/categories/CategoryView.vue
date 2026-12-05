<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api, type TagClassification, type TagsData } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import AssetLibraryView from '../assets/AssetLibraryView.vue';
import PageHeader from '../../components/layout/PageHeader.vue';
import UiTagMenu from '../../components/ui/UiTagMenu.vue';

const route = useRoute();
const id = computed(() => Number(route.params.id));
const classification = ref<TagClassification | null>(null);
const tagsData = ref<TagsData>({ classifications: [], groups: [], tags: [] });
const containers = ref<{ path: string; name: string; count: number }[]>([]);
const total = ref(0);
const selectedRoot = ref('');
const containerTagIds = ref<string[]>([]);
const reloadKey = ref(0);
const err = ref('');
const meta = useLibraryMetaStore();

async function load() {
  err.value = '';
  if (!Number.isInteger(id.value) || id.value <= 0) {
    err.value = '分类不存在';
    return;
  }
  try {
    const [tags, summary] = await Promise.all([meta.ensureTags(), api.category(id.value)]);
    tagsData.value = tags;
    classification.value = summary.classification;
    containers.value = summary.containers;
    total.value = summary.total;
    if (selectedRoot.value && !containers.value.some((c) => c.path === selectedRoot.value)) {
      selectedRoot.value = '';
    }
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  }
}

async function loadContainerTags() {
  if (!selectedRoot.value) {
    containerTagIds.value = [];
    return;
  }
  try {
    const res = await api.containerTags(selectedRoot.value);
    containerTagIds.value = res.tags.map((t) => String(t.id));
  } catch {
    containerTagIds.value = [];
  }
}

async function saveContainerTags(ids: string[]) {
  if (!selectedRoot.value) return;
  containerTagIds.value = ids;
  try {
    await api.setContainerTags(
      selectedRoot.value,
      ids.map(Number).filter((n) => Number.isInteger(n) && n > 0),
    );
    reloadKey.value++;
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  }
}

onMounted(load);
watch(id, load);
watch(selectedRoot, loadContainerTags);
</script>

<template>
  <section class="page category-page">
    <PageHeader
      :meta="classification ? `${classification.name} · ${containers.length} 个容器 · ${total} 项资产` : '分类'"
    />
    <p v-if="err" class="ui-err">{{ err }}</p>
    <div v-if="containers.length" class="cat-strip" role="tablist" aria-label="容器">
      <button
        type="button"
        class="cat-chip"
        :class="{ active: selectedRoot === '' }"
        @click="selectedRoot = ''"
      >
        全部 <span>{{ total }}</span>
      </button>
      <button
        v-for="c in containers"
        :key="c.path"
        type="button"
        class="cat-chip"
        :class="{ active: selectedRoot === c.path }"
        :title="c.path"
        @click="selectedRoot = c.path"
      >
        {{ c.name }} <span>{{ c.count }}</span>
      </button>
    </div>
    <div v-if="selectedRoot" class="container-tags">
      <span class="container-tags-label">容器标签</span>
      <UiTagMenu
        :model-value="containerTagIds"
        :groups="tagsData.groups"
        :classifications="tagsData.classifications"
        :tags="tagsData.tags"
        label="给容器打标签"
        searchable
        @update:model-value="saveContainerTags"
      />
      <span class="ui-dim">容器标签会被其中所有资产继承</span>
    </div>
    <div class="cat-assets">
      <AssetLibraryView
        :key="reloadKey"
        :classification-id="id"
        :root-path="selectedRoot"
        embedded
      />
    </div>
  </section>
</template>

<style scoped>
.category-page {
  height: 100%;
  min-height: 0;
}
.cat-strip {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 var(--pad-x) 8px;
}
.cat-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border: 1px solid var(--border);
  border-radius: var(--r-full);
  background: var(--surface);
  color: var(--text-2);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.cat-chip:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.cat-chip.active {
  border-color: var(--accent);
  background: var(--accent-weak);
  color: var(--accent);
}
.cat-chip span {
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}
.container-tags {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 var(--pad-x) 8px;
}
.container-tags-label {
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.cat-assets {
  flex: 1;
  min-height: 0;
}
.cat-assets :deep(.page-header) {
  display: none;
}
</style>
