<script setup lang="ts">
import { computed, onMounted, ref, watch, type Component } from 'vue';
import IconArchive from '~icons/ph/archive';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconFile from '~icons/ph/file';
import IconFileCode from '~icons/ph/file-code';
import IconFileText from '~icons/ph/file-text';
import IconFilmStrip from '~icons/ph/film-strip';
import IconFolder from '~icons/ph/folder';
import IconFolderOpen from '~icons/ph/folder-open';
import IconImage from '~icons/ph/image';
import IconPause from '~icons/ph/pause';
import IconPlayFill from '~icons/ph/play-fill';
import IconStack from '~icons/ph/stack';
import IconWaveform from '~icons/ph/waveform';
import { api, type AssetListItem, type TagsData } from '../../api';
import { fmtDuration, fmtSize, fileName, roleLabel } from '../../utils';
import {
  isPlaying,
  openWithDefaultApp,
  playVideo,
  previewImage,
  previewText,
  reveal,
  toggleAsset,
} from '../../control';
import AssetTagEditor from '../../components/asset/AssetTagEditor.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiTagMenu from '../../components/ui/UiTagMenu.vue';

const props = defineProps<{
  categoryId: number;
  name: string;
  path: string;
  count: number;
  all: boolean;
  tagsData: TagsData;
}>();

const emit = defineEmits<{ close: [] }>();

const ASSET_LIMIT = 2000;
const ROLE_ORDER = [
  'audio',
  'lyric',
  'note',
  'cover',
  'image',
  'auth',
  'document',
  'project',
  'video',
  'archive',
  'other',
];
const EXTERNAL_ROLES = new Set(['audio', 'video', 'document', 'project', 'archive', 'other']);

const assets = ref<AssetListItem[]>([]);
const total = ref(props.count);
const loading = ref(true);
const loadError = ref('');
const categoryTagIds = ref<string[]>([]);
const tagErr = ref('');
let assetSeq = 0;
let tagSeq = 0;

const groups = computed(() => {
  const map = new Map<string, AssetListItem[]>();
  for (const a of assets.value) {
    const role = a.role || 'other';
    const list = map.get(role);
    if (list) list.push(a);
    else map.set(role, [a]);
  }
  return [...map.entries()]
    .sort(([x], [y]) => {
      const ix = ROLE_ORDER.indexOf(x);
      const iy = ROLE_ORDER.indexOf(y);
      return (ix < 0 ? ROLE_ORDER.length : ix) - (iy < 0 ? ROLE_ORDER.length : iy);
    })
    .map(([role, items]) => ({ role, items }));
});

/** 标签菜单的触发文案：显示当前已选，至少让用户知道目录有没有标签 */
const categoryTagLabel = computed(() => {
  const names = categoryTagIds.value
    .map((tagId) => props.tagsData.tags.find((t) => String(t.id) === tagId)?.name)
    .filter((name): name is string => Boolean(name));
  if (!names.length) return '给目录打标签';
  return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
});

async function loadAssets() {
  const my = ++assetSeq;
  loading.value = true;
  loadError.value = '';
  total.value = props.count;
  try {
    const res = await api.assets({
      categoryId: props.categoryId,
      root: props.all ? '' : props.path,
      limit: ASSET_LIMIT,
    });
    if (my !== assetSeq) return;
    assets.value = res.items;
    total.value = res.total;
  } catch (e) {
    if (my === assetSeq) loadError.value = e instanceof Error ? e.message : String(e);
  } finally {
    if (my === assetSeq) loading.value = false;
  }
}

async function loadCategoryTags() {
  const my = ++tagSeq;
  tagErr.value = '';
  if (props.all || !props.path) {
    categoryTagIds.value = [];
    return;
  }
  try {
    const res = await api.categoryTags(props.path);
    if (my !== tagSeq) return;
    categoryTagIds.value = res.tags.map((t) => String(t.id));
  } catch {
    if (my === tagSeq) categoryTagIds.value = [];
  }
}

async function saveCategoryTags(ids: string[]) {
  if (props.all || !props.path) return;
  const prev = categoryTagIds.value;
  categoryTagIds.value = ids;
  tagErr.value = '';
  try {
    await api.setCategoryTags(
      props.path,
      ids.map(Number).filter((n) => Number.isInteger(n) && n > 0),
    );
    // 目录标签会被资产继承，重新取一遍让行内标签跟着更新
    void loadAssets();
  } catch (e) {
    categoryTagIds.value = prev;
    tagErr.value = e instanceof Error ? e.message : String(e);
  }
}

onMounted(() => {
  void loadCategoryTags();
  void loadAssets();
});
watch(
  () => [props.categoryId, props.path, props.all],
  () => {
    void loadCategoryTags();
    void loadAssets();
  },
);

