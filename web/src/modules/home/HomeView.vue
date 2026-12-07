<template>
  <section class="page">
    <PageHeader :meta="overview" />

    <ScrollArea class="page-body">
      <div class="home-body">
        <HomeOnboarding
          v-if="onboardingMode"
          :mode="onboardingMode"
          :roots="roots"
          :scanning="scanning"
          :scan-error="scanError"
          :last-scan="lastScan"
          @pick="openPicker"
          @rescan="rescan"
          @open-folders="openFolders"
          @open-works="openWorks"
        />

        <template v-else>
          <section class="home-sec">
            <header class="home-sec-head">
              <h2 class="home-sec-title">最近编辑</h2>
              <router-link class="home-more" to="/works">全部作品<IconArrowRight /></router-link>
            </header>

            <p v-if="loading" class="home-hint">读取中…</p>
            <UiEmpty v-else-if="!works.length">
              <template #icon><IconMusic class="ui-empty-ico" /></template>
              <span>
                还没有作品，去
                <router-link to="/folders" class="link">「文件夹」</router-link>
                把歌所在的目录标成「作品」再扫描
              </span>
            </UiEmpty>
            <div v-else class="home-cards">
              <router-link v-for="w in works" :key="w.id" :to="`/work/${w.id}`" class="card">
                <div class="cover">
                  <img
                    v-if="w.cover_asset_id"
                    :src="api.thumbUrl(w.cover_asset_id, 384)"
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  <IconMusic v-else />
                </div>
                <div class="meta">
                  <div class="title">{{ w.title }}</div>
                  <div class="sub">{{ w.artist || '未署艺人' }}</div>
                </div>
              </router-link>
            </div>
          </section>

          <section class="home-sec">
            <header class="home-sec-head">
              <h2 class="home-sec-title">最近音频</h2>
              <router-link class="home-more" to="/audio">全部音频<IconArrowRight /></router-link>
            </header>

            <p v-if="!audio.length" class="home-hint">{{ loading ? '读取中…' : '还没有音频' }}</p>
            <ul v-else class="home-audio">
              <li v-for="a in audio" :key="a.id" class="ha-row">
                <button
                  type="button"
                  class="play"
                  :aria-label="playing(a.id) ? '暂停' : '播放'"
                  :title="playing(a.id) ? '暂停' : '播放'"
                  @click="toggleAsset(a)"
                >
                  <IconPause v-if="playing(a.id)" />
                  <IconPlay v-else />
                </button>
                <div class="ha-main">
                  <div class="ha-name" :title="audioName(a)">{{ audioName(a) }}</div>
                  <div class="ha-sub">{{ subOf(a) }}</div>
                </div>
                <span class="ha-dur">{{ fmtDuration(a.duration) }}</span>
              </li>
            </ul>
          </section>
        </template>
      </div>
    </ScrollArea>

    <PathPicker v-model:open="pickerOpen" anywhere @pick="onPick" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import IconArrowRight from '~icons/ph/arrow-right';
import IconMusic from '~icons/ph/music-notes';
import IconPlay from '~icons/ph/play';
import IconPause from '~icons/ph/pause';
import { api, type AudioListItem, type HierarchyInfo, type ScanResult, type Stats, type WorkRow } from '../../api';
import { audioName, fmtDuration } from '../../utils';
import { isPlaying, toggleAsset, errorText } from '../../control';
import PageHeader from '../../components/layout/PageHeader.vue';
import PathPicker from '../../components/PathPicker.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import { useBlockingStore } from '../../stores/blocking';
import { pushToast } from '../../stores/toast';
import { trackScanProgress } from '../../composables/scanProgress';
import HomeOnboarding from './HomeOnboarding.vue';

/** 每块最多显示几条：主页只做“最近”，完整的在各自页面里 */
const RECENT_WORKS = 6;
const RECENT_AUDIO = 6;

const router = useRouter();
const blocking = useBlockingStore();
const works = ref<WorkRow[]>([]);
const audio = ref<AudioListItem[]>([]);
const stats = ref<Stats | null>(null);
const hierarchy = ref<HierarchyInfo | null>(null);
const statsKnown = ref(false);
const rootsKnown = ref(false);
const pickerOpen = ref(false);
const scanning = ref(false);
const scanError = ref('');
const lastScan = ref<ScanResult | null>(null);
const loading = ref(true);
let loaded = false;

const roots = computed(() => hierarchy.value?.roots.map((r) => r.path) ?? []);
/** 首启态由资料库状态推导，不写本地标记；删光资料库后会自然回来。 */
const onboardingMode = computed<'first-run' | 'no-works' | null>(() => {
  if (!rootsKnown.value) return null;
  if (!roots.value.length) return 'first-run';
  if (statsKnown.value && (stats.value?.works ?? 0) === 0) return 'no-works';
  return null;
});

