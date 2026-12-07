<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import { useEventListener, useVirtualList } from '@vueuse/core';
import IconFile from '~icons/ph/file';
import IconFileText from '~icons/ph/file-text';
import IconFolderOpen from '~icons/ph/folder-open';
import IconImage from '~icons/ph/image';
import IconMusicNotes from '~icons/ph/music-notes';
import IconPause from '~icons/ph/pause';
import IconPencilSimple from '~icons/ph/pencil-simple';
import IconCheck from '~icons/ph/check';
import IconPlay from '~icons/ph/play';
import IconStack from '~icons/ph/stack';
import IconVideo from '~icons/ph/video';
import { api, type AssetListItem, type TagsData } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import AssetTagEditor from '../../components/asset/AssetTagEditor.vue';
import SavedViews from '../../components/SavedViews.vue';
import BatchTagDialog from '../library/BatchTagDialog.vue';
import PageHeader from '../../components/layout/PageHeader.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiTagMenu from '../../components/ui/UiTagMenu.vue';
import { pushToast } from '../../stores/toast';
import { isPlaying, openTextLibrary, playAsset, reveal as revealTarget, toggleAsset } from '../../control';
import { fmtDuration, fmtSize, roleLabel } from '../../utils';

const props = defineProps<{
  /** 只显示某个分类的目录资产 */
  categoryId?: number;
  /** 由父页面指定的分类目录 */
  rootPath?: string;
  /** 嵌入父页面时隐藏自己的 PageHeader */
  embedded?: boolean;
}>();

const PAGE_SIZE = 100;
const ASSET_ROW_H = 80;

const q = ref('');
const role = ref('all');
const source = ref('all');
const root = ref(props.rootPath ?? '');
const filterTags = ref<string[]>([]);
const tagData = ref<TagsData>({ categories: [], groups: [], tags: [] });
const meta = useLibraryMetaStore();
const items = ref<AssetListItem[]>([]);
const total = ref(0);
const editing = ref(false);
const selected = ref<Set<string>>(new Set());
const batchOpen = ref(false);
const selectedAssets = computed(() => items.value.filter((a) => selected.value.has(a.path)));
const allSelected = computed(
  () => items.value.length > 0 && items.value.every((a) => selected.value.has(a.path)),
);
const headerMeta = computed(() => `${total.value} 项`);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref('');
const sa = ref<InstanceType<typeof ScrollArea> | null>(null);
const offset = ref(0);
let seq = 0;

const { list: virtualRows, wrapperProps, containerProps, scrollTo } = useVirtualList(items, {
  itemHeight: ASSET_ROW_H,
  overscan: 6,
});
const visibleItems = computed(() => virtualRows.value.map((r) => r.data));

/**
 * ScrollArea 的滚动发生在内部 .sarea-view 上；把它的 view 交给
 * useVirtualList，再补一个 scroll 监听（和 TextWorkspace 同一套接法）。
 */
watchEffect(() => {
  const el = sa.value?.view;
  if (el && containerProps.ref.value !== el) containerProps.ref.value = el;
});
useEventListener(
  () => sa.value?.view ?? null,
  'scroll',
  () => {
    containerProps.onScroll();
    const el = sa.value?.view;
    if (!el || loading.value || loadingMore.value || items.value.length >= total.value) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) void load({ append: true });
  },
  { passive: true },
);

const roleOptions = [
  { value: 'all', label: '全部类型' },
  { value: 'audio', label: '音频' },
  { value: 'lyric', label: '歌词' },
  { value: 'note', label: '笔记' },
  { value: 'cover', label: '封面' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
  { value: 'project', label: '工程' },
  { value: 'document', label: '文档' },
  { value: 'archive', label: '压缩包' },
  { value: 'other', label: '其他' },
];
const sourceOptions = computed(() => {
  const categories = tagData.value.categories
    .filter((c) => c.kind === 'category')
    .map((c) => ({ value: `category:${c.id}`, label: c.name }));
  return [
    { value: 'all', label: '全部分类' },
    { value: 'work', label: '作品' },
    ...categories,
    { value: 'loose', label: '零散资产' },
  ];
});

/** 下拉框的 `category:<id>` 映射到后端的 `source=category` + `categoryId` */
const categoryFilterId = computed(() => {
  const m = /^category:(\d+)$/.exec(source.value);
  return m ? Number(m[1]) : undefined;
});

function shortPath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.slice(-2).join('/') || path;
}

function titleOf(a: AssetListItem): string {
  return a.base_title?.trim() || a.rel_path?.split('/').pop() || shortPath(a.path);
}

