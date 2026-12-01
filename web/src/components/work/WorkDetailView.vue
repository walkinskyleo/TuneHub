<template>
  <section v-if="error" class="page" :class="{ 'is-embedded': embedded }">
    <p class="err">{{ error }}</p>
  </section>
  <section v-else-if="loading || !work" class="page" :class="{ 'is-embedded': embedded }">
    <p class="dim">加载中…</p>
  </section>
  <section class="page" :class="{ 'is-embedded': embedded }" v-else>
    <div class="work-head">
      <div class="wh-info">
        <h1>{{ work.title }}</h1>
        <div class="sub">
          {{ work.artist || '未署艺人' }} · {{ work.status || '未分类' }}<template v-if="work.platform"> · {{ work.platform }}</template>
          · {{ work.asset_count }} 资产 · 总时长 {{ fmtDuration(work.total_duration) }}
        </div>
        <button
          v-if="work.folder_path"
          class="work-path"
          :title="`在资源管理器中打开：${work.folder_path}`"
          @click="revealFolder"
        >
          <IconFolder class="path-ico" />{{ work.folder_path }}
        </button>
      </div>
      <div class="wh-actions">
        <button class="ui-btn ui-btn--ghost" @click="toggleEdit">{{ editing ? '取消' : '编辑' }}</button>
        <button
          class="ui-btn ui-btn--ghost"
          :disabled="scanning || editing"
          :title="editing ? '先保存或取消编辑' : '只扫描当前作品目录及所有子目录，更新文件清单与音频属性'"
          @click="rescanWork"
        >
          <IconArrowsClockwise class="scan-ico" :class="{ 'scan-ico--spin': scanning }" />
          {{ scanning ? '重扫中…' : '重扫本作品' }}
        </button>
        <button class="ui-btn ui-btn--primary" @click="playAll" :disabled="!playableAssets.length">▶ 播放全部</button>
      </div>
    </div>

    <p class="saved" v-if="savedTip">{{ savedTip }}</p>

    <WorkTagEditor v-if="work" :work-id="work.id" :tags="work.tags" @updated="onTagsUpdated" />

    <form v-if="editing" class="editor" @submit.prevent="save">
      <label class="fld">
        <span>标题</span>
        <UiInput v-model="form.title" placeholder="作品名" />
      </label>
      <label class="fld">
        <span>艺人</span>
        <UiInput v-model="form.artist" list="opt-artists" placeholder="留空表示未填" />
        <datalist id="opt-artists">
          <option v-for="v in options.artists" :key="v" :value="v" />
        </datalist>
      </label>
      <label class="fld">
        <span>分类</span>
        <UiInput v-model="form.status" list="opt-statuses" placeholder="已发布 / demo / 待混音…" />
        <datalist id="opt-statuses">
          <option v-for="v in options.statuses" :key="v" :value="v" />
        </datalist>
        <span class="fld-tip">默认取自所在文件夹的分类标签，改过之后重扫不会再覆盖</span>
      </label>
      <label class="fld">
        <span>平台</span>
        <UiInput v-model="form.platform" list="opt-platforms" placeholder="网易云 / 汽水 / 抖音…" />
        <datalist id="opt-platforms">
          <option v-for="v in options.platforms" :key="v" :value="v" />
        </datalist>
      </label>
      <div class="fld fld--actions">
        <span></span>
        <div class="row">
          <button class="ui-btn ui-btn--primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</button>
          <span class="tip">改过的字段重新扫描不会被覆盖；留空＝未填。</span>
        </div>
      </div>
      <p class="err" v-if="saveError">{{ saveError }}</p>
    </form>

    <div class="asset-group" v-for="(group, role) in grouped" :key="role">
      <h3>{{ roleLabel(role) }} <span class="count">{{ group.length }}</span></h3>

      <!-- 图片：缩略图卡片，点击弹窗看大图（路径在弹窗里给出，卡片上只留文件名，免得被长路径撑乱） -->
      <div v-if="isImageRole(role)" class="thumbs">
        <div v-for="a in group" :key="a.id" class="thumb">
          <button class="thumb-hit" :title="`查看大图：${fileName(a)}\n${a.path}`" @click="openImage(a)">
            <span class="thumb-img"><img :src="api.thumbUrl(a.id, 384)" :alt="fileName(a)" loading="lazy" decoding="async" /></span>
          </button>
          <span class="thumb-cap">{{ fileName(a) }}</span>
          <span class="thumb-sub">{{ fmtSize(a.size) }} · {{ extLabel(a) }}</span>
        </div>
      </div>

      <!-- 音频 / 视频 / 歌词 / 工程等：一行一条，文件名完整显示，下面一行是磁盘路径（点击定位） -->
      <div v-else>
        <div class="asset-row" v-for="a in group" :key="a.id">
          <button
            v-if="a.role === 'audio'"
            class="play"
            :disabled="!canPlay(a)"
            :title="canPlay(a) ? '播放' : '该扩展名未标记为「可播放」'"
            @click="play(a)"
          >
            ▶
          </button>
          <div class="asset-main">
            <div class="asset-line">
              <router-link v-if="isTextAsset(a)" class="asset-name asset-name--link" :to="`/text?open=${a.id}`">{{ fileName(a) }}</router-link>
              <button
                v-else-if="nameOpensExternally(a)"
                class="asset-name asset-name--btn"
                :title="`用系统默认程序打开：${fileName(a)}`"
                @click="openInApp(a)"
              >{{ fileName(a) }}<IconArrowSquareOut class="name-ico" /></button>
              <span v-else class="asset-name">{{ fileName(a) }}</span>
              <span class="tag" v-if="a.stem">分轨</span>
              <span class="tag" v-if="a.master">母带</span>
              <span class="tag dim" v-if="a.version_tag">{{ a.version_tag }}</span>
            </div>
          </div>
          <span class="asset-meta">{{ fmtSize(a.size) }} · {{ extLabel(a) }}</span>
          <button v-if="canOpenExternally(a)" class="mini-btn" title="用系统默认程序打开" @click="openInApp(a)">
            <IconArrowSquareOut />打开
          </button>
        </div>
      </div>
    </div>

    <UiImagePreview v-model:open="imgOpen" v-model:index="imgIndex" :items="previewItems">
      <template #actions="{ item }">
        <button class="ipp-btn" @click="reveal(item.asset)">在文件夹中显示</button>
        <button class="ipp-btn" @click="openInApp(item.asset)">默认程序打开</button>
      </template>
    </UiImagePreview>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { api, type AssetRow, type TagRef, type WorkOptions, type WorkPatch, type WorkRow } from '../../api';
