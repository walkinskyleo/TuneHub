<template>
  <section class="assets" aria-labelledby="assets-title">
    <header class="assets-head">
      <h2 id="assets-title" class="assets-title">资产 <span class="assets-n">{{ assetCount }}</span></h2>
      <span class="assets-tag-hint">作品标签自动继承；行内可加资产标签</span>
      <TabsRoot v-if="groups.length > 1" v-model="roleFilter" class="assets-tabs">
        <UiTabsList aria-label="按类型筛选资产">
          <UiTabsTrigger value="all">全部</UiTabsTrigger>
          <UiTabsTrigger v-for="g in groups" :key="g.role" :value="g.role">
            {{ roleLabel(g.role) }}<span class="tab-n">{{ g.items.length }}</span>
          </UiTabsTrigger>
        </UiTabsList>
      </TabsRoot>
    </header>

    <div v-if="!assets.length" class="assets-empty">
      <IconFolderOpen class="assets-empty-ico" />
      <p class="assets-empty-t">这个作品目录里还没有索引到资产</p>
      <UiButton size="sm" variant="ghost" :disabled="scanning" @click="rescan">重扫本作品</UiButton>
    </div>

    <div v-else class="sections">
      <section v-for="g in visibleGroups" :key="g.role" class="sec">
        <div class="sec-head">
          <h3 class="sec-name">{{ roleLabel(g.role) }}</h3>
          <span class="sec-n">{{ g.items.length }}</span>
        </div>

        <!-- 图片：缩略图卡片，点击看大图 -->
        <div v-if="isImageRole(g.role)" class="thumbs">
          <button
            v-for="a in g.items"
            :key="a.id"
            type="button"
            class="thumb"
            :aria-label="`查看大图：${fileName(a)}`"
            :title="`查看大图：${fileName(a)}\n${a.path}`"
            @click="openImage(a)"
          >
            <span class="thumb-img">
              <img :src="api.thumbUrl(a.id, 384)" alt="" loading="lazy" decoding="async" />
              <span v-if="a.id === coverAssetId" class="thumb-badge">封面</span>
            </span>
            <span class="thumb-cap">{{ fileName(a) }}</span>
            <span class="thumb-sub">{{ fmtSize(a.size) }} · {{ extLabel(a) }}</span>
          </button>
        </div>

        <!-- 音频 / 视频 / 歌词 / 工程等：一行一条，右侧留给时长、大小与操作 -->
        <div v-else class="rows">
          <div v-for="a in g.items" :key="a.id" class="row" :class="{ 'row--dur': a.role === 'audio' && a.duration }">
            <button
              v-if="a.role === 'audio'"
              type="button"
              class="row-play"
              :disabled="!canPlay(a)"
              :aria-label="isCurrentPlaying(a) ? '暂停' : canPlay(a) ? `播放 ${fileName(a)}` : '该扩展名未标记为可播放'"
              :title="isCurrentPlaying(a) ? '暂停' : canPlay(a) ? '播放' : '该扩展名未标记为「可播放」'"
              @click="toggleAudio(a)"
            >
              <IconPause v-if="isCurrentPlaying(a)" />
              <IconPlayFill v-else />
            </button>
            <button
              v-else-if="a.role === 'video'"
              type="button"
              class="row-play"
              :aria-label="`播放视频 ${fileName(a)}`"
              title="在应用内播放视频"
              @click="playVideo(a)"
            >
              <IconPlayFill />
            </button>
            <span v-else class="row-ico" aria-hidden="true"><component :is="roleIcon(a.role)" /></span>

            <div class="row-main">
              <div class="row-line">
                <button
                  v-if="isTextAsset(a)"
                  type="button"
                  class="row-name is-link is-btn"
                  :title="`查看内容：${fileName(a)}`"
                  @click="openText(a)"
                >{{ fileName(a) }}</button>
                <button
                  v-else-if="nameOpensExternally(a)"
                  type="button"
                  class="row-name is-btn"
                  :title="`用系统默认程序打开：${fileName(a)}`"
                  @click="openInApp(a)"
                >{{ fileName(a) }}</button>
                <span v-else class="row-name">{{ fileName(a) }}</span>
                <span v-if="a.stem" class="chip">分轨</span>
                <span v-if="a.master" class="chip">母带</span>
                <span v-if="a.version_tag" class="chip chip--soft">{{ a.version_tag }}</span>
              </div>
              <div v-if="rowSub(a)" class="row-sub" :title="rowSub(a)">{{ rowSub(a) }}</div>
              <AssetTagEditor
                class="row-tags"
                :path="a.path"
                :tags="a.tags ?? []"
                :inherited="tags"
                :groups="tagData.groups"
                :classifications="tagData.classifications"
                :options="tagData.tags"
                @updated="(updated) => onAssetTagsUpdated(a, updated)"
              />
            </div>

            <span v-if="a.role === 'audio' && a.duration" class="row-dur">{{ fmtDuration(a.duration) }}</span>
            <span class="row-meta">{{ fmtSize(a.size) }}<span class="row-ext">{{ extLabel(a) }}</span></span>

            <div class="row-acts">
              <router-link
                v-if="isTextAsset(a)"
                class="ui-icon-btn ui-icon-btn--ghost ui-icon-btn--sm"
                :to="`/text?open=${a.id}`"
                :aria-label="`在文本库打开：${fileName(a)}`"
                :title="`在文本库打开：${fileName(a)}`"
              >
                <IconNotebook />
              </router-link>
              <UiIconButton
                v-if="a.role === 'audio'"
                label="加入播放列表（不切换当前播放）"
                size="sm"
                ghost
                :disabled="!canPlay(a)"
                @click="addToList(a)"
              >
                <IconListPlus />
              </UiIconButton>
              <UiIconButton
                v-if="canOpenExternally(a)"
                label="用系统默认程序打开"
                size="sm"
                ghost
                @click="openInApp(a)"
              >
                <IconArrowSquareOut />
              </UiIconButton>
            </div>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue';
