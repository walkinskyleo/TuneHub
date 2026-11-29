<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">音乐库</h2>
        <div class="stats">
          <span>作品 <b>{{ stats.works }}</b></span>
          <span>资产 <b>{{ stats.assets }}</b></span>
          <span>音乐人 <b>{{ stats.artists }}</b></span>
          <span>文本 <b>{{ stats.textAssets }}</b></span>
          <span v-if="stats.lastScan">上次扫描 {{ new Date(stats.lastScan).toLocaleString() }}</span>
        </div>
      </div>
      <ToggleGroupRoot type="single" :model-value="view" class="view-switch" aria-label="显示方式" @update:model-value="setView">
        <ToggleGroupItem value="grid" class="vs-item" aria-label="网格视图" title="网格视图">
          <IconGrid />
        </ToggleGroupItem>
        <ToggleGroupItem value="list" class="vs-item" aria-label="列表视图" title="列表视图">
          <IconList />
        </ToggleGroupItem>
      </ToggleGroupRoot>
    </div>

    <div class="toolbar">
      <UiSearchInput v-model="q" size="sm" placeholder="搜索作品名 / 音乐人…" @update:model-value="load" />
      <UiSelect v-model="artist" :options="artistOptions" aria-label="音乐人" @update:model-value="load" />
      <TabsRoot v-model="status" @update:model-value="load">
        <UiTabsList aria-label="分类筛选">
          <UiTabsTrigger value="all">全部</UiTabsTrigger>
          <UiTabsTrigger v-for="s in statuses" :key="s" :value="s">{{ s }}</UiTabsTrigger>
        </UiTabsList>
      </TabsRoot>
    </div>

    <UiEmpty v-if="!works.length">
      <template #icon><IconMusic class="ui-empty-ico" /></template>
      <p class="empty-t">还没有作品</p>
      <p class="empty-d">
        去
        <router-link to="/folders" class="link">「文件夹」</router-link>
        把歌所在的目录标成「<b>歌曲</b>」，然后点「重新扫描」。 <br />
        「分类」只用来分组（它决定作品属于哪个分类），本身不产生作品。
      </p>
    </UiEmpty>

    <!-- 宿主就是滚动区域本身：宽高都由布局给（flex: 1 + min-height: 0），不写死像素 -->
    <ScrollArea v-else ref="sa" class="lib-sa">
      <div v-if="view === 'grid'" v-bind="gridWrapper" class="vgrid">
        <div v-for="row in gridList" :key="row.index" class="crow">
          <div v-for="w in row.data" :key="w.id" class="cell">
            <router-link :to="`/work/${w.id}`" class="card">
              <div class="cover" v-if="w.cover_asset_id">
                <img :src="api.mediaUrl(w.cover_asset_id)" alt="" loading="lazy" />
              </div>
              <div class="cover" v-else><IconMusic /></div>
              <div class="info">
                <div class="title">{{ w.title }}</div>
                <div class="sub">{{ w.artist || '未署艺人' }} · {{ w.status || '未分类' }}</div>
                <div class="sub">{{ w.asset_count }} 个资产</div>
              </div>
            </router-link>
          </div>
        </div>
      </div>

      <div v-else v-bind="rowsWrapper" class="wlist">
        <router-link v-for="item in rowsList" :key="item.data.id" :to="`/work/${item.data.id}`" class="wrow">
          <div class="wcover">
            <img v-if="item.data.cover_asset_id" :src="api.mediaUrl(item.data.cover_asset_id)" alt="" loading="lazy" />
            <IconMusic v-else />
          </div>
          <div class="wmain">
            <div class="wtitle">{{ item.data.title }}</div>
            <div class="wsub">{{ item.data.artist || '未署艺人' }} · {{ item.data.status || '未分类' }}</div>
          </div>
          <div class="wcount">{{ item.data.asset_count }} 个资产</div>
          <div class="wdur">{{ fmtDuration(item.data.total_duration) }}</div>
        </router-link>
      </div>
    </ScrollArea>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue';
import { TabsRoot, ToggleGroupItem, ToggleGroupRoot, type AcceptableValue } from 'reka-ui';
import { useEventListener, useVirtualList } from '@vueuse/core';
import IconMusic from '~icons/ph/music-notes';
import IconGrid from '~icons/ph/squares-four';
import IconList from '~icons/ph/list-dashes';
import { api, type Stats, type WorkRow } from '../../api';
import { fmtDuration } from '../../utils';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiTabsList from '../../components/ui/UiTabsList.vue';
import UiTabsTrigger from '../../components/ui/UiTabsTrigger.vue';