import { usePlayerStore } from '../../stores/player';
import { pushToast } from '../../stores/toast';
import UiInput from '../ui/UiInput.vue';
import WorkTagEditor from './WorkTagEditor.vue';
import UiImagePreview from '../ui/UiImagePreview.vue';
import type { ImagePreviewItem } from '../ui/image-preview';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconArrowsClockwise from '~icons/ph/arrows-clockwise';
import IconFolder from '~icons/ph/folder';
import { fileName, fmtDuration, fmtSize, roleLabel } from '../../utils';

const player = usePlayerStore();

const props = defineProps<{ workId: number; embedded?: boolean }>();

const work = ref<(WorkRow & { assets: AssetRow[] }) | null>(null);
const loading = ref(false);
const scanning = ref(false);
const error = ref('');
const currentId = computed(() => props.workId);

/* ---------- 文件在系统里的动作：默认程序打开 / 资源管理器定位 ---------- */
function errText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
function extLabel(a: AssetRow) {
  return a.ext.replace('.', '').toUpperCase();
}

// 这些角色有「用默认程序打开」的价值：音频能进 DAW、视频进系统播放器、工程进原宿主
const EXTERNAL_ROLES = new Set(['audio', 'video', 'document', 'project', 'archive', 'other']);
function canOpenExternally(a: AssetRow) {
  return EXTERNAL_ROLES.has(a.role);
}
/** 文件名本身就是「用默认程序打开」的入口；音频有播放键，不抢这个点击 */
function nameOpensExternally(a: AssetRow) {
  return a.role !== 'audio' && canOpenExternally(a);
}
function isTextAsset(a: AssetRow) {
  return a.role === 'lyric' || a.role === 'note';
}

async function reveal(a: AssetRow) {
  try {
    await api.revealAsset(a.id);
    pushToast(`已在资源管理器中定位：${fileName(a)}`, 'success');
  } catch (e) {
    pushToast(errText(e), 'error');
  }
}

async function openInApp(a: AssetRow) {
  try {
    const res = await api.openAsset(a.id);
    if (res.picker) {
      // 系统里没有这个扩展名的默认程序，Windows 会弹「打开方式」，别谎报「已打开」
      pushToast(`系统没有为 ${a.ext || '这个文件'} 设置默认程序，已弹出「打开方式」，选一个程序就行`, 'info');
      return;
    }
    pushToast(`已用系统默认程序打开：${fileName(a)}`, 'success');
  } catch (e) {
    pushToast(errText(e), 'error');
  }
}