import { TabsRoot } from 'reka-ui';
import { api, type AssetRow, type TagRef, type TagsData } from '../../api';
import { fileName, fmtDuration, fmtSize, roleLabel } from '../../utils';
import AssetTagEditor from '../asset/AssetTagEditor.vue';
import UiButton from '../ui/UiButton.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import UiTabsList from '../ui/UiTabsList.vue';
import UiTabsTrigger from '../ui/UiTabsTrigger.vue';
import { canOpenExternally, extLabel, isImageRole, isTextAsset, nameOpensExternally, rowSub } from './assetDisplay';
import IconArchive from '~icons/ph/archive';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconFile from '~icons/ph/file';
import IconFileCode from '~icons/ph/file-code';
import IconFileText from '~icons/ph/file-text';
import IconFilmStrip from '~icons/ph/film-strip';
import IconFolderOpen from '~icons/ph/folder-open';
import IconImage from '~icons/ph/image';
import IconListPlus from '~icons/ph/list-plus';
import IconNotebook from '~icons/ph/notebook';
import IconPause from '~icons/ph/pause';
import IconPlayFill from '~icons/ph/play-fill';
import IconWaveform from '~icons/ph/waveform';

/**
 * 资产列表：按角色分组的缩略图 / 行列表、角色筛选与逐资产操作。
 *
 * 数据（assets / tagData / 作品标签）与两个播放态判定由详情页传入；
 * 打开预览、打开文本库、播放 / 加入队列、默认程序打开、资产标签更新都以事件抛回，
 * 保证请求、播放器与预览开关仍只在页面里发生。
 */
const props = defineProps<{
  workId: number;
  assets: AssetRow[];
  assetCount: number;
  coverAssetId: number | null;
  tags: TagRef[];
  tagData: TagsData;
  scanning: boolean;
  /** 扩展名字典允许播放 + 角色兜底，判定留在页面，避免两处各写一套 */
  canPlay: (a: AssetRow) => boolean;
  /** 当前正在播放的资产，状态来自播放器 store */
  isCurrentPlaying: (a: AssetRow) => boolean;
}>();

