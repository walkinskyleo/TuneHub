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
    <header class="hero">
      <button
        v-if="coverAsset"
        type="button"
        class="cover"
        :aria-label="coverTitle"
        :title="coverTitle"
        @click="openCover"
      >
        <img v-if="!coverError" :src="coverSrc" alt="" decoding="async" @error="coverError = true" />
        <span v-else class="cover-ph" aria-hidden="true">{{ coverInitial }}</span>
        <span class="cover-edit" aria-hidden="true"><IconCamera />更换封面</span>
      </button>
      <div v-else class="cover is-empty" aria-hidden="true">
        <span class="cover-ph">{{ coverInitial }}</span>
      </div>

      <div class="hero-main">
        <div class="kicker">
          <UiBadge v-if="work.status" tone="accent" pill>{{ work.status }}</UiBadge>
          <UiBadge v-else pill plain>未分类</UiBadge>
        </div>
        <h1 class="hero-title">{{ work.title }}</h1>
        <p class="hero-artist">{{ work.artist || '未署艺人' }}</p>

        <div class="hero-stats">
          <span class="stat"><IconStack />{{ work.asset_count }} 个资产</span>
          <span v-if="audioAssets.length" class="stat"><IconWaveform />{{ audioAssets.length }} 首音频</span>
          <span v-if="work.total_duration" class="stat"><IconClock />{{ fmtDuration(work.total_duration) }}</span>
          <span v-if="totalSize" class="stat"><IconHardDrives />{{ fmtSize(totalSize) }}</span>
          <span
            v-if="work.updated_at"
            class="stat"
            :title="`最近一次扫描或修改：${new Date(work.updated_at).toLocaleString()}`"
          >
            <IconCalendarBlank />更新 {{ fmtDate(work.updated_at) }}
          </span>
        </div>

        <WorkTagEditor :work-id="work.id" :tags="work.tags" @updated="onTagsUpdated" />

        <button
          v-if="workPath"
          type="button"
          class="hero-path"
          :title="`在资源管理器中打开：${workPath}`"
          @click="revealFolder"
        >
          <IconFolder class="path-ico" />
          <span class="path-text">{{ pathLabel(workPath) }}</span>
          <IconArrowSquareOut class="path-out" />
        </button>
      </div>

      <div class="hero-actions">
        <UiButton
          variant="primary"
          size="lg"
          :disabled="!playableAssets.length"
          title="把本作品所有音频加入播放列表并开始播放"
          @click="playAll"
        >
          <IconPlayFill />播放全部
        </UiButton>
        <UiButton v-if="!editing" size="lg" @click="toggleEdit">
          <IconPencilSimple />编辑
        </UiButton>
        <UiButton
          variant="ghost"
          size="lg"
          :disabled="scanning || editing"
          :title="editing ? '先保存或取消编辑' : '只扫描当前作品目录及所有子目录，更新文件清单与音频属性'"
          @click="rescanWork"
        >
          <IconArrowsClockwise class="scan-ico" :class="{ 'scan-ico--spin': scanning }" />
          {{ scanning ? '重扫中…' : '重扫本作品' }}
        </UiButton>
      </div>
    </header>

    <!-- 编辑：紧贴信息区，保存 / 取消就在手上的位置 -->
    <form v-if="editing" class="edit-panel" @submit.prevent="save">
      <div class="edit-head">
        <h2 class="edit-title">编辑信息</h2>
        <p class="edit-hint">留空＝未填；分类留空会恢复文件夹分类；改过的字段重新扫描不会被覆盖。</p>
      </div>
      <div class="edit-grid">
        <label class="field">
          <span class="field-label">标题</span>
          <UiInput v-model="form.title" placeholder="作品名" />
        </label>
        <label class="field">
          <span class="field-label">艺人</span>
          <UiInputMenu
            v-model="form.artist"
            :options="options.artists"
            :maxlength="200"
            placeholder="留空表示未填"
            aria-label="艺人"
          />
          <span class="field-hint">
            新名字会自动加入；可在
            <router-link to="/settings/artists" class="link">设置 → 艺人</router-link>
            管理
          </span>
        </label>
        <label class="field">
          <span class="field-label">分类</span>
          <UiInputMenu
            v-model="form.status"
            :options="options.statuses"
            :maxlength="200"
            placeholder="已发布 / demo / 待混音…"
            aria-label="分类"
          />
          <span class="field-hint">默认取自所在文件夹分类；手填后覆盖，留空恢复</span>
        </label>
      </div>
      <p class="err" v-if="saveError">{{ saveError }}</p>
      <div class="edit-foot">
        <UiButton variant="ghost" @click="toggleEdit">取消</UiButton>
        <UiButton variant="primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</UiButton>
      </div>
    </form>

    <!-- 素材：一张卡里按角色分组，顶部按类型筛选 -->
    <section class="assets" aria-labelledby="assets-title">
      <header class="assets-head">
        <h2 id="assets-title" class="assets-title">资产 <span class="assets-n">{{ work.asset_count }}</span></h2>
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

      <div v-if="!work.assets.length" class="assets-empty">
        <IconFolderOpen class="assets-empty-ico" />
        <p class="assets-empty-t">这个作品目录里还没有索引到资产</p>
        <UiButton size="sm" variant="ghost" :disabled="scanning" @click="rescanWork">重扫本作品</UiButton>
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
                <span v-if="a.id === work.cover_asset_id" class="thumb-badge">封面</span>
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
                  :categories="tagData.categories"
                  :options="tagData.tags"
                  @updated="(tags) => onAssetTagsUpdated(a, tags)"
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

    <UiImagePreview v-model:open="imgOpen" v-model:index="imgIndex" :items="previewItems">
      <template #actions="{ item }">
        <button
          class="ipp-btn"
          :disabled="item.asset.id === work.cover_asset_id || settingCover"
          @click="setCover(item.asset)"
        >
          {{ item.asset.id === work.cover_asset_id ? '当前封面' : settingCover ? '设置中…' : '设为封面' }}
        </button>
        <button class="ipp-btn" @click="reveal(item.asset)">在文件夹中显示</button>
        <button class="ipp-btn" @click="openInApp(item.asset)">默认程序打开</button>
      </template>
    </UiImagePreview>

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

    <UiVideoPlayer
      v-model:open="videoOpen"
      :src="videoSrc"
      :title="videoAsset ? fileName(videoAsset) : ''"
      :subtitle="videoSubtitle"
    >
      <template #actions>
        <UiButton v-if="videoAsset" size="sm" @click="openVideoInApp">
          <IconArrowSquareOut />用系统默认程序打开
        </UiButton>
      </template>
    </UiVideoPlayer>
  </section>