async function revealFolder() {
  const p = work.value?.folder_path;
  if (!p) return;
  try {
    await api.revealFolder(p);
    pushToast('已在资源管理器中打开作品文件夹', 'success');
  } catch (e) {
    pushToast(errText(e), 'error');
  }
}

/** 只重扫当前作品目录及下属文件；接口会等队列排空，返回扫描后的完整作品。 */
async function rescanWork() {
  if (scanning.value || editing.value || !Number.isFinite(currentId.value)) return;
  scanning.value = true;
  try {
    const res = await api.rescanWork(currentId.value);
    if (!res.work) {
      pushToast('作品目录已不存在，已从索引移除', 'error');
      work.value = null;
      error.value = '作品目录已不存在';
      return;
    }
    work.value = res.work;
    fillForm();
    const n = res.work.asset_count;
    if (res.errors) pushToast(`重扫完成：${n} 个文件，${res.errors} 个读取错误`, 'error');
    else pushToast(`已重扫本作品：${n} 个文件`, 'success');
  } catch (e) {
    pushToast(errText(e), 'error');
  } finally {
    scanning.value = false;
  }
}

/* ---------- 编辑：艺人 / 分类 / 平台 / 标题 ---------- */
const editing = ref(false);
const saving = ref(false);
const saveError = ref('');
const savedTip = ref('');
const options = ref<WorkOptions>({ artists: [], statuses: [], platforms: [] });
const form = reactive({ title: '', artist: '', status: '', platform: '' });

function onTagsUpdated(tags: TagRef[]) {
  if (work.value) work.value = { ...work.value, tags };
}

function fillForm() {
  const w = work.value;
  form.title = w?.title ?? '';
  form.artist = w?.artist ?? '';
  form.status = w?.status ?? '';
  form.platform = w?.platform ?? '';
}

function toggleEdit() {
  saveError.value = '';
  if (!editing.value) fillForm();
  editing.value = !editing.value;
}

async function save() {
  const w = work.value;
  if (!w) return;
  if (!form.title.trim()) {
    saveError.value = '标题不能为空';
    return;
  }
  saving.value = true;
  saveError.value = '';
  try {
    const patch: WorkPatch = {
      title: form.title.trim(),
      artist: form.artist.trim() || null,
      status: form.status.trim() || null,
      platform: form.platform.trim() || null,
    };
    const res = await api.updateWork(w.id, patch);
    work.value = { ...res.work, assets: w.assets };
    fillForm();
    editing.value = false;
    savedTip.value = '已保存';
    window.setTimeout(() => (savedTip.value = ''), 2000);
    options.value = await api.workOptions();
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : String(e);
  } finally {
    saving.value = false;
  }
}

async function loadWork() {
  loading.value = true;
  error.value = '';
  editing.value = false;
  try {
    work.value = await api.work(currentId.value);
    fillForm();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
    work.value = null;
  } finally {
    loading.value = false;
  }
}

const audioAssets = computed(() => work.value?.assets.filter((a) => a.role === 'audio') ?? []);

// 扩展名字典里 playable=1 的才允许播放；字典没取到时回退为「role=audio 即可播」
const playableExts = ref<Record<string, number>>({});
function canPlay(a: AssetRow) {
  const flag = playableExts.value[a.ext];
  return flag === undefined ? a.role === 'audio' : flag === 1;
}
const playableAssets = computed(() => audioAssets.value.filter((a) => canPlay(a)));

const grouped = computed<Record<string, AssetRow[]>>(() => {
  const g: Record<string, AssetRow[]> = {};
  for (const a of work.value?.assets ?? []) (g[a.role] ||= []).push(a);
  return g;
});

function isImageRole(role: string) {
  return role === 'cover' || role === 'image' || role === 'auth';
}

const images = computed<AssetRow[]>(() => work.value?.assets.filter((a) => isImageRole(a.role)) ?? []);
const imgIndex = ref(-1);
const imgOpen = computed({
  get: () => imgIndex.value >= 0,
  set: (v: boolean) => {
    if (!v) imgIndex.value = -1;
  },
});

type PreviewItem = ImagePreviewItem & { asset: AssetRow };
const previewItems = computed<PreviewItem[]>(() =>
  images.value.map((a) => ({
    src: api.thumbUrl(a.id, 1280),
    alt: fileName(a),
    caption: fileName(a),
    sub: `${fmtSize(a.size)} · ${extLabel(a)}`,
    asset: a,
  })),
);

function openImage(a: AssetRow) {
  const i = images.value.findIndex((x) => x.id === a.id);
  imgIndex.value = i < 0 ? 0 : i;
}

