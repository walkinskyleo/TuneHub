<template>
  <section ref="pageEl" class="page" :style="layout">
    <PageHeader :meta="headerMeta">
      <template #actions>
        <ToggleGroupRoot type="single" :model-value="view" class="view-switch" aria-label="显示方式" @update:model-value="setView">
          <ToggleGroupItem value="grid" class="vs-item" aria-label="网格视图" title="网格视图">
            <IconGrid />
          </ToggleGroupItem>
          <ToggleGroupItem value="list" class="vs-item" aria-label="列表视图" title="列表视图">
            <IconList />
          </ToggleGroupItem>
        </ToggleGroupRoot>
        <UiButton
          class="lib-edit"
          size="sm"
          :variant="editing ? 'primary' : 'default'"
          :disabled="!works.length && !editing"
          :aria-pressed="editing"
          @click="toggleEdit"
        >
          <IconCheck v-if="editing" />
          <IconPencilSimple v-else />
          {{ editing ? '完成' : '编辑' }}
        </UiButton>
      </template>
    </PageHeader>

    <div class="page-toolbar">
      <UiSearchInput v-model="q" size="sm" placeholder="搜索作品名 / 艺人…" @update:model-value="onSearchInput" />
      <UiSelect v-model="artist" :options="artistOptions" aria-label="艺人" title="按作品筛选" @update:model-value="onFilterChange" />
      <UiTagMenu
        v-model="tag"
        :groups="tagGroups"
        :classifications="tagClassifications"
        :tags="tags"
        @update:model-value="onFilterChange"
      />
      <UiSelect v-model="sort" :options="sortOptions" aria-label="排序" @select="onSortSelect">
        <template #default="{ option }">{{ option?.label }} {{ sortDir === 'asc' ? '↑' : '↓' }}</template>
      </UiSelect>
      <SavedViews scope="works" :config="viewConfig" @apply="applyView" />
    </div>

    <UiEmpty v-if="!loading && !works.length">
      <template #icon><IconMusic class="ui-empty-ico" /></template>
      <p class="empty-t">还没有作品</p>
      <p class="empty-d">
        去
        <router-link to="/folders" class="link">「文件夹」</router-link>
        把歌所在的目录标成「<b>作品</b>」，然后点「重新扫描」。
      </p>
    </UiEmpty>

    <!-- 宿主就是滚动区域本身：宽高都由布局给（flex: 1 + min-height: 0），不写死像素 -->
    <ScrollArea v-else ref="sa" class="lib-sa page-body" :class="{ 'is-editing': editing }">
      <div v-if="view === 'grid'" v-bind="gridWrapper" class="vgrid">
        <div v-for="row in gridList" :key="row.data[0]?.id ?? row.index" class="crow">
          <div v-for="w in row.data" :key="w.id" class="cell">
            <component
              :is="editing ? 'div' : RouterLink"
              :to="editing ? undefined : `/work/${w.id}`"
              class="card"
              :class="{ 'is-editing': editing, 'is-selected': selected.has(w.id) }"
              :role="editing ? 'checkbox' : undefined"
              :aria-checked="editing ? selected.has(w.id) : undefined"
              :tabindex="editing ? 0 : undefined"
              @click="onCardClick($event, w.id)"
              @keydown="onCardKeydown($event, w.id)"
            >
              <div class="cover">
                <img
                  v-if="w.cover_asset_id"
                  :src="api.thumbUrl(w.cover_asset_id, 384)"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <IconMusic v-else />
                <span v-if="editing" class="select-box">
                  <UiCheckbox
                    size="sm"
                    :model-value="selected.has(w.id)"
                    :aria-label="`选择 ${w.title}`"
                    @click.stop
                    @keydown.stop
                    @update:model-value="toggleSelect(w.id)"
                  />
                </span>
              </div>
              <div class="info">
                <div class="title">{{ w.title }}</div>
                <div class="sub">{{ w.artist || '未署艺人' }}</div>
                <div v-if="w.tags.length" class="tagrow">
                  <span v-for="t in w.tags.slice(0, 3)" :key="t.id" class="card-tag">{{ t.name }}</span>
                  <span v-if="w.tags.length > 3" class="card-tag card-tag--more">+{{ w.tags.length - 3 }}</span>
                </div>
              </div>
            </component>
          </div>
        </div>
      </div>

      <div v-else v-bind="rowsWrapper" class="wlist">
        <component
          :is="editing ? 'div' : RouterLink"
          v-for="item in rowsList"
          :key="item.data.id"
          :to="editing ? undefined : `/work/${item.data.id}`"
          class="wrow"
          :role="editing ? 'checkbox' : undefined"
          :aria-checked="editing ? selected.has(item.data.id) : undefined"
          :tabindex="editing ? 0 : undefined"
          :class="{ 'is-editing': editing, 'is-selected': selected.has(item.data.id) }"
          @click="onCardClick($event, item.data.id)"
          @keydown="onCardKeydown($event, item.data.id)"
        >
          <UiCheckbox
            v-if="editing"
            class="wrow-check"
            size="sm"
            :model-value="selected.has(item.data.id)"
            :aria-label="`选择 ${item.data.title}`"
            @click.stop
            @keydown.stop
            @update:model-value="toggleSelect(item.data.id)"
          />
          <div class="wcover">
            <img v-if="item.data.cover_asset_id" :src="api.thumbUrl(item.data.cover_asset_id, 128)" alt="" loading="lazy" decoding="async" />
            <IconMusic v-else />
          </div>
          <div class="wmain">
            <div class="wtitle">{{ item.data.title }}</div>
            <div class="wsub">{{ item.data.artist || '未署艺人' }}</div>
            <div v-if="item.data.tags.length" class="tagrow">
              <span v-for="t in item.data.tags.slice(0, 3)" :key="t.id" class="card-tag">{{ t.name }}</span>
              <span v-if="item.data.tags.length > 3" class="card-tag card-tag--more">+{{ item.data.tags.length - 3 }}</span>
            </div>
          </div>
          <div class="wcount">{{ item.data.asset_count }} 个资产</div>
          <div class="wdur">{{ fmtDuration(item.data.total_duration) }}</div>
        </component>
      </div>
    </ScrollArea>

    <div v-if="editing" class="batch-bar" role="toolbar" aria-label="批量编辑">
      <UiCheckbox
        size="sm"
        :model-value="allSelected ? true : selCount ? 'indeterminate' : false"
        :aria-label="allSelected ? '取消全选当前结果' : '全选当前结果'"
        @update:model-value="toggleSelectAll"
      />
      <span class="batch-dim">已选 <b>{{ selCount }}</b> / {{ works.length }}</span>
      <UiButton size="sm" variant="primary" :disabled="!selCount" @click="batchOpen = true">
        <IconTag />批量编辑标签
      </UiButton>
      <UiButton size="sm" :disabled="!selCount" @click="artistBatchOpen = true">
        <IconUser />批量设置艺人
      </UiButton>
      <UiButton size="sm" variant="ghost" :disabled="!selCount" @click="clearSelection">清空选择</UiButton>
    </div>

    <BatchTagDialog v-model:open="batchOpen" :works="selectedWorks" @saved="onBatchSaved" />
    <BatchArtistDialog v-model:open="artistBatchOpen" :works="selectedWorks" @saved="onBatchArtistSaved" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, watch, watchEffect } from 'vue';