const VIEW_KEY = 'mm-lib-view';
function readView(): 'grid' | 'list' {
  const v = localStorage.getItem(VIEW_KEY);
  return v === 'list' ? 'list' : 'grid';
}

/**
 * 虚拟列表要的是「等高条目」，所以格子尺寸写死、间距为 0：
 * 间距感由格子自身的内边距 + 内层卡片的边框提供（格子本身透明、无边框）。
 * 这样行高 = 格子高，不需要任何测量与除法取整。
 */
const CARD_W = 190;
const CARD_H = 278;
/** 列表行同样固定高度，间距为 0 */
const ROW_H = 64;

const statuses = ref<string[]>([]);
const view = ref<'grid' | 'list'>(readView());
function setView(v: AcceptableValue) {
  if (v === 'grid' || v === 'list') {
    view.value = v;
    localStorage.setItem(VIEW_KEY, v);
  }
}
const q = ref('');
const artist = ref('all');
const status = ref('all');
const works = ref<WorkRow[]>([]);
const artists = ref<{ name: string; count: number }[]>([]);
const stats = ref<Stats>({ works: 0, assets: 0, artists: 0, textAssets: 0, lastScan: null });

const artistOptions = computed(() => [
  { value: 'all', label: '全部音乐人' },
  ...artists.value.map((a) => ({ value: a.name, label: `${a.name} (${a.count})` })),
]);

function artistQuery() {
  return artist.value === 'all' ? '' : artist.value;
}
function statusQuery() {
  return status.value === 'all' ? '' : status.value;
}

/* ---------- 虚拟滚动：宿主 = ScrollArea 的滚动视口，尺寸全交给布局 ---------- */

const sa = ref<InstanceType<typeof ScrollArea> | null>(null);
/** 滚动视口宽度，只用来算「一行放得下几张卡」 */
const width = ref(0);

const cols = computed(() => (width.value ? Math.max(1, Math.floor(width.value / CARD_W)) : 1));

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
} = useVirtualList(gridRows, { itemHeight: CARD_H, overscan: 3 });

const {
  list: rowsList,
  wrapperProps: rowsWrapper,
  containerProps: rowsContainer,
} = useVirtualList(works, { itemHeight: ROW_H, overscan: 8 });

// ScrollArea 内部那层才是真正的滚动视口（外层 .sarea 不滚），交错给当前视图用
watchEffect(() => {
  const el = sa.value?.view ?? null;
  if (!el) return;
  width.value = el.clientWidth;
  if (view.value === 'grid') gridContainer.ref.value = el;
  else rowsContainer.ref.value = el;
});

const ro = new ResizeObserver((entries) => {
  const w = entries[0]?.contentRect.width ?? 0;
  if (w && Math.abs(w - width.value) > 1) width.value = w;
});

useEventListener(
  () => sa.value?.view ?? null,
  'scroll',
  () => (view.value === 'grid' ? gridContainer.onScroll() : rowsContainer.onScroll()),
  { passive: true }
);

// 换视图 / 换筛选条件都回到顶部
watchEffect(() => {
  void works.value;
  void view.value;
  const el = sa.value?.view;
  if (el) el.scrollTop = 0;
});

async function load() {
  works.value = (await api.works({ q: q.value, artist: artistQuery(), status: statusQuery() })).items;
}

onMounted(async () => {
  const el = sa.value?.view;
  if (el) ro.observe(el);
  artists.value = await api.artists();
  stats.value = await api.stats();
  // 状态不再是内置枚举：标签只列「库里已经出现过的值」，由用户自己命名
  statuses.value = (await api.workOptions()).statuses;
  await load();
});

onBeforeUnmount(() => ro.disconnect());
</script>

<style scoped>
/* 让页面吃满内容区高度，结果区才能 flex: 1 自适应（不写 100vh-xxx 这类魔法数） */
.page {
  height: 100%;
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

.vgrid {
  display: block;
}
/* 一行 = CARD_H，格子定宽定高、间距 0：虚拟列表按行高整取整放，不用测量 */
.crow {
  display: grid;
  grid-template-columns: repeat(v-bind(cols), 190px);
  height: 278px;
  gap: 0;
  box-sizing: border-box;
}
/* 格子透明无边框，只负责留白；卡片本身的边框在 .card 上，视觉上就有了间距 */
.cell {
  width: 190px;
  height: 278px;
  padding: 9px;
  box-sizing: border-box;
}
.cell .card {
  display: block;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
}
/* 内层卡片是正方形封面（172）+ 信息块（88），合计刚好 278 - 2×9 */
.cell .cover {
  aspect-ratio: 1;
  max-height: none;
}
.info {
  height: 88px;
  padding: 10px 12px;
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
  height: 64px;
  box-sizing: border-box;
  margin: 0;
}
</style>