</template>

<script setup lang="ts">
import { computed, onDeactivated, onMounted, reactive, ref, watch, type Component } from 'vue';
import { TabsRoot } from 'reka-ui';
import { api, type AssetRow, type TagRef, type TagsData, type WorkOptions, type WorkPatch, type WorkRow } from '../../api';
import { usePlayerStore } from '../../stores/player';
import { pushToast } from '../../stores/toast';
import { appBus } from '../../core/events';
import AssetTagEditor from '../asset/AssetTagEditor.vue';
import UiBadge from '../ui/UiBadge.vue';
import UiButton from '../ui/UiButton.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import UiInput from '../ui/UiInput.vue';
import UiInputMenu from '../ui/UiInputMenu.vue';
import UiTabsList from '../ui/UiTabsList.vue';
import UiTabsTrigger from '../ui/UiTabsTrigger.vue';
import WorkTagEditor from './WorkTagEditor.vue';
import UiImagePreview from '../ui/UiImagePreview.vue';
import UiTextViewer from '../ui/UiTextViewer.vue';
import UiVideoPlayer from '../ui/UiVideoPlayer.vue';
import type { ImagePreviewItem } from '../ui/image-preview';
import IconArchive from '~icons/ph/archive';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconArrowsClockwise from '~icons/ph/arrows-clockwise';
import IconCalendarBlank from '~icons/ph/calendar-blank';
import IconCamera from '~icons/ph/camera';
import IconClock from '~icons/ph/clock';
import IconFile from '~icons/ph/file';
import IconFileCode from '~icons/ph/file-code';
import IconFileText from '~icons/ph/file-text';
import IconFilmStrip from '~icons/ph/film-strip';
import IconFolder from '~icons/ph/folder';
import IconFolderOpen from '~icons/ph/folder-open';
import IconHardDrives from '~icons/ph/hard-drives';
import IconImage from '~icons/ph/image';
import IconListPlus from '~icons/ph/list-plus';
import IconNotebook from '~icons/ph/notebook';
import IconPause from '~icons/ph/pause';
import IconPencilSimple from '~icons/ph/pencil-simple';
import IconPlayFill from '~icons/ph/play-fill';
import IconStack from '~icons/ph/stack';
import IconWarningCircle from '~icons/ph/warning-circle';
import IconWaveform from '~icons/ph/waveform';
import { fileName, fmtDuration, fmtSize, roleLabel } from '../../utils';