import { ToggleGroupItem, ToggleGroupRoot, type AcceptableValue } from 'reka-ui';
import { useDebounceFn, useEventListener, useResizeObserver, useVirtualList } from '@vueuse/core';
import { RouterLink, useRoute } from 'vue-router';
import IconMusic from '~icons/ph/music-notes';
import IconGrid from '~icons/ph/squares-four';
import IconList from '~icons/ph/list-dashes';
import IconCheck from '~icons/ph/check';
import IconPencilSimple from '~icons/ph/pencil-simple';
import IconTag from '~icons/ph/tag';
import IconUser from '~icons/ph/user';
import { api, type WorkRow } from '../../api';
import { PREF, readPref, writePref } from '../../storage';
import { fmtDuration } from '../../utils';
import { pushToast } from '../../stores/toast';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import { libraryNav, takeWorkPatches } from './nav';
import { useKeepScroll } from '../../composables/useKeepScroll';
import BatchTagDialog from './BatchTagDialog.vue';
import BatchArtistDialog from './BatchArtistDialog.vue';
import SavedViews from '../../components/SavedViews.vue';
import PageHeader from '../../components/layout/PageHeader.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiTagMenu from '../../components/ui/UiTagMenu.vue';

const VIEW_KEY = PREF.libraryView;
function readView(): 'grid' | 'list' {
  const v = readPref(VIEW_KEY);
  return v === 'list' ? 'list' : 'grid';
}