const emit = defineEmits<{
  'open-image': [a: AssetRow];
  'open-text': [a: AssetRow];
  'play-video': [a: AssetRow];
  'toggle-audio': [a: AssetRow];
  'add-to-list': [a: AssetRow];
  'open-in-app': [a: AssetRow];
  'asset-tags-updated': [a: AssetRow, tags: TagRef[]];
  rescan: [];
}>();

/** 音乐作品的常见角色顺序：音频最靠前，其余按「看得到的东西」往后排。 */
const ROLE_ORDER = ['audio', 'lyric', 'note', 'cover', 'image', 'auth', 'document', 'project', 'video', 'archive', 'other'];

const groups = computed(() => {
  const map: Record<string, AssetRow[]> = {};
  for (const a of props.assets) (map[a.role] ||= []).push(a);
  return Object.keys(map)
    .sort((x, y) => {
      const ix = ROLE_ORDER.indexOf(x);
      const iy = ROLE_ORDER.indexOf(y);
      return (ix < 0 ? ROLE_ORDER.length : ix) - (iy < 0 ? ROLE_ORDER.length : iy);
    })
    .map((role) => ({ role, items: map[role] }));
});

/** 素材类型筛选：切作品时回到「全部」，避免停在一个新作品没有的角色上。 */
const roleFilter = ref('all');
const visibleGroups = computed(() =>
  roleFilter.value === 'all' ? groups.value : groups.value.filter((g) => g.role === roleFilter.value),
);
watch(groups, (list) => {
  if (roleFilter.value !== 'all' && !list.some((g) => g.role === roleFilter.value)) roleFilter.value = 'all';
});
// 详情页复用同一个实例换作品（上一个/下一个）：筛选跟着回到「全部」
watch(
  () => props.workId,
  () => {
    roleFilter.value = 'all';
  },
);

/** 文件类型图标：非音频行用图标补上「这是什么」，比只看扩展名快。 */
const ROLE_ICON: Record<string, Component> = {
  audio: IconWaveform,
  lyric: IconFileText,
  note: IconFileText,
  cover: IconImage,
  auth: IconImage,
  image: IconImage,
  document: IconFileText,
  project: IconFileCode,
  video: IconFilmStrip,
  archive: IconArchive,
  other: IconFile,
};
function roleIcon(role: string): Component {
  return ROLE_ICON[role] ?? IconFile;
}

function openImage(a: AssetRow) {
  emit('open-image', a);
}
function openText(a: AssetRow) {
  emit('open-text', a);
}
function playVideo(a: AssetRow) {
  emit('play-video', a);
}
function toggleAudio(a: AssetRow) {
  emit('toggle-audio', a);
}
function addToList(a: AssetRow) {
  emit('add-to-list', a);
}
function openInApp(a: AssetRow) {
  emit('open-in-app', a);
}
function onAssetTagsUpdated(a: AssetRow, updated: TagRef[]) {
  emit('asset-tags-updated', a, updated);
}
function rescan() {
  emit('rescan');
}
</script>

