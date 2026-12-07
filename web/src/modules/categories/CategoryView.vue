<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import IconFolder from '~icons/ph/folder';
import IconStack from '~icons/ph/stack';
import { api, type TagCategory, type TagsData } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import CategoryDirectoryOverlay from './CategoryDirectoryOverlay.vue';
import PageHeader from '../../components/layout/PageHeader.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';

/** 伪目录：查看分类下全部资产 */
const ALL = '__all__';

const route = useRoute();
const meta = useLibraryMetaStore();

const id = computed(() => Number(route.params.id));
const category = ref<TagCategory | null>(null);
const tagsData = ref<TagsData>({ categories: [], groups: [], tags: [] });
const directories = ref<{ path: string; name: string; count: number }[]>([]);
const total = ref(0);
const q = ref('');
const loading = ref(true);
const err = ref('');
/** 空串 = 目录网格；ALL = 全部资产；其他值 = 当前目录路径 */
const selectedRoot = ref('');
/** 请求序号：快速切分类时只认最后一次，慢请求不会盖掉新结果 */
let loadSeq = 0;

const isAll = computed(() => selectedRoot.value === ALL);
const currentDirectory = computed(
  () => directories.value.find((c) => c.path === selectedRoot.value) ?? null,
);
const openName = computed(() => (isAll.value ? '全部资产' : currentDirectory.value?.name ?? ''));
const openCount = computed(() => (isAll.value ? total.value : currentDirectory.value?.count ?? 0));

const headerMeta = computed(() =>
  category.value
    ? `${category.value.name} · ${directories.value.length} 个目录 · ${total.value} 项资产`
    : '分类',
);
const filteredDirectories = computed(() => {
  const key = q.value.trim().toLowerCase();
  if (!key) return directories.value;
  return directories.value.filter(
    (c) => c.name.toLowerCase().includes(key) || c.path.toLowerCase().includes(key),
  );
});

async function load() {
  const my = ++loadSeq;
  err.value = '';
  loading.value = true;
  if (!Number.isInteger(id.value) || id.value <= 0) {
    err.value = '分类不存在';
    loading.value = false;
    return;
  }
  try {
    const [tags, summary] = await Promise.all([meta.ensureTags(), api.category(id.value)]);
    if (my !== loadSeq) return;
    tagsData.value = tags;
    category.value = summary.category;
    directories.value = summary.directories;
    total.value = summary.total;
    // 目录被删除或改名后，正在看的详情已经没有意义
    if (selectedRoot.value && !isAll.value && !currentDirectory.value) selectedRoot.value = '';
  } catch (e) {
    if (my === loadSeq) err.value = e instanceof Error ? e.message : String(e);
  } finally {
    if (my === loadSeq) loading.value = false;
  }
}

function openAll() {
  selectedRoot.value = ALL;
}

onMounted(load);
watch(id, () => {
  q.value = '';
  selectedRoot.value = '';
  void load();
});
</script>

<template>
  <section class="page category-page">
    <PageHeader :meta="headerMeta">
      <template #actions>
        <UiButton
          v-if="directories.length"
          class="cat-all"
          size="sm"
          :disabled="!total"
          title="查看分类内全部资产"
          @click="openAll"
        >
          <IconStack />
          全部资产
        </UiButton>
      </template>
    </PageHeader>

    <p v-if="err" class="ui-err cat-err" role="alert">{{ err }}</p>

    <div class="cat-main">
      <div v-if="directories.length" class="page-toolbar">
        <UiSearchInput v-model="q" class="cat-search" size="sm" placeholder="搜索目录名或路径…" />
        <span v-if="q.trim()" class="cat-count">
          显示 {{ filteredDirectories.length }} / {{ directories.length }} 个目录
        </span>
      </div>

      <p v-if="loading" class="cat-hint">正在读取分类…</p>
      <UiEmpty v-else-if="!directories.length && !err">
        <template #icon><IconFolder class="ui-empty-ico" /></template>
        <p class="empty-t">这个分类还没有目录</p>
        <p class="empty-d">
          去
          <RouterLink to="/folders" class="link">「文件夹」</RouterLink>
          把目录标成「{{ category?.name || '分类' }}」，资产会出现在这里。
        </p>
      </UiEmpty>
      <UiEmpty v-else-if="directories.length && !filteredDirectories.length">
        <template #icon><IconFolder class="ui-empty-ico" /></template>
        <p class="empty-t">没有匹配的目录</p>
        <UiButton size="sm" variant="ghost" @click="q = ''">清空搜索</UiButton>
      </UiEmpty>
      <ScrollArea v-else-if="!err" class="cat-sa page-body">
        <div class="cat-grid">
          <button
            v-for="c in filteredDirectories"
            :key="c.path"
            type="button"
            class="card dcard"
            :title="c.path"
            @click="selectedRoot = c.path"
          >
            <div class="cover">
              <IconFolder />
            </div>
            <div class="meta">
              <div class="title">{{ c.name }}</div>
              <div class="sub">{{ c.count }} 项资产</div>
            </div>
          </button>
        </div>
      </ScrollArea>
    </div>

    <!-- 目录详情：盖在网格上的内容区层，关闭后网格和滚动位置还在 -->
    <CategoryDirectoryOverlay
      v-if="selectedRoot"
      :category-id="id"
      :name="openName"
      :path="isAll ? '' : selectedRoot"
      :count="openCount"
      :all="isAll"
      :tags-data="tagsData"
      @close="selectedRoot = ''"
    />
  </section>
</template>

<style scoped>
.category-page {
  position: relative;
  height: 100%;
  min-height: 0;
}
.cat-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.cat-search {
  flex: 0 0 var(--page-search-w);
  width: var(--page-search-w);
  min-width: 0;
  max-width: none;
}
.cat-count {
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cat-hint {
  margin: 0;
  padding: 24px var(--pad-x);
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.cat-sa {
  flex: 1 1 0;
  min-height: 0;
}
.cat-sa :deep(.sarea-view) {
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
.cat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 16px 14px;
}
.dcard {
  width: 100%;
  padding: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dcard .cover {
  aspect-ratio: 1;
  max-height: none;
  color: var(--text-2);
  font-size: 38px;
}
.dcard .meta {
  gap: 2px;
}
.dcard .title,
.dcard .sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dcard .sub {
  font-variant-numeric: tabular-nums;
}
.cat-all svg {
  font-size: 15px;
}
.cat-err {
  margin: 0;
  padding: 0 var(--pad-x) 8px;
}
.empty-t {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
}
.empty-d {
  margin: 0;
  max-width: 460px;
  font-size: var(--fs-sm);
  line-height: 1.7;
}
</style>