/**
 * 虚拟列表要的是「等高条目」，所以行高必须是个确定的数：
 * 封面是正方形（边长 = 格子宽），所以「行高 = 格子宽 + 信息区 + 行间距」，
 * 窗口变宽/变窄时这个数跟着变，但每行内部始终等高，不需要测量 DOM。
 */
const MIN_CARD_W = 160;
const GAP = 4;
const INFO_H = 72;
/** 列表行同样固定高度，间距为 0 */
const ROW_H = 68;
const PAGE_SIZE = 100;

const view = ref<'grid' | 'list'>(readView());
const route = useRoute();
function setView(v: AcceptableValue) {
  if (v === 'grid' || v === 'list') {
    view.value = v;
    writePref(VIEW_KEY, v);
    resetScroll();
  }
}
const q = ref('');
const artist = ref('all');
const tag = ref<string[]>([]);
const sort = ref('updated');
const sortOptions = [
  { value: 'updated', label: '最近更新' },
  { value: 'name', label: '名称' },
  { value: 'created', label: '创建时间' },
  { value: 'assets', label: '资产数量' },
];
/** 同一排序项再次点击时翻转方向；换项时回到该项的默认方向。 */
const sortDir = ref<'asc' | 'desc'>('desc');
const sortDefaultDir: Record<string, 'asc' | 'desc'> = {
  updated: 'desc',
  name: 'asc',
  created: 'desc',
  assets: 'desc',
};
let lastSort = 'updated';
const viewConfig = computed<Record<string, unknown>>(() => ({
  q: q.value,
  artist: artist.value,
  tag: [...tag.value],
  sort: sort.value,
  dir: sortDir.value,
}));

function applyView(config: Record<string, unknown>) {
  if (typeof config.q === 'string') q.value = config.q;
  artist.value = typeof config.artist === 'string' ? config.artist : 'all';
  tag.value = Array.isArray(config.tag) ? config.tag.map(String) : [];
  sort.value = typeof config.sort === 'string' ? config.sort : 'updated';
  sortDir.value =
    config.dir === 'asc' || config.dir === 'desc'
      ? config.dir
      : (sortDefaultDir[sort.value] ?? 'desc');
  lastSort = sort.value;
  resetScroll();
  void load();
}
const works = ref<WorkRow[]>([]);
/** 首次数据是否已就位：未就位时不渲染「还没有作品」，避免空态先闪一下 */
const loading = ref(true);
const loadingMore = ref(false);
const total = ref(0);
const offset = ref(0);

const meta = useLibraryMetaStore();
const artists = computed(() => meta.artists ?? []);
const tags = computed(() => meta.tags?.tags ?? []);
const tagGroups = computed(() => meta.tags?.groups ?? []);
const tagClassifications = computed(() => meta.tags?.classifications ?? []);
const stats = computed(
  () => meta.stats ?? { works: 0, assets: 0, artists: 0, textAssets: 0, lastScan: null },
);
const headerMeta = computed(
  () => `${stats.value.works} 作品 · ${stats.value.assets} 资产 · ${stats.value.artists} 艺人 · ${stats.value.textAssets} 文本`,
);

