<template>
  <section v-if="error" class="page work-page is-state" :class="{ 'is-embedded': embedded }">
    <div class="state">
      <IconWarningCircle class="state-ico" />
      <p class="state-t">打不开这个作品</p>
      <p class="state-d">{{ error }}</p>
      <UiButton size="sm" variant="ghost" @click="loadWork">重试</UiButton>
    </div>
  </section>

  <section v-else-if="!work" class="page work-page is-state" :class="{ 'is-embedded': embedded }">
    <div class="state">
      <span class="state-spin" aria-hidden="true"></span>
      <p class="state-t">加载中…</p>
    </div>
  </section>

  <section v-else class="page work-page" :class="{ 'is-embedded': embedded }">
    <!-- 顶部：封面 + 作品信息 + 主要操作。窄栏里自动换行，不另写一套布局 -->
    <WorkDetailHeader
      :work="work"
      :cover-asset="coverAsset"
      :cover-src="coverSrc"
      :cover-title="coverTitle"
      :cover-error="coverError"
      :cover-initial="coverInitial"
      :audio-count="audioAssets.length"
      :total-size="totalSize"
      :playable-count="playableAssets.length"
      :scanning="scanning"
      :editing="editing"
      @open-cover="openCover"
      @cover-error="coverError = true"
      @reveal-folder="revealFolder"
      @play-all="playAll"
      @toggle-edit="toggleEdit"
      @rescan="rescanWork"
      @tags-updated="onTagsUpdated"
    />

    <!-- 编辑：紧贴信息区，保存 / 取消就在手上的位置 -->
    <WorkEditForm
      v-if="editing"
      v-model:title="form.title"
      v-model:artist="form.artist"
      :artists="options.artists"
      :saving="saving"
      :error="saveError"
      @cancel="toggleEdit"
      @submit="save"
    />

    <!-- 素材：一张卡里按角色分组，顶部按类型筛选 -->
    <WorkAssetList
      :work-id="work.id"
      :assets="work.assets"
      :asset-count="work.asset_count"
      :cover-asset-id="work.cover_asset_id"
      :tags="work.tags"
      :tag-data="tagData"
      :scanning="scanning"
      :can-play="canPlay"
      :is-current-playing="isCurrentPlaying"
      @open-image="openImage"
      @open-text="openText"
      @play-video="playVideo"
      @toggle-audio="toggleAudio"
      @add-to-list="addToList"
      @open-in-app="openInApp"
      @asset-tags-updated="onAssetTagsUpdated"
      @rescan="rescanWork"
    />

    <UiTextViewer
      v-model:open="textOpen"
      :title="textAsset ? fileName(textAsset) : ''"
      :subtitle="textSubtitle"
      :path="textAsset?.path ?? ''"
      :content="textAsset?.text_content ?? ''"
    >
      <template #actions>
        <router-link
          v-if="textAsset"
          class="ui-btn ui-btn--sm"
          :to="`/text?open=${textAsset.id}`"
          @click="textAsset = null"
        >
          <IconNotebook />在文本库打开
        </router-link>
      </template>
    </UiTextViewer>
  </section>
</template>

<script setup lang="ts">
import { computed, onDeactivated, onMounted, reactive, ref, watch } from 'vue';
import { api, type AssetRow, type TagRef, type TagsData, type WorkOptions, type WorkPatch, type WorkRow } from '../../api';
import { pushToast } from '../../stores/toast';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import {
  addToQueue,
  closeImages,
  closeVideo,
  isPlaying,
  openImages,
  openVideo,
  openWithDefaultApp,
  playAsset,
  playList,
  reveal as revealTarget,
  revealFolder as revealFolderInExplorer,
  toggleAsset,
} from '../../control';
import type { OverlayImage } from '../../types/media';
import { markWorkPatched } from '../../modules/library/nav';
import WorkAssetList from './WorkAssetList.vue';
import WorkDetailHeader from './WorkDetailHeader.vue';
import WorkEditForm from './WorkEditForm.vue';
import { extLabel, isImageRole } from './assetDisplay';
import UiButton from '../ui/UiButton.vue';
import UiTextViewer from '../ui/UiTextViewer.vue';
import IconNotebook from '~icons/ph/notebook';
import IconWarningCircle from '~icons/ph/warning-circle';
import { fileName, fmtSize, roleLabel } from '../../utils';