/** 页头的一行概览；首启时不说空统计 */
const overview = computed(() => {
  if (onboardingMode.value === 'first-run') return '首次使用';
  if (onboardingMode.value === 'no-works') return `${roots.value.length} 个资料库 · 还没有作品`;
  const s = stats.value;
  if (!s) return '';
  return `${s.works} 作品 · ${s.assets} 资产 · ${s.artists} 艺人 · ${s.textAssets} 文本`;
});

const playing = (id: number) => isPlaying(id);

function subOf(a: AudioListItem): string {
  const parts = [a.work_title, a.artist].filter((s): s is string => Boolean(s));
  return parts.length ? parts.join(' · ') : '未归属作品';
}

function norm(p: string): string {
  return (p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function samePath(a: string, b: string): boolean {
  return norm(a) === norm(b);
}

/** 三份数据并行取；任一份失败就留空，不影响其它区块 */
async function load() {
  const [w, a, s, h] = await Promise.allSettled([
    api.works({ sort: 'updated', dir: 'desc', limit: RECENT_WORKS }),
    api.audio({ sort: 'updated', dir: 'desc', limit: RECENT_AUDIO }),
    api.stats(),
    api.hierarchy(),
  ]);
  if (w.status === 'fulfilled') works.value = w.value.items;
  if (a.status === 'fulfilled') audio.value = a.value.items;
  if (s.status === 'fulfilled') {
    stats.value = s.value;
    statsKnown.value = true;
  }
  if (h.status === 'fulfilled') {
    hierarchy.value = h.value;
    rootsKnown.value = true;
  } else if (!hierarchy.value) {
    // 取不到状态时不要误判成首次启动，回退到普通主页空态
    rootsKnown.value = false;
  }
  loading.value = false;
  loaded = true;
}

function openPicker() {
  if (!scanning.value) pickerOpen.value = true;
}

function onPick(path: string) {
  pickerOpen.value = false;
  if (roots.value.some((r) => samePath(r, path))) {
    pushToast('这个目录已经是资料库了', 'info');
    return;
  }
  void addRoot(path);
}

/** 添加第一个资料库：登记 → 增量扫描 → 刷新主页状态 */
async function addRoot(path: string) {
  if (scanning.value) return;
  scanning.value = true;
  scanError.value = '';
  const stop = trackScanProgress();
  try {
    await blocking.run(
      { label: '正在添加资料库并扫描…', detail: '只读扫描，不会移动、改名或删除文件' },
      async () => {
        await api.tag([{ path, level: 'root' }]);
        lastScan.value = await api.scan('incremental');
        await load();
      },
    );
    if (lastScan.value && lastScan.value.works === 0 && lastScan.value.files === 0) {
      pushToast('目录已添加，但没有找到可索引文件', 'info');
    }
  } catch (e) {
    scanError.value = errorText(e);
    await load();
    pushToast(`扫描失败：${scanError.value}`, 'error');
  } finally {
    stop();
    scanning.value = false;
  }
}

async function rescan() {
  if (scanning.value || !roots.value.length) return;
  scanning.value = true;
  scanError.value = '';
  const stop = trackScanProgress();
  try {
    await blocking.run(
      { label: '正在重新扫描资料库…', detail: '只读扫描，不会移动、改名或删除文件' },
      async () => {
        lastScan.value = await api.scan('incremental');
        await load();
      },
    );
  } catch (e) {
    scanError.value = errorText(e);
    await load();
    pushToast(`扫描失败：${scanError.value}`, 'error');
  } finally {
    stop();
    scanning.value = false;
  }
}

function openFolders() {
  void router.push('/folders');
}

function openWorks() {
  void router.push('/works');
}

/* 主页被 KeepAlive 缓存：首次挂载取一次，之后每次切回来重新取，免得编辑完还是旧样子 */
onMounted(() => void load());
onActivated(() => {
  if (loaded) void load();
});
</script>

<style scoped>
.home-body {
  display: flex;
  flex-direction: column;
  gap: 30px;
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
.home-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.home-sec-title {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.01em;
}
.home-more {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  text-decoration: none;
  transition: color 0.15s;
}
.home-more svg {
  width: 12px;
  height: 12px;
}
.home-more:hover {
  color: var(--accent);
}
.home-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 16px 14px;
}
.home-hint {
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-sm);
}
/* 音频行按两列排：宽屏时不会拉成一条细长的空行 */
.home-audio {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 2px 24px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ha-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 8px;
  border-radius: var(--r-md);
}
.ha-row:hover {
  background: var(--surface);
}
.ha-main {
  flex: 1;
  min-width: 0;
}
.ha-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-sm);
}
.ha-sub {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.ha-dur {
  flex: none;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}
</style>