const player = usePlayerStore();

const props = defineProps<{ workId: number; embedded?: boolean }>();

const work = ref<(WorkRow & { assets: AssetRow[] }) | null>(null);
const tagData = ref<TagsData>({ categories: [], tags: [] });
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
/** 文件名本身就是「用默认程序打开」的入口；音频/视频有播放键，不抢这个点击 */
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
    coverError.value = false;
    textAsset.value = null;
    videoAsset.value = null;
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
const options = ref<WorkOptions>({ artists: [], statuses: [] });
const form = reactive({ title: '', artist: '', status: '' });

function onTagsUpdated(tags: TagRef[]) {
  if (work.value) work.value = { ...work.value, tags };
}

function onAssetTagsUpdated(a: AssetRow, tags: TagRef[]) {
  a.tags = tags;
}

async function loadAssetTagData() {
  try {
    tagData.value = await api.tags();
  } catch {
    /* 标签数据失败不影响素材列表 */
  }
}

function fillForm() {
  const w = work.value;
  form.title = w?.title ?? '';
  form.artist = w?.artist ?? '';
  form.status = w?.status ?? '';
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
    };
    const res = await api.updateWork(w.id, patch);
    work.value = { ...res.work, assets: w.assets };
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
  videoAsset.value = null;
  roleFilter.value = 'all';
  imgIndex.value = -1;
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

/** 音乐作品的常见角色顺序：音频最靠前，其余按「看得到的东西」往后排。 */
const ROLE_ORDER = ['audio', 'lyric', 'note', 'cover', 'image', 'auth', 'document', 'project', 'video', 'archive', 'other'];