/* ---------- 批量编辑：选择只活在当前页面内 ---------- */
const editing = ref(false);
const selected = ref<Set<number>>(new Set());
const batchOpen = ref(false);
const artistBatchOpen = ref(false);
const selectedWorks = computed(() => works.value.filter((w) => selected.value.has(w.id)));
const selCount = computed(() => selectedWorks.value.length);
const allSelected = computed(
  () => works.value.length > 0 && works.value.every((w) => selected.value.has(w.id)),
);

const artistOptions = computed(() => [
  { value: 'all', label: '全部艺人' },
  { value: '__none__', label: '未署艺人' },
  ...artists.value
    .filter((a) => a.workCount > 0)
    .map((a) => ({ value: a.name, label: `${a.name} (${a.workCount})` })),
]);

function artistQuery() {
  return artist.value === 'all' || artist.value === '__none__' ? '' : artist.value;
}
function artistMissing() {
  return artist.value === '__none__' ? 1 : undefined;
}
function tagQuery() {
  return tag.value.join(',');
}

/* ---------- 虚拟滚动：宿主 = ScrollArea 的滚动视口，尺寸全交给布局 ---------- */

const sa = ref<InstanceType<typeof ScrollArea> | null>(null);
/** 页面根：内容区宽度最终由它决定，拖拽左右栏时它一定会变 */
const pageEl = ref<HTMLElement | null>(null);
const scrollView = computed(() => sa.value?.view ?? null);

/** 只有用户主动换筛选/换视图时才回顶部；从详情返回作品页必须保留原位置 */
function resetScroll() {
  const el = scrollView.value;
  if (el) el.scrollTop = 0;
}
/** 滚动视口宽度，用来算「一行放得下几张卡」和格子实际宽度 */
const width = ref(0);

/** 列数：能放下几个「至少 MIN_CARD_W 宽」的格子就放几个 */
const cols = computed(() => {
  const w = width.value;
  if (w <= 0) return 1;
  return Math.max(1, Math.floor((w + GAP) / (MIN_CARD_W + GAP)));
});
/** 格子宽度：把列与列之间的间距扣掉后平均分，让整行刚好铺满（余数 ≤ 列数-1 像素，居中摊掉） */
const cardW = computed(() => {
  const w = width.value;
  if (w <= 0) return MIN_CARD_W;
  return Math.max(120, Math.floor((w - (cols.value - 1) * GAP) / cols.value));
});
/** 虚拟列表的条目（行）高度 */
const gridRowH = computed(() => cardW.value + INFO_H + GAP);

/** 交给 CSS 的布局变量：模板里不写死任何像素 */
const layout = computed(() => ({
  '--lib-cols': String(cols.value),
  '--lib-card-w': `${cardW.value}px`,
  '--lib-row-h': `${gridRowH.value}px`,
  '--lib-gap': `${GAP}px`,
  '--lib-info-h': `${INFO_H}px`,
  '--lib-list-row-h': `${ROW_H}px`,
}));

/** 网格视图：先按列数把作品切成行，再对「行」做虚拟滚动 */
const gridRows = computed(() => {
  const out: WorkRow[][] = [];
  const n = cols.value;
  for (let i = 0; i < works.value.length; i += n) out.push(works.value.slice(i, i + n));
  return out;
});

const {
  list: gridList,
  wrapperProps: gridWrapper,
  containerProps: gridContainer,
} = useVirtualList(gridRows, { itemHeight: () => gridRowH.value, overscan: 3 });

const {
  list: rowsList,
  wrapperProps: rowsWrapper,
  containerProps: rowsContainer,
} = useVirtualList(works, { itemHeight: ROW_H, overscan: 8 });

/**
 * ScrollArea 内部那层才是真正的滚动视口（外层 .sarea 不滚），交错给当前视图用。
 * 注意：这个 ref 依赖空状态 → 有数据的切换，所以只能在 watchEffect 里跟着变，
 * 不能在 onMounted 里一次性绑定（那时 ScrollArea 还没渲染出来）。
 */
