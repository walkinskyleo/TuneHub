<template>
  <section class="page audio-page">
    <div class="stats audio-stats">
      <span>音频 <b>{{ stats.count }}</b></span>
      <span>总时长 <b>{{ stats.count ? fmtDuration(stats.duration) : '—' }}</b></span>
      <span>占用 <b>{{ fmtSize(stats.size) }}</b></span>
      <span>艺人 <b>{{ stats.artists }}</b></span>
      <span v-if="stats.missing"><b class="warn">{{ stats.missing }}</b> 个无元数据</span>
    </div>

    <div class="toolbar">
      <UiSearchInput v-model="q" size="sm" placeholder="搜索音频 / 作品 / 艺人…" @update:model-value="onSearchInput" />
      <UiSelect v-model="artist" :options="artistOptions" aria-label="艺人" title="按所属作品筛选" @update:model-value="onFilterChange" />
      <UiSelect v-model="status" :options="statusOptions" aria-label="分类" @update:model-value="onFilterChange" />
      <UiTagMenu v-model="tag" :categories="tagCategories" :tags="tags" aria-label="按标签筛选" title="标签包括作品标签和资产标签" @update:model-value="onFilterChange" />
      <span class="scope-hint" title="艺人、分类来自作品；标签同时匹配作品和资产">作品 / 资产</span>
      <UiSelect v-model="sort" :options="sortOptions" aria-label="排序" @select="onSortSelect">
        <template #default="{ option }">{{ option?.label }} {{ sortDir === 'asc' ? '↑' : '↓' }}</template>
      </UiSelect>
      <span class="count-hint">{{ total }} 个结果</span>
    </div>

    <div v-if="err" class="audio-err">{{ err }}</div>

    <UiEmpty v-if="!loading && !items.length">
      <template #icon><IconWaveform class="ui-empty-ico" /></template>
      <p class="empty-t">{{ total ? '没有匹配的音频' : '还没有音频资产' }}</p>
      <p class="empty-d">
        {{ total ? '换个关键词或筛选条件试试。' : '去「文件夹」把歌曲目录标成「歌曲」并扫描，音频就会出现在这里。' }}
      </p>
    </UiEmpty>

    <ScrollArea v-else ref="sa" class="audio-sa">
      <div v-bind="wrapperProps" class="alist">
        <div
          v-for="item in list"
          :key="item.data.id"
          class="arow"
          :class="{ 'is-playing': player.current?.id === item.data.id }"
        >
          <button
            type="button"
            class="aplay"
            :aria-label="isCurrentPlaying(item.data) ? '暂停' : '播放'"
            :title="isCurrentPlaying(item.data) ? '暂停' : '播放'"
            @click="toggle(item.data)"
          >
            <IconPause v-if="isCurrentPlaying(item.data)" />
            <IconPlay v-else />
          </button>

          <router-link v-if="item.data.work_id" class="acover" :to="`/work/${item.data.work_id}`" :aria-label="`打开作品 ${item.data.work_title}`">
            <img
              v-if="item.data.cover_asset_id"
              :src="api.thumbUrl(item.data.cover_asset_id, 128)"
              alt=""
              loading="lazy"
              decoding="async"
            />
            <IconMusicNotes v-else />
          </router-link>
          <span v-else class="acover"><IconMusicNotes /></span>

          <div class="amain">
            <router-link v-if="item.data.work_id" class="atitle" :to="`/work/${item.data.work_id}`">{{ titleOf(item.data) }}</router-link>
            <span v-else class="atitle">{{ titleOf(item.data) }}</span>
            <div class="asub">{{ item.data.artist || '未署艺人' }} · {{ item.data.work_title || '独立资产' }}</div>
          </div>

          <button
            type="button"
            class="awave"
            :aria-label="`${isCurrentPlaying(item.data) ? '暂停' : '播放'} ${titleOf(item.data)}`"
            :title="isCurrentPlaying(item.data) ? '暂停' : '播放'"
            @click="toggle(item.data)"
          >
            <i v-for="(h, i) in waveBars(item.data)" :key="i" :style="{ height: `${h}%` }"></i>
          </button>

          <div class="adur">{{ fmtDuration(item.data.duration) }}</div>

          <div class="ameta">
            <div class="ameta-top">
              <span class="aext">{{ (item.data.ext || '').replace('.', '').toUpperCase() || 'AUDIO' }}</span>
              <span v-if="item.data.stem" class="abadge">分轨</span>
              <span v-else-if="item.data.master" class="abadge abadge--master">成品</span>
              <span v-if="item.data.sample_rate" class="ameta-dim">{{ Math.round(item.data.sample_rate / 1000) }} kHz</span>
              <span v-if="item.data.bitrate" class="ameta-dim">{{ Math.round(item.data.bitrate / 1000) }} kbps</span>
            </div>
            <div class="atags">
              <span class="astatus">
                {{ item.data.work_status || (item.data.work_id ? '未分类' : '独立资产') }}
              </span>
              <button
                v-for="t in item.data.tags.slice(0, 3)"
                :key="`w-${t.id}`"
                type="button"
                class="atag"
                :title="`作品标签：${t.name}`"
                @click.stop="filterTag(t.id)"
              >
                {{ t.name }}
              </button>
              <button
                v-for="t in item.data.assetTags.slice(0, 3)"
                :key="`a-${t.id}`"
                type="button"
                class="atag atag--asset"
                :title="`资产标签：${t.name}`"
                @click.stop="filterTag(t.id)"
              >
                {{ t.name }}
              </button>
              <span v-if="item.data.tags.length + item.data.assetTags.length > 6" class="atag atag--more">
                +{{ item.data.tags.length + item.data.assetTags.length - 6 }}
              </span>
            </div>
          </div>

          <button
            type="button"
            class="aadd"
            aria-label="加入播放列表"
            title="加入播放列表（不切换当前播放）"
            @click="addToList(item.data)"
          >
            <IconListPlus />
          </button>
        </div>
      </div>
    </ScrollArea>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, watchEffect } from 'vue';