const groups = computed(() => {
  const map: Record<string, AssetRow[]> = {};
  for (const a of work.value?.assets ?? []) (map[a.role] ||= []).push(a);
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

/* ---------- 视频播放：播放键在应用内看；文件名/行内按钮仍走系统默认程序 ---------- */
const videoAsset = ref<AssetRow | null>(null);
const videoOpen = computed({
  get: () => videoAsset.value !== null,
  set: (v: boolean) => {
    if (!v) videoAsset.value = null;
  },
});
const videoSrc = computed(() => (videoAsset.value ? api.mediaUrl(videoAsset.value.id) : ''));
const videoSubtitle = computed(() => {
  const a = videoAsset.value;
  if (!a) return '';
  return [work.value?.title, '视频', fmtSize(a.size)].filter(Boolean).join(' · ');
});
function playVideo(a: AssetRow) {
  if (a.role !== 'video') return;
  // 打开视频就看视频：先让底部音频停下，避免两路声音叠在一起
  appBus.emit('video:open', {});
  videoAsset.value = a;
}
/** 播放器里的兜底入口：先关播放器，再交给系统默认程序 */
function openVideoInApp() {
  const a = videoAsset.value;
  videoAsset.value = null;
  if (a) void openInApp(a);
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
    // 旧封面加载失败留下的标记要清掉，否则新封面仍显示首字占位
    coverError.value = false;
    // 关掉预览回到详情页：能立刻看到新封面，轻提示也不会被弹层遮住
    imgIndex.value = -1;
    pushToast(`已将「${fileName(a)}」设为封面`, 'success');
  } catch (e) {
    imgIndex.value = -1;
    pushToast(errText(e), 'error');
  } finally {
    settingCover.value = false;
  }
}

const workPath = computed(() => work.value?.folder_path ?? '');
function pathLabel(p: string) {
  const sep = p.includes('\\') ? '\\' : '/';
  const parts = p.split(/[\\/]+/).filter(Boolean);
  return parts.length <= 2 ? p : `…${sep}${parts.slice(-2).join(sep)}`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** 音频的技术参数：一行的副标题，能快速看出格式和规格。 */
function audioTech(a: AssetRow): string {
  const bits = [a.codec ? a.codec.toUpperCase() : extLabel(a)];
  if (a.sample_rate) bits.push(`${(a.sample_rate / 1000).toFixed(a.sample_rate % 1000 === 0 ? 0 : 1)} kHz`);
  if (a.bit_depth) bits.push(`${a.bit_depth} bit`);
  if (a.bitrate) bits.push(`${Math.round(a.bitrate / 1000)} kbps`);
  if (a.channels === 1) bits.push('单声道');
  else if (a.channels === 2) bits.push('立体声');
  else if (a.channels) bits.push(`${a.channels} 声道`);
  return bits.join(' · ');
}

/** 歌词 / 笔记的正文预览：只取第一行有内容的，别把整篇搬出来。 */
function textSnippet(a: AssetRow): string {
  const raw = a.text_content?.trim();
  if (!raw) return '';
  const line = raw.split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? '';
  return line.length > 120 ? `${line.slice(0, 120)}…` : line;
}

function rowSub(a: AssetRow): string {
  if (a.role === 'audio') return audioTech(a);
  if (isTextAsset(a)) return textSnippet(a);
  return '';
}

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
  player.playTrack(a, ctx());
}
function isCurrentPlaying(a: AssetRow) {
  return player.current?.id === a.id && player.playing;
}
/** 当前曲的行内播放键 = 暂停；其他曲/已暂停 = 播放。 */
function toggleAudio(a: AssetRow) {
  if (!canPlay(a)) return;
  if (isCurrentPlaying(a)) player.requestPause();
  else play(a);
}
function playAll() {
  if (!playableAssets.value.length) return;
  player.playTracks(playableAssets.value, ctx());
}
/** 只加入播放列表，不打断当前播放 */
function addToList(a: AssetRow) {
  if (!canPlay(a)) return;
  const name = fileName(a);
  const added = player.addTrack(a, ctx());
  pushToast(added ? `已加入播放列表：${name}` : `「${name}」已在播放列表中`, added ? 'success' : 'info');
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

// 文件夹页的详情栏被 KeepAlive 缓存：离开页面时收起文本/视频弹窗，回来不残留
onDeactivated(() => {
  textAsset.value = null;
  videoAsset.value = null;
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

/* ---------- 顶部信息区 ---------- */
.hero {
  display: grid;
  grid-template-columns: clamp(84px, 17cqi, 168px) minmax(0, 1fr) auto;
  align-items: start;
  gap: clamp(14px, 2.2cqi, 24px);
  box-sizing: border-box;
  width: 100%;
  max-width: var(--work-max);
  margin-inline: auto;
  padding: clamp(14px, 2.2cqi, 22px);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background:
    radial-gradient(120% 150% at 0% 0%, color-mix(in srgb, var(--accent) 8%, transparent), transparent 58%),
    var(--surface);
  box-shadow: var(--elev-1);
}
.cover {
  position: relative;
  display: block;
  box-sizing: border-box;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface-2);
  box-shadow: var(--elev-2);
}
button.cover { cursor: zoom-in; }
button.cover:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.25s ease;
}
button.cover:hover img { transform: scale(1.04); }
/* 悬停/聚焦时提示封面可更换；点击封面本身进入图片预览，在那里「设为封面」 */
.cover-edit {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  border-radius: var(--r-full);
  background: rgba(10, 12, 16, 0.62);
  color: #fff;
  font-size: 11px;
  font-weight: var(--fw-medium);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s;
}
button.cover:hover .cover-edit,
button.cover:focus-visible .cover-edit { opacity: 1; }
.cover-edit > svg { width: 13px; height: 13px; flex: none; }
@media (hover: none) {
  .cover-edit { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .cover-edit { transition: none; }
}
.cover.is-empty { cursor: default; }
.cover-ph {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background: linear-gradient(140deg, color-mix(in srgb, var(--accent) 62%, var(--surface-3)), var(--accent-strong));
  color: #fff;
  font-size: clamp(26px, 6cqi, 50px);
  font-weight: var(--fw-bold);
  line-height: 1;
  user-select: none;
}
.hero-main {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.kicker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
/* 分类是自由文本，太长时换行而不是把信息区撑破 */
.kicker .ui-badge {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.hero-title {
  margin: 0;
  color: var(--text);
  font-size: clamp(22px, 3.2cqi, 32px);
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}
.hero-artist {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-md);
}
.hero-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  margin-top: 2px;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.stat {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.stat > svg {
  width: 14px;
  height: 14px;
  flex: none;
  opacity: 0.8;
}
.hero-path {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  margin-top: 2px;
  padding: 3px 8px 3px 6px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: var(--fs-xs);
  text-align: left;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
.hero-path:hover {
  border-color: var(--border);
  background: var(--surface-2);
  color: var(--text-2);
}
.hero-path:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.hero-path:focus-visible .path-out { opacity: 0.7; }
.path-ico {
  width: 13px;
  height: 13px;
  flex: none;
  opacity: 0.8;
}
.path-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.path-out {
  width: 12px;
  height: 12px;
  flex: none;
  opacity: 0;
  transition: opacity 0.15s;
}
.hero-path:hover .path-out { opacity: 0.7; }
.hero-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}
.hero-actions svg {
  width: 16px;
  height: 16px;
  flex: none;
}
.hero-actions .scan-ico {
  width: 14px;
  height: 14px;
}
.scan-ico--spin { animation: scan-spin 0.9s linear infinite; }
@keyframes scan-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .scan-ico--spin { animation: none; }
  .cover img { transition: none; }
}

/* ---------- 编辑面板 ---------- */
.edit-panel {
  box-sizing: border-box;
  width: 100%;
  max-width: var(--work-max);
  margin-inline: auto;
  padding: 16px clamp(16px, 2cqi, 20px);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--elev-1);
}
.edit-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.edit-title {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
.edit-hint {
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.edit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.field-label {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.field-hint {
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.5;
  opacity: 0.85;
}
.err {
  margin: 10px 0 0;
  color: var(--danger);
  font-size: var(--fs-xs);
}
.edit-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}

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
  border-radius: 2px;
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
  border-radius: 4px;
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

/* ---------- 容器变窄时：操作换行、封面缩小、列表让出空间 ---------- */
@container (max-width: 880px) {
  .hero {
    grid-template-columns: clamp(84px, 20cqi, 140px) minmax(0, 1fr);
  }
  .hero-actions {
    grid-column: 1 / -1;
    flex-direction: row;
    flex-wrap: wrap;
  }
}
@container (max-width: 720px) {
  .assets-head { align-items: flex-start; flex-direction: column; gap: 10px; }
  .assets-tabs { margin-left: 0; width: 100%; }
  .assets-tabs :deep(.ui-tabs-list) { justify-content: flex-start; }
}
@container (max-width: 560px) {
  .edit-grid { grid-template-columns: 1fr; }
}
@container (max-width: 460px) {
  .hero {
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 12px;
    padding: 14px;
  }
  .hero-title { font-size: 21px; }
  .row { gap: 8px; }
  .row-meta { display: none; }
}
@container (max-width: 620px) {
  .row-ext { display: none; }
}
</style>