/** 能放卡片的宽度：视口宽扣掉右侧那条留给贴边滚动条的 padding（.sarea-view 上的 --pad-x） */
function contentWidth(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const pad = Number.parseFloat(cs.paddingLeft || '0') + Number.parseFloat(cs.paddingRight || '0');
  return Math.round(el.clientWidth - pad);
}

function syncWidth() {
  // 视口元素优先用 ScrollArea 暴露的；拿不到时退回 DOM 查询，
  // 不把「有没有拿到组件暴露的 ref」和布局自适应绑在一起
  const el = scrollView.value ?? pageEl.value?.querySelector<HTMLElement>('.sarea-view') ?? null;
  if (!el) return;
  const w = contentWidth(el);
  if (w > 0 && Math.abs(w - width.value) > 0.5) width.value = w;
}

/**
 * 宽度变化有两个来源：窗口缩放、拖拽左右栏（窗口不变但内容区变）。
 * 页面根一定跟着内容区变，视口再兜一层（内边距 / 滚动条出现等细节）；
 * 两个都观察，syncWidth 自己会去重，不会重复计算。
 */
useResizeObserver([pageEl, scrollView], () => syncWidth());

/* KeepAlive：在别的页面拖过栏再切回来时，缓存期间自己的 observer 不会触发，回来补一次 */
onActivated(() => {
  requestAnimationFrame(() => syncWidth());
});

watchEffect(() => {
  const el = scrollView.value;
  if (!el) return;
  if (view.value === 'grid') gridContainer.ref.value = el;
  else rowsContainer.ref.value = el;
  syncWidth();
});

useEventListener(
  scrollView,
  'scroll',
  () => {
    if (view.value === 'grid') gridContainer.onScroll();
    else rowsContainer.onScroll();
    const el = scrollView.value;
    if (!el || loading.value || loadingMore.value || works.value.length >= total.value) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) void load({ append: true });
  },
  { passive: true },
);