<style scoped>
/* ---------- 素材卡 ---------- */
.assets {
  box-sizing: border-box;
  width: 100%;
  max-width: var(--work-max);
  margin-inline: auto;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--elev-1);
}
.assets-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}
.assets-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
.assets-tag-hint {
  color: var(--text-3);
  font-size: 11px;
}
.assets-n {
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.assets-tabs {
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
}
.assets-tabs :deep(.ui-tabs-list) {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.assets-tabs :deep(.ui-tabs-trigger) { flex: none; }
.tab-n {
  margin-left: 4px;
  color: var(--text-3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.sections {
  display: flex;
  flex-direction: column;
}
.sec { padding: 14px 16px; }
.sec-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.sec-head::after {
  content: '';
  flex: 1;
  height: 1px;
  margin-left: 4px;
  background: var(--border);
}
.sec-name {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.sec-n {
  color: var(--text-3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

/* ---------- 缩略图 ---------- */
.thumbs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 12px 10px;
}
.thumb {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: zoom-in;
}
.thumb:hover { background: none; }
.thumb-img {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.thumb-img img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.25s ease;
}
.thumb-badge {
  position: absolute;
  top: 6px;
  left: 6px;
  padding: 1px 6px;
  border-radius: var(--r-full);
  background: var(--accent);
  color: #fff;
  font-size: 10.5px;
  font-weight: var(--fw-medium);
  line-height: 1.6;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
}
.thumb:hover .thumb-img { border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
.thumb:hover .thumb-img img { transform: scale(1.04); }
.thumb:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: var(--r-md); }
.thumb-cap {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.thumb-sub {
  color: var(--text-3);
  font-size: 11px;
}

/* ---------- 素材行 ---------- */
.rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row {
  display: grid;
  /* 「时长」只在音频行出现，单独一列放得下就对齐，放不下时不留空轨 */
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border-radius: var(--r-md);
  transition: background 0.15s;
}
.row--dur { grid-template-columns: auto minmax(0, 1fr) auto auto auto; }
.row:hover { background: var(--surface-2); }
.row-play {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--text-2);
  cursor: pointer;
  transition: background 0.15s, color 0.15s, box-shadow 0.15s;
}
.row-play > svg { width: 14px; height: 14px; }
.row-play:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--accent);
  color: #fff;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--accent) 35%, transparent);
}
.row-play:disabled { opacity: 0.45; cursor: not-allowed; }
.row-play:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.row-ico {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-3);
}
.row-ico > svg { width: 15px; height: 15px; }
.row-main { min-width: 0; }
.row-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.row-name {
  min-width: 0;
  color: var(--text);
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.row-name.is-link { color: var(--accent); }
.row-name.is-link:hover { text-decoration: underline; }
.row-name.is-btn {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.row-name.is-btn:hover {
  background: none;
  color: var(--accent);
  text-decoration: underline;
}
.row-name.is-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: var(--r-xs);
}
.chip {
  display: inline-block;
  flex: none;
  max-width: 100%;
  padding: 1px 6px;
  border-radius: var(--r-sm);
  background: var(--accent-weak);
  color: var(--accent);
  font-size: 10.5px;
  font-weight: var(--fw-medium);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.chip--soft {
  background: var(--surface-3);
  color: var(--text-3);
}
.row-sub {
  margin-top: 2px;
  overflow: hidden;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.45;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.row-tags {
  margin-top: 3px;
}
.row-dur {
  min-width: 38px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}
.row-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.row-ext {
  display: inline-block;
  padding: 1px 5px;
  border-radius: var(--r-xs);
  background: var(--surface-3);
  color: var(--text-3);
  font-size: 10px;
  line-height: 1.5;
  letter-spacing: 0.03em;
}
.row-acts {
  display: flex;
  gap: 2px;
  opacity: 0.55;
  transition: opacity 0.15s;
}
.row:hover .row-acts,
.row:focus-within .row-acts { opacity: 1; }
.row-acts .ui-icon-btn {
  width: 26px;
  height: 26px;
  font-size: 14px;
}
.row-acts svg {
  width: 14px;
  height: 14px;
}
@media (hover: none) {
  .row-acts { opacity: 1; }
}

/* ---------- 空素材 ---------- */
.assets-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 40px 20px;
  color: var(--text-3);
  text-align: center;
}
.assets-empty-ico {
  width: 30px;
  height: 30px;
  opacity: 0.8;
}
.assets-empty-t {
  margin: 0;
  font-size: var(--fs-sm);
}

/* ---------- 容器变窄时：筛选换行、列表让出空间 ---------- */
@container (max-width: 720px) {
  .assets-head { align-items: flex-start; flex-direction: column; gap: 10px; }
  .assets-tabs { margin-left: 0; width: 100%; }
  .assets-tabs :deep(.ui-tabs-list) { justify-content: flex-start; }
}
@container (max-width: 460px) {
  .row { gap: 8px; }
  .row-meta { display: none; }
}
@container (max-width: 620px) {
  .row-ext { display: none; }
}
</style>