/** 路径只显示末尾两段，完整路径放 title */
function pathLabel(p: string) {
  const sep = p.includes('\\') ? '\\' : '/';
  const parts = p.split(/[\\/]+/).filter(Boolean);
  return parts.length <= 2 ? p : `…${sep}${parts.slice(-2).join(sep)}`;
}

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
function isImage(role: string) {
  return role === 'cover' || role === 'auth' || role === 'image';
}
function isText(a: AssetListItem) {
  return a.role === 'lyric' || a.role === 'note';
}
function canExternal(a: AssetListItem) {
  return EXTERNAL_ROLES.has(a.role || '');
}
function extOf(a: AssetListItem) {
  return (a.ext ?? '').replace(/^\./, '').toUpperCase();
}
function subOf(a: AssetListItem) {
  return [roleLabel(a.role || 'other'), a.work_title].filter(Boolean).join(' · ');
}
function isCurrent(a: AssetListItem) {
  return isPlaying(a.id);
}
function toggleAudio(a: AssetListItem) {
  toggleAsset(a);
}
function openVideoFile(a: AssetListItem) {
  void playVideo({ id: a.id });
}
function openImage(a: AssetListItem) {
  void previewImage({ id: a.id });
}
function openText(a: AssetListItem) {
  void previewText({ id: a.id });
}
function revealAsset(a: AssetListItem) {
  void reveal({ path: a.path, assetId: a.id });
}
function openExternal(a: AssetListItem) {
  void openWithDefaultApp(a.id, a.ext);
}
function updateAssetTags(a: AssetListItem, tags: AssetListItem['tags']) {
  a.tags = tags;
}
</script>