function ctx() {
  return {
    title: work.value?.title,
    artist: work.value?.artist,
    coverAssetId: work.value?.cover_asset_id,
  };
}
function play(a: AssetRow) {
  if (!canPlay(a)) return;
  const list = playableAssets.value;
  const idx = list.findIndex((x) => x.id === a.id);
  player.playQueue(list, idx < 0 ? 0 : idx, ctx());
}
function playAll() {
  if (!playableAssets.value.length) return;
  player.playQueue(playableAssets.value, 0, ctx());
}

onMounted(async () => {
  await loadWork();
  try {
    const ext = await api.extTypes();
    const map: Record<string, number> = {};
    for (const t of ext.items) map[t.ext] = t.playable;
    playableExts.value = map;
  } catch {
    // 字典取不到就按 role 判断
  }
  api.workOptions().then((o) => (options.value = o)).catch(() => {});
});

// 同一个组件实例换作品（上一个/下一个、或列表里点另一首）不会重新挂载 → 跟着 id 重新取数
watch(currentId, (id) => {
  if (Number.isFinite(id)) void loadWork();
});
</script>

<style scoped>
/* 被文件夹页内嵌时，外层已经提供页面留白，这里不再重复 */
.page.is-embedded { padding: 0; gap: 0; }
.work-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wh-info { flex: 1 1 320px; min-width: 0; }
.wh-info h1 { margin: 0 0 4px; }
.wh-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; }
.scan-ico { width: 14px; height: 14px; }
.scan-ico--spin { animation: scan-spin 0.9s linear infinite; }
@keyframes scan-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .scan-ico--spin { animation: none; }
}

/* ---------- 编辑面板 ---------- */
.saved { margin: 8px 0 0; color: var(--success, #2fa36b); font-size: var(--fs-xs); }
.err { color: var(--danger, #d64545); font-size: var(--fs-xs); margin: 6px 0 0; }
.editor {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px 16px;
  margin: 12px 0 4px;
  padding: 14px 16px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--r-md, 10px);
}
.fld { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.fld > span { font-size: var(--fs-xs); color: var(--text-3); }
.fld > .fld-tip { color: var(--text-3); opacity: 0.8; line-height: 1.5; }
.fld--actions { grid-column: 1 / -1; }
.fld--actions .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.fld--actions .tip { font-size: var(--fs-xs); color: var(--text-3); }

/* ---------- 图片缩略图卡片 ---------- */
.thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 148px)); gap: 12px; }
.thumb {
  width: 100%;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--surface-2);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
}
.thumb:hover { border-color: var(--accent); transform: translateY(-2px); box-shadow: var(--shadow-md); }
.thumb:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.thumb-img { display: block; aspect-ratio: 1; background: var(--surface-3); }
.thumb-img img { display: block; width: 100%; height: 100%; object-fit: cover; }
.thumb-hit { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; }
/* 文件名完整显示：卡片窄，允许换行而不是省略号；min-height 让一行/两行的卡片底边对齐 */
.thumb-cap {
  display: block;
  min-height: 2.9em;
  padding: 6px 8px 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--text);
  overflow-wrap: anywhere;
}
.thumb-sub { display: block; padding: 1px 8px 7px; font-size: 11px; color: var(--text-3); }

/* ---------- 本地路径 / 系统打开 ---------- */
.work-path {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  margin-top: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-xs);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.work-path:hover { color: var(--accent); text-decoration: underline; }
.work-path { text-decoration: underline dotted var(--border); text-underline-offset: 3px; }
.path-ico { flex: none; width: 12px; height: 12px; margin-top: 1px; opacity: 0.75; }

.asset-row { align-items: flex-start; }
.asset-main { flex: 1; min-width: 0; }
.asset-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; }
/* 覆盖全局 .asset-name 的单行省略：作品页要求文件名完整可见 */
.asset-line .asset-name {
  flex: 0 1 auto;
  min-width: 0;
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: anywhere;
}
.asset-name--link { color: var(--accent); cursor: pointer; }
.asset-name--btn {
  appearance: none;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.asset-name--btn:hover { color: var(--accent); text-decoration: underline; }
.name-ico { width: 12px; height: 12px; margin-left: 5px; vertical-align: -1px; opacity: 0.55; }

.asset-meta { flex: none; padding-top: 1px; color: var(--text-3); font-size: 12px; white-space: nowrap; }
.mini-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  appearance: none;
  margin-top: 1px;
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1;
  cursor: pointer;
}
.mini-btn > svg { width: 12px; height: 12px; }
.mini-btn:hover { border-color: var(--accent); color: var(--accent); }
</style>