/** 扩展名展示：.wav → WAV */
function extOf(a: AssetListItem): string {
  return (a.ext ?? '').replace(/^\./, '').toUpperCase();
}

function contextOf(a: AssetListItem): string {
  if (a.work_title) return a.work_title;
  if (a.asset_root) return shortPath(a.asset_root);
  return '未归属';
}

function assetIcon(a: AssetListItem) {
  if (a.role === 'audio') return IconMusicNotes;
  if (a.role === 'lyric' || a.role === 'note' || a.role === 'document') return IconFileText;
  if (a.role === 'cover' || a.role === 'image' || a.role === 'auth') return IconImage;
  if (a.role === 'video') return IconVideo;
  return IconFile;
}

function isTextAsset(a: AssetListItem): boolean {
  return a.role === 'lyric' || a.role === 'note' || a.role === 'document';
}

async function load(opts: { append?: boolean } = {}) {
  const my = ++seq;
  if (opts.append) loadingMore.value = true;
  else {
    loading.value = true;
    loadingMore.value = false;
    offset.value = 0;
  }
  error.value = '';
  try {
    const res = await api.assets({
      q: q.value.trim(),
      role: role.value === 'all' ? '' : role.value,
      source: source.value.startsWith('category:') ? 'category' : source.value === 'all' ? '' : source.value,
      root: root.value,
      categoryId: props.categoryId ?? categoryFilterId.value,
      tag: filterTags.value.join(','),
      limit: PAGE_SIZE,
      offset: opts.append ? offset.value : 0,
    });
    if (my !== seq) return;
    if (opts.append) items.value = [...items.value, ...res.items];
    else {
      items.value = res.items;
      const paths = new Set(items.value.map((a) => a.path));
      selected.value = new Set([...selected.value].filter((p) => paths.has(p)));
      scrollTo(0);
    }
    offset.value = (opts.append ? offset.value : 0) + res.items.length;
    total.value = res.total;
  } catch (e) {
    if (my === seq) error.value = e instanceof Error ? e.message : String(e);
  } finally {
    if (my === seq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

function play(a: AssetListItem) {
  playAsset(a);
}

function isCurrentPlaying(a: AssetListItem): boolean {
  return isPlaying(a.id);
}

function togglePlay(a: AssetListItem) {
  toggleAsset(a);
}

async function reveal(a: AssetListItem) {
  await revealTarget({ path: a.path, assetId: a.id });
}

async function loadTags() {
  try {
    tagData.value = await meta.ensureTags();
  } catch {
    /* 标签加载失败不影响资产列表 */
  }
}

function updateAssetTags(a: AssetListItem, tags: AssetListItem['tags']) {
  a.tags = tags;
  void loadTags();
}

function toggleEdit() {
  editing.value = !editing.value;
  if (!editing.value) selected.value = new Set();
}

function toggleSel(path: string) {
  const next = new Set(selected.value);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  selected.value = next;
}

/** 批量模式下整行可点选；点在按钮 / 输入 / 菜单触发器上时不抢事件 */
function onRowClick(e: MouseEvent, a: AssetListItem) {
  if (!editing.value) return;
  const el = e.target instanceof Element ? e.target : null;
  if (el?.closest('button, a, input, select, textarea, [role="button"], [role="menuitem"], [role="checkbox"]')) {
    return;
  }
  toggleSel(a.path);
}

function toggleAll() {
  selected.value = allSelected.value ? new Set() : new Set(items.value.map((a) => a.path));
}

function onBatchSaved(res: { updated: number; added: number; removed: number }) {
  batchOpen.value = false;
  selected.value = new Set();
  pushToast(`已更新 ${res.updated} 个资产：+${res.added} / -${res.removed}`, 'success');
  void load();
  void loadTags();
}

const viewConfig = computed<Record<string, unknown>>(() => ({
  q: q.value,
  role: role.value,
  source: source.value,
  tag: [...filterTags.value],
}));

function applyView(config: Record<string, unknown>) {
  if (typeof config.q === 'string') q.value = config.q;
  role.value = typeof config.role === 'string' ? config.role : 'all';
  source.value =
    typeof config.source === 'string' &&
    (['all', 'work', 'loose'].includes(config.source) || /^category:\d+$/.test(config.source))
      ? config.source
      : 'all';
  filterTags.value = Array.isArray(config.tag) ? config.tag.map(String) : [];
}

watch([q, role, source, filterTags], () => void load());
watch(
  () => props.rootPath,
  (v) => {
    root.value = v ?? '';
    void load();
  },
);
watch(() => props.categoryId, () => void load());
onMounted(() => {
  void Promise.all([load(), loadTags()]);
});
</script>

<template>
  <section class="page asset-page" :class="{ 'asset-page--embedded': embedded }">
    <PageHeader v-if="!embedded" :meta="headerMeta" />

    <div class="page-toolbar asset-toolbar">
      <UiSearchInput v-model="q" class="asset-search" placeholder="搜索文件、作品或资产库…" />
      <UiSelect v-model="role" :options="roleOptions" class="asset-filter" aria-label="按类型筛选" />
      <UiSelect
        v-if="!categoryId"
        v-model="source"
        :options="sourceOptions"
        class="asset-filter"
        aria-label="按所属分类筛选"
      />
      <UiTagMenu
        v-model="filterTags"
        :groups="tagData.groups"
        :categories="tagData.categories"
        :tags="tagData.tags"
        label="全部标签"
        aria-label="按资产标签筛选"
        class="asset-tag-filter"
        searchable
      />
      <SavedViews
        v-if="!embedded && !categoryId"
        scope="assets"
        :config="viewConfig"
        @apply="applyView"
      />
      <UiButton
        class="asset-edit"
        size="sm"
        :variant="editing ? 'primary' : 'default'"
        :disabled="!items.length && !editing"
        :aria-pressed="editing"
        @click="toggleEdit"
      >
        <IconCheck v-if="editing" />
        <IconPencilSimple v-else />
        {{ editing ? '完成' : '批量' }}
      </UiButton>
    </div>

    <p v-if="error" class="asset-error" role="alert">{{ error }}</p>

    <div v-if="editing" class="asset-batch-bar" role="toolbar" aria-label="批量编辑资产">
      <UiCheckbox
        size="sm"
        :model-value="allSelected ? true : selected.size ? 'indeterminate' : false"
        :aria-label="allSelected ? '取消全选已加载资产' : '全选已加载资产'"
        @update:model-value="toggleAll"
      />
      <span class="asset-batch-count">已选 <b>{{ selected.size }}</b> / {{ items.length }}</span>
      <UiButton size="sm" variant="primary" :disabled="!selected.size" @click="batchOpen = true">
        批量打标
      </UiButton>
      <UiButton size="sm" variant="ghost" :disabled="!selected.size" @click="selected = new Set()">
        清空
      </UiButton>
    </div>

    <ScrollArea ref="sa" class="asset-scroll page-body">
      <div v-if="items.length" v-bind="wrapperProps" class="asset-list">
        <div
          v-for="a in visibleItems"
          :key="a.id"
          class="asset-row"
          :class="{ 'is-editing': editing, 'is-selected': editing && selected.has(a.path) }"
          @click="onRowClick($event, a)"
        >
          <UiCheckbox
            v-if="editing"
            class="asset-check"
            size="sm"
            :model-value="selected.has(a.path)"
            :aria-label="`选择 ${titleOf(a)}`"
            @click.stop
            @update:model-value="toggleSel(a.path)"
          />
          <span class="asset-ico"><component :is="assetIcon(a)" /></span>
          <div class="asset-main">
            <div class="asset-name" :title="a.path">{{ titleOf(a) }}</div>
            <div class="asset-sub">
              <span>{{ contextOf(a) }}</span>
              <span class="asset-dot">·</span>
              <span>{{ roleLabel(a.role || '') }}</span>
              <span v-if="extOf(a)" class="asset-ext">{{ extOf(a) }}</span>
              <span v-if="a.stem" class="asset-badge">分轨</span>
              <span v-else-if="a.master" class="asset-badge">成品</span>
              <span v-if="a.version_tag" class="asset-badge">{{ a.version_tag }}</span>
            </div>
            <AssetTagEditor
              :path="a.path"
              :tags="a.tags"
              :inherited="a.inheritedTags"
              :groups="tagData.groups"
              :categories="tagData.categories"
              :options="tagData.tags"
              :max="2"
              @updated="(tags) => updateAssetTags(a, tags)"
            />
          </div>
          <span class="asset-size">{{ fmtSize(a.size || 0) }}</span>
          <span class="asset-dur">{{ fmtDuration(a.duration) }}</span>
          <span class="asset-actions">
            <UiIconButton
              v-if="a.role === 'audio'"
              :label="isCurrentPlaying(a) ? '暂停' : '播放'"
              size="sm"
              ghost
              @click="togglePlay(a)"
            >
              <IconPause v-if="isCurrentPlaying(a)" />
              <IconPlay v-else />
            </UiIconButton>
            <UiIconButton v-if="isTextAsset(a)" label="在文本库打开" size="sm" ghost @click="openTextLibrary({ id: a.id })">
              <IconFileText />
            </UiIconButton>
            <UiIconButton label="在资源管理器中定位" size="sm" ghost @click="reveal(a)">
              <IconFolderOpen />
            </UiIconButton>
          </span>
        </div>
      </div>

      <UiEmpty v-else-if="!loading">
        <template #icon><IconStack class="asset-empty-ico" /></template>
        <b>{{ q || role !== 'all' || source !== 'all' ? '没有匹配的资产' : '还没有资产' }}</b>
        <span>把目录标为「分类」并扫描后，资产会出现在这里；零散文件也可以在上方按「所属分类」筛选。</span>
      </UiEmpty>

      <div v-if="loading" class="asset-loading">正在加载资产…</div>
    </ScrollArea>

    <BatchTagDialog
      :open="batchOpen"
      :assets="selectedAssets"
      @update:open="(v) => (batchOpen = v)"
      @saved="onBatchSaved"
    />
  </section>
</template>

<style scoped>
.asset-page {
  height: 100%;
}
.asset-page--embedded {
  min-height: 0;
  height: 100%;
}
.asset-search {
  flex: 0 0 var(--page-search-w);
  width: var(--page-search-w);
  min-width: 0;
}
.asset-filter {
  width: 132px;
  flex: none;
}
.asset-edit {
  flex: none;
}
.asset-batch-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 var(--pad-x) 8px;
}
.asset-batch-count {
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.asset-check {
  flex: none;
}
.asset-tag-filter {
  flex: none;
}
.asset-main :deep(.asset-tag-editor) {
  margin-top: 3px;
}
.asset-error {
  margin: 0;
  padding: 8px var(--pad-x);
  color: var(--danger);
  font-size: var(--fs-xs);
}
.asset-scroll {
  flex: 1 1 0;
  min-height: 0;
  border: 0;
  background: transparent;
  overflow: hidden;
}
.asset-scroll :deep(.sarea-view) {
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
.asset-list {
  min-width: 0;
}
.asset-row {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 76px 64px auto;
  align-items: center;
  gap: 10px;
  height: 80px;
  box-sizing: border-box;
  padding: 8px 12px;
  border-radius: var(--r-sm);
  overflow: hidden;
}
/* 批量模式多一列勾选框：单独声明模板，别让列数对不上把行挤乱 */
.asset-row.is-editing {
  grid-template-columns: 24px 30px minmax(0, 1fr) 76px 64px auto;
  cursor: pointer;
}
.asset-row.is-selected {
  background: var(--accent-weak);
}
.asset-row:hover {
  background: var(--surface-2);
}
.asset-row.is-selected:hover {
  background: var(--accent-weak);
}
.asset-ico {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 14px;
}
.asset-main {
  min-width: 0;
}
.asset-name {
  overflow: hidden;
  color: var(--text);
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-sub {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  margin-top: 2px;
  overflow: hidden;
  color: var(--text-3);
  font-size: var(--fs-xs);
  white-space: nowrap;
}
.asset-sub > span:not(.asset-badge) {
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-dot {
  flex: none;
}
.asset-badge {
  flex: none;
  padding: 0 5px;
  border-radius: var(--r-xs);
  background: var(--accent-weak);
  color: var(--accent-strong);
  font-size: 10px;
  line-height: 16px;
}
/* 扩展名：中性小标签，和「分轨 / 成品」这类状态徽标区分开 */
.asset-ext {
  flex: none;
  padding: 0 4px;
  border: 1px solid var(--border);
  border-radius: var(--r-xs);
  color: var(--text-3);
  font-size: 10px;
  line-height: 14px;
  letter-spacing: 0.02em;
}
.asset-size,
.asset-dur {
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}
.asset-actions {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
}
.asset-empty-ico {
  font-size: 34px;
  color: var(--text-3);
}
.asset-loading {
  padding: 28px 0;
  color: var(--text-3);
  font-size: var(--fs-sm);
  text-align: center;
}
@media (max-width: 760px) {
  .asset-row {
    grid-template-columns: 30px minmax(0, 1fr) auto;
  }
  .asset-row.is-editing {
    grid-template-columns: 24px 30px minmax(0, 1fr) auto;
  }
  .asset-size,
  .asset-dur {
    display: none;
  }
}
</style>