<template>
  <div class="dir-layer">
    <div class="dir-bar">
      <button type="button" class="dir-close" @click="emit('close')">关闭</button>
      <span class="dir-bar-title">{{ all ? '分类资产' : '目录详情' }}</span>
    </div>

    <ScrollArea class="dir-scroll">
      <div class="dir-content">
        <header class="dir-hero">
          <div class="dir-cover" aria-hidden="true">
            <component :is="all ? IconStack : IconFolder" />
          </div>
          <div class="dir-main">
            <h1 class="dir-title" :title="all ? '分类内全部资产' : path">{{ name }}</h1>
            <div class="dir-stats">
              <span class="dir-stat"><IconStack />{{ total }} 项资产</span>
              <span v-if="path" class="dir-stat dir-stat--path" :title="path">
                <IconFolder />{{ pathLabel(path) }}
              </span>
            </div>
            <div v-if="!all" class="dir-tag-line">
              <span class="dir-tag-label">目录标签</span>
              <UiTagMenu
                :model-value="categoryTagIds"
                :groups="tagsData.groups"
                :categories="tagsData.categories"
                :tags="tagsData.tags"
                :label="categoryTagLabel"
                aria-label="编辑目录标签"
                title="目录标签会被其中所有资产继承"
                compact
                searchable
                @update:model-value="saveCategoryTags"
              />
              <span class="dir-tag-hint">目录内资产自动继承</span>
            </div>
            <p v-if="tagErr" class="ui-err dir-err" role="alert">{{ tagErr }}</p>
          </div>
        </header>

        <section class="dir-asset-card">
          <header class="dir-asset-head">
            <h2 class="dir-asset-title">资产 <span>{{ total }}</span></h2>
            <span class="dir-asset-hint">
              {{ all ? '按文件类型分组' : '按文件类型分组；目录标签自动继承' }}
            </span>
          </header>

          <div class="dir-asset-body">
            <div v-if="loading" class="dir-state">正在读取资产…</div>
            <div v-else-if="loadError" class="dir-state">
              <p class="ui-err">{{ loadError }}</p>
              <UiButton size="sm" variant="ghost" @click="loadAssets">重试</UiButton>
            </div>
            <div v-else-if="!assets.length" class="dir-empty">
              <IconFolderOpen class="dir-empty-ico" />
              <p>{{ all ? '这个分类还没有资产' : '这个目录还没有资产' }}</p>
            </div>
            <template v-else>
              <p v-if="total > assets.length" class="dir-more">
                共 {{ total }} 项，仅显示前 {{ assets.length }} 项
              </p>

              <section v-for="g in groups" :key="g.role" class="dir-sec">
                <div class="dir-sec-head">
                  <h3 class="dir-sec-name">{{ roleLabel(g.role) }}</h3>
                  <span class="dir-sec-n">{{ g.items.length }}</span>
                </div>

                <div v-if="isImage(g.role)" class="dir-thumbs">
                  <button
                    v-for="a in g.items"
                    :key="a.id"
                    type="button"
                    class="dir-thumb"
                    :title="`查看大图：${fileName(a)}\n${a.path}`"
                    @click="openImage(a)"
                  >
                    <span class="dir-thumb-img">
                      <img :src="api.thumbUrl(a.id, 384)" alt="" loading="lazy" decoding="async" />
                    </span>
                    <span class="dir-thumb-cap">{{ fileName(a) }}</span>
                    <span class="dir-thumb-sub">{{ fmtSize(a.size ?? 0) }} · {{ extOf(a) }}</span>
                  </button>
                </div>

                <div v-else class="dir-rows">
                  <div
                    v-for="a in g.items"
                    :key="a.id"
                    class="dir-row"
                    :class="{ 'dir-row--dur': a.role === 'audio' && a.duration }"
                  >
                    <button
                      v-if="a.role === 'audio'"
                      type="button"
                      class="dir-play"
                      :aria-label="isCurrent(a) ? '暂停' : `播放 ${fileName(a)}`"
                      :title="isCurrent(a) ? '暂停' : '播放'"
                      @click="toggleAudio(a)"
                    >
                      <IconPause v-if="isCurrent(a)" />
                      <IconPlayFill v-else />
                    </button>
                    <button
                      v-else-if="a.role === 'video'"
                      type="button"
                      class="dir-play"
                      :aria-label="`播放视频 ${fileName(a)}`"
                      title="在应用内播放视频"
                      @click="openVideoFile(a)"
                    >
                      <IconPlayFill />
                    </button>
                    <span v-else class="dir-ico" aria-hidden="true">
                      <component :is="roleIcon(g.role)" />
                    </span>

                    <div class="dir-row-main">
                      <div class="dir-line">
                        <button
                          v-if="isText(a)"
                          type="button"
                          class="dir-name dir-name--link"
                          :title="`查看内容：${fileName(a)}`"
                          @click="openText(a)"
                        >
                          {{ fileName(a) }}
                        </button>
                        <span v-else class="dir-name">{{ fileName(a) }}</span>
                        <span v-if="a.stem" class="dir-chip">分轨</span>
                        <span v-if="a.master" class="dir-chip">成品</span>
                        <span v-if="a.version_tag" class="dir-chip dir-chip--soft">{{ a.version_tag }}</span>
                      </div>
                      <div class="dir-row-sub">{{ subOf(a) }}</div>
                      <AssetTagEditor
                        class="dir-row-tags"
                        :path="a.path"
                        :tags="a.tags"
                        :inherited="a.inheritedTags"
                        :groups="tagsData.groups"
                        :categories="tagsData.categories"
                        :options="tagsData.tags"
                        :max="2"
                        @updated="updateAssetTags(a, $event)"
                      />
                    </div>

                    <span v-if="a.role === 'audio' && a.duration" class="dir-dur">
                      {{ fmtDuration(a.duration) }}
                    </span>
                    <span class="dir-meta">
                      {{ fmtSize(a.size ?? 0) }}<span class="dir-ext">{{ extOf(a) }}</span>
                    </span>

                    <div class="dir-acts">
                      <UiIconButton
                        v-if="isText(a)"
                        label="查看文本"
                        size="sm"
                        ghost
                        @click="openText(a)"
                      >
                        <IconFileText />
                      </UiIconButton>
                      <UiIconButton
                        label="在资源管理器中定位"
                        size="sm"
                        ghost
                        @click="revealAsset(a)"
                      >
                        <IconFolderOpen />
                      </UiIconButton>
                      <UiIconButton
                        v-if="canExternal(a)"
                        label="用系统默认程序打开"
                        size="sm"
                        ghost
                        @click="openExternal(a)"
                      >
                        <IconArrowSquareOut />
                      </UiIconButton>
                    </div>
                  </div>
                </div>
              </section>
            </template>
          </div>
        </section>
      </div>
    </ScrollArea>
  </div>
</template>