/** 请求序号：只认最后一次发出的请求，避免慢请求盖掉新结果（打字/切筛选时常见） */
let loadSeq = 0;
async function load(opts: { append?: boolean } = {}) {
  const seq = ++loadSeq;
  if (opts.append) loadingMore.value = true;
  else {
    loading.value = true;
    loadingMore.value = false;
    offset.value = 0;
  }
  try {
    const res = await api.works({
      q: q.value,
      artist: artistQuery(),
      artistMissing: artistMissing(),
      tag: tagQuery() || undefined,
      sort: sort.value,
      dir: sortDir.value,
      limit: PAGE_SIZE,
      offset: opts.append ? offset.value : 0,
    });
    if (seq !== loadSeq) return;
    works.value = opts.append ? [...works.value, ...res.items] : res.items;
    offset.value = (opts.append ? offset.value : 0) + res.items.length;
    total.value = res.total;
    // 已经不在当前结果里的作品不再保留选中，避免对看不见的作品批量改标签
    if (editing.value) {
      const ids = new Set(works.value.map((w) => w.id));
      selected.value = new Set([...selected.value].filter((id) => ids.has(id)));
    }
    // 详情页「上一个 / 下一个」按屏幕上的顺序走
    libraryNav.ids = works.value.map((w) => w.id);
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

/** 刷新标签字典；refresh=true 用于批量改标签后更新计数 */
async function refreshTags(refresh = false) {
  await (refresh ? meta.refreshTags() : meta.ensureTags());
}

/** 刷新筛选项/统计；失效的选中项回到「全部」，避免编辑后卡在空列表。 */
async function refreshMeta(refresh = false) {
  try {
    const [a] = await Promise.all([
      refresh ? meta.refreshArtists() : meta.ensureArtists(),
      refresh ? meta.refreshStats() : meta.ensureStats(),
    ]);
    if (
      artist.value !== 'all' &&
      artist.value !== '__none__' &&
      !a.some((x) => x.name === artist.value && x.workCount > 0)
    ) {
      artist.value = 'all';
    }
  } catch {
    /* 筛选项刷新失败不阻塞作品列表 */
  }
}

function toggleEdit() {
  if (editing.value) {
    editing.value = false;
    clearSelection();
    batchOpen.value = false;
    artistBatchOpen.value = false;
  } else {
    editing.value = true;
    clearSelection();
  }
}

function toggleSelect(id: number) {
  if (!editing.value) return;
  const next = new Set(selected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected.value = next;
}

function toggleSelectAll() {
  selected.value = allSelected.value ? new Set() : new Set(works.value.map((w) => w.id));
}

function clearSelection() {
  selected.value = new Set();
}

/**
 * 编辑模式把 router-link 换成 div，从根上避免“点卡片跳详情”；
 * 显示模式仍是 RouterLink，键盘回车/空格在编辑模式下切换选择。
 */
function onCardClick(e: MouseEvent, id: number) {
  if (!editing.value) return;
  e.preventDefault();
  toggleSelect(id);
}

function onCardKeydown(e: KeyboardEvent, id: number) {
  if (!editing.value) return;
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  toggleSelect(id);
}

function onSortSelect(value: string) {
  if (value === lastSort) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    lastSort = value;
    sortDir.value = sortDefaultDir[value] ?? 'desc';
  }
  sort.value = value;
  resetScroll();
  void load();
}

function onBatchSaved(res: { updated: number; added: number; removed: number }) {
  pushToast(`已更新 ${res.updated} 个作品的标签（新增 ${res.added}，移除 ${res.removed}）`, 'success');
  batchOpen.value = false;
  editing.value = false;
  clearSelection();
  void Promise.all([load(), refreshTags(true)]);
}

function onBatchArtistSaved(res: { updated: number; artist: string | null }) {
  artistBatchOpen.value = false;
  editing.value = false;
  clearSelection();
  pushToast(
    res.artist ? `已将 ${res.updated} 个作品的艺人设为「${res.artist}」` : `已清空 ${res.updated} 个作品的艺人`,
    'success',
  );
  void Promise.all([load(), refreshMeta(true)]);
}

/** 搜索框逐字输入：250ms 静默后才查，别让每个按键都打一次库 */
const loadDebounced = useDebounceFn(load, 250);

function onSearchInput() {
  if (editing.value) clearSelection();
  resetScroll();
  loadDebounced();
}
function onFilterChange() {
  if (editing.value) clearSelection();
  resetScroll();
  void load();
}

/**
 * 详情层关闭（路由回到 /works）时只把改过的作品就地补回列表。
 * 不再整表重载：那会多打一轮接口（顶部进度条闪一下），列表也会跟着重渲染。
 * 滚动位置本来就由 useKeepScroll 保着，这里不碰。
 */
const WORK_LIST_PATH = '/works';
const lastPath = ref(route.path);
watch(
  () => route.path,
  (p) => {
    const prev = lastPath.value;
    lastPath.value = p;
    if (p !== WORK_LIST_PATH) {
      editing.value = false;
      batchOpen.value = false;
      artistBatchOpen.value = false;
      clearSelection();
    }
    if (p === WORK_LIST_PATH && prev !== WORK_LIST_PATH) applyWorkPatches();
  },
);

/** 把详情页改过的标题/艺人/封面/标签补到对应卡片上 */
function applyWorkPatches() {
  const patched = takeWorkPatches();
  if (!patched.length) return;
  const byId = new Map(patched.map((w) => [w.id, w]));
  works.value = works.value.map((w) => {
    const p = byId.get(w.id);
    if (!p) return w;
    return {
      ...w,
      title: p.title,
      artist: p.artist,
      cover_asset_id: p.cover_asset_id,
      asset_count: p.asset_count,
      updated_at: p.updated_at,
      tags: p.tags,
    };
  });
}

onMounted(async () => {
  await Promise.all([refreshMeta(), refreshTags()]);
  await load();
});

/** 页面被 KeepAlive 缓存后切回来：还原滚动位置（筛选/选中本来就在组件状态里） */
useKeepScroll(() => scrollView.value);
</script>

<style scoped>
/* 整页滚动：页面根自己不留白（.content-inner 也不留），滚动视口就能顶到窗口右边框，
   滚动条因此落在「页面右边框」上；留白改由页头/工具条/滚动视口各自提供，卡片位置不变。 */
.page {
  padding: 0;
  height: 100%;
}
.lib-cats {
  min-height: 38px;
  padding-top: 4px;
  padding-bottom: 4px;
}

/* 滚动视口左右各留一条与页边距等宽的空白：滚动条滑块从右侧这条空白上滑过，不压卡片 */
.page :deep(.sarea-view) {
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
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

.lib-sa {
  flex: 1 1 0;
  min-height: 0;
}
/* 编辑模式给底部批量条留出滚动余量，最后一行不会被挡住 */
.lib-sa.is-editing :deep(.sarea-view) {
  padding-bottom: calc(var(--pad-b) + 64px);
}

.lib-edit {
  flex: none;
}
.lib-edit svg {
  font-size: 15px;
}

.vgrid {
  display: block;
  padding-top: var(--lib-gap);
}
/* 一行 = --lib-row-h：格子宽度由 JS 按视口宽度算好（铺满整行），行高因此也是确定的。
   每行最后不足一列时留空，余数交给 justify-content 摊到两侧，看起来是居中的。 */
.crow {
  display: grid;
  grid-template-columns: repeat(var(--lib-cols), var(--lib-card-w));
  justify-content: center;
  column-gap: var(--lib-gap);
  height: var(--lib-row-h);
  padding-bottom: var(--lib-gap);
  box-sizing: border-box;
}
/* 格子透明无边框，只负责定位；卡片本身的边框在 .card 上，视觉上就有了间距 */
.cell {
  height: 100%;
  min-width: 0;
}
.cell .card {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
}
/* 编辑模式：整张卡片是选择热区，不再上浮，避免和勾选动作抢注意力 */
.cell .card.is-editing {
  cursor: pointer;
}
.cell .card.is-editing:hover {
  transform: none;
}
.card.is-selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 38%, transparent);
}
.select-box {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: var(--z-raised);
  display: flex;
  line-height: 0;
  font-size: 12px;
  border-radius: var(--r-xs);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.92), 0 1px 4px rgba(0, 0, 0, 0.4);
}
.select-box :deep(.ui-checkbox) {
  border-radius: var(--r-xs);
  font-size: 12px;
}
/* 封面是正方形：宽度 = 格子宽，高度吃掉「行高 - 信息区」剩下的部分 */
.cell .cover {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  aspect-ratio: auto;
  max-height: none;
}
.info {
  flex: none;
  height: var(--lib-info-h);
  padding: 6px 8px 4px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}
.info .sub {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wlist {
  gap: 0;
}
.wlist .wrow {
  position: relative;
  height: var(--lib-list-row-h);
  box-sizing: border-box;
  margin: 0;
}
.wlist .wrow.is-editing {
  grid-template-columns: 16px 40px minmax(0, 1fr) auto auto;
  cursor: pointer;
}
.wlist .wrow.is-selected {
  background: var(--accent-weak);
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}
.wrow-check {
  align-self: center;
}
.tagrow {
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  margin-top: 2px;
  overflow: hidden;
}
/* 作品页只把标签当检索线索，不做彩色高亮，避免抢封面的注意力 */
.card-tag {
  flex: none;
  max-width: 120px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--text-2);
  font-size: 11px;
  line-height: 17px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.card-tag--more {
  color: var(--text-3);
}

@media (max-width: 720px) {
  .wlist .wrow.is-editing {
    grid-template-columns: 16px 40px minmax(0, 1fr) auto;
  }
  .wlist .wrow.is-editing .wdur {
    display: none;
  }
  .batch-bar {
    bottom: calc(var(--player-h) + var(--sp-3));
    width: calc(100vw - 24px);
    max-width: none;
  }
}
</style>