import { useDebounceFn, useEventListener, useVirtualList } from '@vueuse/core';
import IconWaveform from '~icons/ph/waveform';
import IconMusicNotes from '~icons/ph/music-notes';
import IconPlay from '~icons/ph/play';
import IconPause from '~icons/ph/pause';
import IconListPlus from '~icons/ph/list-plus';
import { api, type ArtistCount, type AudioListItem, type AudioStats, type Tag, type TagCategory } from '../../api';
import { audioName, fmtDuration, fmtSize } from '../../utils';
import { usePlayerStore } from '../../stores/player';
import { pushToast } from '../../stores/toast';
import { libraryNav } from '../library/nav';
import { useKeepScroll } from '../../composables/useKeepScroll';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiTagMenu from '../../components/ui/UiTagMenu.vue';

const ROW_H = 78;
const player = usePlayerStore();

const q = ref('');
const artist = ref('all');
const status = ref('all');
const tag = ref<string[]>([]);
const sort = ref('updated');
const sortOptions = [
  { value: 'updated', label: '最近更新' },
  { value: 'name', label: '名称' },
  { value: 'duration', label: '时长' },
  { value: 'size', label: '大小' },
];
/** 同一排序项再次点击时翻转方向；换项时回到该项的默认方向。 */
const sortDir = ref<'asc' | 'desc'>('desc');
const sortDefaultDir: Record<string, 'asc' | 'desc'> = {
  updated: 'desc',
  name: 'asc',
  duration: 'desc',
  size: 'desc',
};
let lastSort = 'updated';
const artists = ref<ArtistCount[]>([]);
const statuses = ref<string[]>([]);
const tags = ref<Tag[]>([]);
const tagCategories = ref<TagCategory[]>([]);
const items = ref<AudioListItem[]>([]);
const total = ref(0);
const stats = ref<AudioStats>({ count: 0, duration: 0, size: 0, missing: 0, artists: 0 });
const loading = ref(true);
const loadingMore = ref(false);
const offset = ref(0);
/** 首次数据是否已就位：之后的刷新一律静默，不再碰空态/遮罩 */
const ready = ref(false);
const err = ref('');

const artistOptions = computed(() => [
  { value: 'all', label: '全部艺人' },
  { value: '__none__', label: '未署艺人' },
  ...artists.value
    .filter((a) => a.audioCount > 0)
    .map((a) => ({ value: a.name, label: `${a.name} (${a.audioCount})` })),
]);

const statusOptions = computed(() => [
  { value: 'all', label: '全部分类' },
  { value: '__none__', label: '未分类' },
  ...statuses.value.map((s) => ({ value: s, label: s })),
]);

function artistQuery() {
  return artist.value === 'all' || artist.value === '__none__' ? '' : artist.value;
}
function artistMissing() {
  return artist.value === '__none__' ? 1 : undefined;
}
function statusQuery() {
  return status.value === 'all' || status.value === '__none__' ? '' : status.value;
}
function statusMissing() {
  return status.value === '__none__' ? 1 : undefined;
}
function tagQuery() {
  return tag.value.join(',');
}