<style scoped>
.dir-layer {
  position: absolute;
  inset: 0;
  z-index: var(--z-content-layer);
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--surface-page);
  animation: dir-in 0.14s ease-out;
}
.dir-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 12px;
}
.dir-close {
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--r-full);
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.12s, color 0.12s, background 0.12s;
}
.dir-close:hover {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
}
.dir-close:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.dir-bar-title {
  flex: none;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.dir-scroll {
  flex: 1;
  min-height: 0;
}
/* 内容按作品详情页的骨架：居中最大宽度 + 顶部信息卡 + 资产卡 */
.dir-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
  box-sizing: border-box;
}
.dir-hero {
  display: grid;
  grid-template-columns: clamp(84px, 12vw, 140px) minmax(0, 1fr);
  align-items: start;
  gap: clamp(14px, 2vw, 24px);
  padding: clamp(14px, 2vw, 22px);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background:
    radial-gradient(120% 150% at 0% 0%, color-mix(in srgb, var(--accent) 8%, transparent), transparent 58%),
    var(--surface);
  box-shadow: var(--elev-1);
}
.dir-cover {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: linear-gradient(140deg, color-mix(in srgb, var(--accent) 24%, var(--surface-2)), var(--surface-2));
  color: var(--text-2);
  font-size: clamp(30px, 5vw, 48px);
  box-shadow: var(--elev-2);
}
.dir-main {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.dir-title {
  margin: 0;
  color: var(--text);
  font-size: clamp(22px, 3vw, 32px);
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}
.dir-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.dir-stat {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  white-space: nowrap;
}
.dir-stat svg {
  flex: none;
  width: 14px;
  height: 14px;
  opacity: 0.8;
}
.dir-stat--path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dir-tag-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 2px;
}
.dir-tag-label,
.dir-tag-hint {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.dir-err {
  margin: 0;
}
.dir-asset-card {
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--elev-1);
}
.dir-asset-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}
.dir-asset-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
.dir-asset-title span {
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.dir-asset-hint {
  color: var(--text-3);
  font-size: 11px;
}
.dir-asset-body {
  padding: 6px 0;
}
.dir-state,
.dir-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 40px 20px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  text-align: center;
}
.dir-state p,
.dir-empty p {
  margin: 0;
}
.dir-empty-ico {
  width: 30px;
  height: 30px;
  opacity: 0.8;
}
.dir-more {
  margin: 8px 16px 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.dir-sec {
  padding: 14px 16px;
}
.dir-sec + .dir-sec {
  border-top: 1px solid var(--border);
}
.dir-sec-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.dir-sec-head::after {
  content: '';
  flex: 1;
  height: 1px;
  margin-left: 4px;
  background: var(--border);
}
.dir-sec-name {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.04em;
  white-space: nowrap;
}
.dir-sec-n {
  color: var(--text-3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

/* ---------- 图片缩略图 ---------- */
.dir-thumbs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 12px 10px;
}
.dir-thumb {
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
.dir-thumb:hover {
  background: none;
}
.dir-thumb-img {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.dir-thumb-img img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.25s ease;
}
.dir-thumb:hover .dir-thumb-img {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.dir-thumb:hover .dir-thumb-img img {
  transform: scale(1.04);
}
.dir-thumb:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: var(--r-md);
}
.dir-thumb-cap {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.dir-thumb-sub {
  color: var(--text-3);
  font-size: 11px;
}

/* ---------- 文件行 ---------- */
.dir-rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dir-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border-radius: var(--r-md);
  transition: background 0.15s;
}
.dir-row--dur {
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
}
.dir-row:hover {
  background: var(--surface-2);
}
.dir-play {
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
.dir-play > svg {
  width: 14px;
  height: 14px;
}
.dir-play:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: #fff;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--accent) 35%, transparent);
}
.dir-play:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.dir-ico {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-3);
}
.dir-ico > svg {
  width: 15px;
  height: 15px;
}
.dir-row-main {
  min-width: 0;
}
.dir-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.dir-name {
  min-width: 0;
  color: var(--text);
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.dir-name--link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.dir-name--link:hover {
  text-decoration: underline;
}
.dir-name--link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: var(--r-xs);
}
.dir-chip {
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
.dir-chip--soft {
  background: var(--surface-3);
  color: var(--text-3);
}
.dir-row-sub {
  margin-top: 2px;
  overflow: hidden;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.45;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dir-row-tags {
  margin-top: 3px;
}
.dir-dur {
  min-width: 38px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}
.dir-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dir-ext {
  display: inline-block;
  padding: 1px 5px;
  border-radius: var(--r-xs);
  background: var(--surface-3);
  color: var(--text-3);
  font-size: 10px;
  line-height: 1.5;
  letter-spacing: 0.03em;
}
.dir-acts {
  display: flex;
  gap: 2px;
  opacity: 0.55;
  transition: opacity 0.15s;
}
.dir-row:hover .dir-acts,
.dir-row:focus-within .dir-acts {
  opacity: 1;
}
.dir-acts :deep(.ui-icon-btn) {
  width: 26px;
  height: 26px;
  font-size: 14px;
}
.dir-acts svg {
  width: 14px;
  height: 14px;
}
@media (hover: none) {
  .dir-acts {
    opacity: 1;
  }
}
@media (max-width: 720px) {
  .dir-meta {
    display: none;
  }
}
@keyframes dir-in {
  from {
    transform: translateY(4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .dir-layer {
    animation: none;
  }
}
</style>