const props = defineProps<{ workId: number; embedded?: boolean }>();

const work = ref<(WorkRow & { assets: AssetRow[] }) | null>(null);
const tagData = ref<TagsData>({ classifications: [], groups: [], tags: [] });
const meta = useLibraryMetaStore();
const loading = ref(false);
const scanning = ref(false);
const error = ref('');
const currentId = computed(() => props.workId);

/* ---------- 文件在系统里的动作：默认程序打开 / 资源管理器定位 ---------- */
function errText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

async function reveal(a: AssetRow) {
  await revealTarget({ path: a.path, assetId: a.id });
}

async function openInApp(a: AssetRow) {
  await openWithDefaultApp(a.id, a.ext);
}

async function revealFolder() {
  const p = work.value?.folder_path;
  if (!p) return;
  await revealFolderInExplorer(p);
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
    markWorkPatched(work.value);
    coverError.value = false;
    textAsset.value = null;
    closeVideo();
    closeImages();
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

/* ---------- 编辑：艺人 / 分类 / 标题 ---------- */
const editing = ref(false);
const saving = ref(false);
const saveError = ref('');
const options = ref<WorkOptions>({ artists: [] });
const form = reactive({ title: '', artist: '' });

function onTagsUpdated(tags: TagRef[]) {
  if (!work.value) return;
  work.value = { ...work.value, tags };
  markWorkPatched(work.value);
}

function onAssetTagsUpdated(a: AssetRow, tags: TagRef[]) {
  a.tags = tags;
}

async function loadAssetTagData() {
  try {
    tagData.value = await meta.ensureTags();
  } catch {
    /* 标签数据失败不影响素材列表 */
  }
}

function fillForm() {
  const w = work.value;
  form.title = w?.title ?? '';
  form.artist = w?.artist ?? '';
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
    };
    const res = await api.updateWork(w.id, patch);
    work.value = { ...res.work, assets: w.assets };
    markWorkPatched(work.value);
    fillForm();
    editing.value = false;
    pushToast('已保存', 'success');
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
  coverError.value = false;
  textAsset.value = null;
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

/** 作品总占用：统计口径与列表页的「素材数」一致，按文件大小累加。 */
const totalSize = computed(() => (work.value?.assets ?? []).reduce((n, a) => n + (a.size || 0), 0));

const images = computed<AssetRow[]>(() => work.value?.assets.filter((a) => isImageRole(a.role)) ?? []);

/** 预览项：图片地址 + 本页才有的三个动作，浮层由 App 统一渲染 */
function previewItems(): OverlayImage[] {
  return images.value.map((a) => ({
    src: api.thumbUrl(a.id, 1280),
    alt: fileName(a),
    caption: fileName(a),
    sub: `${fmtSize(a.size)} · ${extLabel(a)}`,
    actions: [
      {
        label: a.id === work.value?.cover_asset_id ? '当前封面' : '设为封面',
        disabled: a.id === work.value?.cover_asset_id || settingCover.value,
        run: () => void setCover(a),
      },
      { label: '在文件夹中显示', run: () => void reveal(a) },
      { label: '默认程序打开', run: () => void openInApp(a) },
    ],
  }));
}

/* ---------- 文本预览：点击歌词 / 笔记时在弹窗里看正文，不离开详情页 ---------- */
const textAsset = ref<AssetRow | null>(null);
const textOpen = computed({
  get: () => textAsset.value !== null,
  set: (v: boolean) => {
    if (!v) textAsset.value = null;
  },
});
const textSubtitle = computed(() => {
  const a = textAsset.value;
  if (!a) return '';
  return [work.value?.title, roleLabel(a.role), fmtSize(a.size)].filter(Boolean).join(' · ');
});
function openText(a: AssetRow) {
  textAsset.value = a;
}

/* ---------- 视频播放：交给 App 级浮层，这里只负责「打开哪一条」 ---------- */
function playVideo(a: AssetRow) {
  if (a.role !== 'video') return;
  openVideo(a, [work.value?.title, '视频', fmtSize(a.size)].filter(Boolean).join(' · '));
}

/* ---------- 封面：取作品封面，没有就退到第一张图，再没有就用标题首字 ---------- */
const coverError = ref(false);
const coverAsset = computed<AssetRow | null>(() => {
  const list = images.value;
  if (!list.length) return null;
  const id = work.value?.cover_asset_id;
  return (id != null ? list.find((a) => a.id === id) : undefined) ?? list[0];
});
const coverSrc = computed(() => (coverAsset.value ? api.thumbUrl(coverAsset.value.id, 384) : ''));
const coverTitle = computed(() =>
  coverAsset.value ? `查看 / 更换封面：${fileName(coverAsset.value)}` : '',
);
const coverInitial = computed(() => {
  const chars = Array.from((work.value?.title || '?').trim());
  return (chars[0] ?? '?').toUpperCase();
});
function openCover() {
  if (coverAsset.value) openImage(coverAsset.value);
}

/** 在图片预览里把当前图片设为封面；选择按相对路径持久化，重扫后仍然有效 */
const settingCover = ref(false);
async function setCover(a: AssetRow) {
  const w = work.value;
  if (!w || settingCover.value || a.id === w.cover_asset_id) return;
  settingCover.value = true;
  try {
    const res = await api.setWorkCover(w.id, a.id);
    work.value = { ...w, cover_asset_id: res.work.cover_asset_id, updated_at: res.work.updated_at };
    markWorkPatched(work.value);
    // 旧封面加载失败留下的标记要清掉，否则新封面仍显示首字占位
    coverError.value = false;
    // 关掉预览回到详情页：能立刻看到新封面，轻提示也不会被弹层遮住
    closeImages();
    pushToast(`已将「${fileName(a)}」设为封面`, 'success');
  } catch (e) {
    closeImages();
    pushToast(errText(e), 'error');
  } finally {
    settingCover.value = false;
  }
}

function openImage(a: AssetRow) {
  const i = images.value.findIndex((x) => x.id === a.id);
  openImages(previewItems(), i < 0 ? 0 : i);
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
  playAsset(a, ctx());
}
function isCurrentPlaying(a: AssetRow) {
  return isPlaying(a.id);
}
/** 当前曲的行内播放键 = 暂停；其他曲/已暂停 = 播放。 */
function toggleAudio(a: AssetRow) {
  if (!canPlay(a)) return;
  toggleAsset(a, ctx());
}
function playAll() {
  if (!playableAssets.value.length) return;
  playList(playableAssets.value, ctx());
}
/** 只加入播放列表，不打断当前播放 */
function addToList(a: AssetRow) {
  if (!canPlay(a)) return;
  addToQueue(a, ctx());
}

onMounted(async () => {
  await loadWork();
  void loadAssetTagData();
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

// 详情页被 KeepAlive 缓存：离开页面时收起文本 / 视频 / 图片浮层，回来不残留
onDeactivated(() => {
  textAsset.value = null;
  closeVideo();
  closeImages();
});

// 同一个组件实例换作品（上一个/下一个、或列表里点另一首）不会重新挂载 → 跟着 id 重新取数
watch(currentId, (id) => {
  if (Number.isFinite(id)) void loadWork();
});
</script>

<style scoped>
/* 页面骨架。容器查询让「整页」和「文件夹页右侧窄栏」共用一套布局，不写两套媒体查询。 */
.work-page {
  --work-max: 1120px;
  container-type: inline-size;
  height: auto;
  min-height: 100%;
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
  gap: 20px;
}
/* 被文件夹页内嵌时，外层已经提供页面留白，这里不再重复 */
.page.is-embedded {
  padding: 0;
  min-height: 0;
}

/* ---------- 加载 / 错误 ---------- */
.work-page.is-state {
  min-height: 280px;
  align-items: center;
  justify-content: center;
}
.state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 40px 20px;
  text-align: center;
}
.state-ico {
  width: 30px;
  height: 30px;
  margin-bottom: 4px;
  color: var(--text-3);
}
.state-spin {
  width: 26px;
  height: 26px;
  margin-bottom: 6px;
  border: 2px solid color-mix(in srgb, var(--accent) 22%, transparent);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: work-spin 0.8s linear infinite;
}
@keyframes work-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .state-spin { animation-duration: 2.4s; }
}
.state-t {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
}
.state-d {
  margin: 0;
  max-width: 420px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
</style>