const sa = ref<InstanceType<typeof ScrollArea> | null>(null);
const scrollView = computed(() => sa.value?.view ?? null);
const { list, wrapperProps, containerProps } = useVirtualList(items, { itemHeight: ROW_H, overscan: 8 });

function resetScroll() {
  const el = scrollView.value;
  if (el) el.scrollTop = 0;
}

watchEffect(() => {
  if (scrollView.value) {
    containerProps.ref.value = scrollView.value;
  }
});
useEventListener(
  scrollView,
  'scroll',
  () => {
    containerProps.onScroll();
    const el = scrollView.value;
    if (!el || !ready.value || loading.value || loadingMore.value || items.value.length >= total.value) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) void load({ append: true });
  },
  { passive: true },
);

function titleOf(a: AudioListItem) {
  return audioName(a) || '未命名音频';
}

/** 静态占位波形：不读音频文件，只按 id/时长生成稳定的柱形；真实峰值后续再做 */
function waveBars(a: AudioListItem): number[] {
  const n = 28;
  const seed = (a.id * 2654435761 + Math.round((a.duration ?? 1) * 13)) >>> 0;
  let x = seed || 1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    const v = (x >>> 0) % 100;
    out.push(18 + (v % 82));
  }
  return out;
}

function play(a: AudioListItem) {
  player.playTrack(a, {
    title: a.work_title || titleOf(a),
    artist: a.artist,
    coverAssetId: a.cover_asset_id,
  });
}

function isCurrentPlaying(a: AudioListItem) {
  return player.current?.id === a.id && player.playing;
}

/** 当前曲的行内播放键 = 暂停；其他曲/已暂停 = 播放。 */
function toggle(a: AudioListItem) {
  if (isCurrentPlaying(a)) player.requestPause();
  else play(a);
}

/** 只加入播放列表，不打断当前播放 */
function addToList(a: AudioListItem) {
  const added = player.addTrack(a, {
    title: a.work_title || titleOf(a),
    artist: a.artist,
    coverAssetId: a.cover_asset_id,
  });
  pushToast(
    added ? `已加入播放列表：${titleOf(a)}` : `「${titleOf(a)}」已在播放列表中`,
    added ? 'success' : 'info',
  );
}

function filterTag(id: number) {
  tag.value = [String(id)];
  onFilterChange();
}

