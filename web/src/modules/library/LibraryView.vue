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

    <div v-if="view === 'grid'" class="cards">
      <router-link v-for="w in works" :key="w.id" :to="`/work/${w.id}`" class="card">
        <div class="cover" v-if="w.cover_asset_id"><img :src="api.mediaUrl(w.cover_asset_id)" alt="" loading="lazy" /></div>
        <div class="cover" v-else><IconMusic /></div>
        <div class="meta">
          <div class="title">{{ w.title }}</div>
          <div class="sub">{{ w.artist || '未署艺人' }} · {{ w.status || '未分类' }}</div>
          <div class="sub">{{ w.asset_count }} 个资产</div>
        </div>
      </router-link>
    </div>

    <div v-else class="wlist">
      <router-link v-for="w in works" :key="w.id" :to="`/work/${w.id}`" class="wrow">
        <div class="wcover">
          <img v-if="w.cover_asset_id" :src="api.mediaUrl(w.cover_asset_id)" alt="" loading="lazy" />
          <IconMusic v-else />
        </div>
        <div class="wmain">
          <div class="wtitle">{{ w.title }}</div>
          <div class="wsub">{{ w.artist || '未署艺人' }} · {{ w.status || '未分类' }}</div>
        </div>
        <div class="wcount">{{ w.asset_count }} 个资产</div>
        <div class="wdur">{{ fmtDuration(w.total_duration) }}</div>
      </router-link>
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
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { TabsRoot, ToggleGroupItem, ToggleGroupRoot, type AcceptableValue } from 'reka-ui';
import IconMusic from '~icons/ph/music-notes';
import IconGrid from '~icons/ph/squares-four';
import IconList from '~icons/ph/list-dashes';
import { api, type Stats, type WorkRow } from '../../api';
import { fmtDuration } from '../../utils';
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

async function load() {
  works.value = (await api.works({ q: q.value, artist: artistQuery(), status: statusQuery() })).items;
}

onMounted(async () => {
  artists.value = await api.artists();
  stats.value = await api.stats();
  // 状态不再是内置枚举：标签只列「库里已经出现过的值」，由用户自己命名
  statuses.value = (await api.workOptions()).statuses;
  await load();
});
</script>

<style scoped>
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