let seq = 0;
async function load(opts: { append?: boolean } = {}) {
  const my = ++seq;
  if (opts.append) loadingMore.value = true;
  else {
    loading.value = true;
    loadingMore.value = false;
    offset.value = 0;
  }
  err.value = '';
  try {
    const res = await api.audio({
      q: q.value.trim(),
      artist: artistQuery(),
      artistMissing: artistMissing(),
      status: statusQuery(),
      statusMissing: statusMissing(),
      tag: tagQuery() || undefined,
      sort: sort.value,
      dir: sortDir.value,
      limit: 100,
      offset: opts.append ? offset.value : 0,
    });
    if (my !== seq) return;
    items.value = opts.append ? [...items.value, ...res.items] : res.items;
    offset.value = (opts.append ? offset.value : 0) + res.items.length;
    total.value = res.total;
    stats.value = res.stats;
    libraryNav.ids = [...new Set(items.value.map((a) => a.work_id).filter((id): id is number => id != null))];
  } catch (e) {
    if (my !== seq) return;
    err.value = e instanceof Error ? e.message : String(e);
  } finally {
    if (my === seq) {
      loading.value = false;
      loadingMore.value = false;
      ready.value = true;
    }
  }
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
const loadDebounced = useDebounceFn(load, 250);
function onSearchInput() {
  resetScroll();
  void loadDebounced();
}
function onFilterChange() {
  resetScroll();
  void load();
}

/** 刷新艺人/分类/标签筛选；失效的选中项回到「全部」。 */
async function refreshFilters() {
  try {
    const [a, t, opts] = await Promise.all([api.artists(), api.tags(), api.workOptions()]);
    artists.value = a;
    tags.value = t.tags;
    tagCategories.value = t.categories;
    statuses.value = opts.statuses;
    if (artist.value !== 'all' && artist.value !== '__none__' && !a.some((x) => x.name === artist.value && x.audioCount > 0)) {
      artist.value = 'all';
    }
    if (status.value !== 'all' && status.value !== '__none__' && !opts.statuses.includes(status.value)) {
      status.value = 'all';
    }
  } catch {
    // 过滤器刷新失败不阻塞音频列表
  }
}

onMounted(async () => {
  await refreshFilters();
  await load();
});

/** 从缓存里回来：旧列表继续显示，后台刷新筛选和列表 */
onActivated(() => {
  if (!ready.value) return; // 首次挂载由 onMounted 负责
  void refreshFilters().then(() => load());
});

useKeepScroll(() => scrollView.value);
</script>

<style scoped>
.audio-page {
  padding: 0;
  height: 100%;
}
.audio-stats {
  padding: var(--pad-t) var(--pad-x) 0;
}
.audio-stats .warn {
  color: var(--text);
}
.toolbar {
  padding: 0 var(--pad-x);
}
.count-hint {
  margin-left: auto;
  color: var(--text-3);
  font-size: var(--fs-xs);
  white-space: nowrap;
}
.scope-hint {
  color: var(--text-3);
  font-size: var(--fs-xs);
  white-space: nowrap;
}
.audio-sa {
  flex: 1 1 0;
  width: 100%;
  min-height: 0;
}
.audio-page :deep(.sarea-view) {
  padding: 0 var(--pad-x) var(--pad-b);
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
.audio-err {
  margin: 12px var(--pad-x) 0;
  padding: 10px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  color: var(--accent);
  font-size: var(--fs-sm);
}
.alist {
  position: relative;
  width: 100%;
}
.arow {
  display: grid;
  grid-template-columns:
    32px 48px
    minmax(0, 1.35fr)
    minmax(180px, 1.15fr)
    52px
    minmax(200px, 1fr)
    28px;
  align-items: center;
  gap: 12px;
  width: 100%;
  box-sizing: border-box;
  height: 78px;
  padding: 0 10px;
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.arow:hover {
  background: var(--surface);
}
.aplay {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--text-2);
  background: transparent;
  font-size: 15px;
  opacity: 0.65;
}
.aplay:hover {
  color: var(--accent);
  background: var(--accent-weak);
  opacity: 1;
}
.aplay:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.aadd {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--text-2);
  background: transparent;
  font-size: 15px;
  opacity: 0.55;
}
.aadd:hover {
  color: var(--accent);
  background: var(--accent-weak);
  opacity: 1;
}
.aadd:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.arow.is-playing .aplay {
  color: var(--accent);
  opacity: 1;
}
.acover {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface-2);
  display: grid;
  place-items: center;
  color: var(--text-3);
  font-size: 20px;
}
.acover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.amain {
  min-width: 0;
}
.atitle {
  display: block;
  color: var(--text);
  font-size: var(--fs-sm);
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.atitle:hover {
  color: var(--accent);
}
.asub {
  margin-top: 3px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.awave {
  height: 30px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  cursor: pointer;
  opacity: 0.7;
}
.awave:hover {
  background: transparent;
}
.awave:hover,
.arow.is-playing .awave {
  opacity: 1;
}
.awave i {
  flex: 1;
  min-width: 1px;
  border-radius: 1px;
  background: var(--text-3);
}
.arow.is-playing .awave i {
  background: var(--accent);
}
.adur {
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ameta {
  min-width: 0;
}
.ameta-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--text-3);
  font-size: 11px;
  white-space: nowrap;
}
.aext {
  color: var(--text-2);
  font-weight: var(--fw-semibold);
}
.ameta-dim {
  color: var(--text-3);
}
.abadge {
  padding: 0 4px;
  border: 1px solid var(--border);
  border-radius: 3px;
  color: var(--text-2);
  line-height: 15px;
}
.abadge--master {
  color: var(--accent);
  border-color: var(--accent);
}
.atags {
  display: flex;
  gap: 4px;
  align-items: center;
  margin-top: 5px;
  min-width: 0;
  overflow: hidden;
}
.atag {
  padding: 0;
  color: var(--text-2);
  font-size: 11px;
  white-space: nowrap;
}
.atag:hover {
  color: var(--accent);
  text-decoration: underline;
}
.atag--asset {
  color: var(--accent);
}
.atag--more,
.astatus {
  color: var(--text-3);
  font-size: 11px;
  white-space: nowrap;
}
@media (max-width: 1000px) {
  .arow {
    grid-template-columns: 30px 44px minmax(150px, 1fr) minmax(80px, 0.7fr) 44px 28px;
  }
  .ameta {
    display: none;
  }
}
@media (max-width: 720px) {
  .arow {
    grid-template-columns: 28px 40px minmax(120px, 1fr) 28px;
    gap: 8px;
  }
  .adur {
    display: none;
  }
  .awave {
    display: none;
  }
}
</style>
