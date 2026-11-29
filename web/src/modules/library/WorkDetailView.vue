<template>
  <section v-if="error" class="page">
    <p class="err">{{ error }}</p>
  </section>
  <section v-else-if="loading || !work" class="page">
    <p class="dim">加载中…</p>
  </section>
  <section class="page" v-else>
    <div class="work-head">
      <div class="wh-info">
        <h1>{{ work.title }}</h1>
        <div class="sub">
          {{ work.artist || '未署艺人' }} · {{ work.status || '未分类' }}<template v-if="work.platform"> · {{ work.platform }}</template>
          · {{ work.asset_count }} 资产 · 总时长 {{ fmtDuration(work.total_duration) }}
        </div>
      </div>
      <div class="wh-actions">
        <button class="ui-btn ui-btn--ghost" @click="toggleEdit">{{ editing ? '取消' : '编辑' }}</button>
        <button class="ui-btn ui-btn--primary" @click="playAll" :disabled="!playableAssets.length">▶ 播放全部</button>
      </div>
    </div>

    <p class="saved" v-if="savedTip">{{ savedTip }}</p>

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

      <!-- 图片：缩略图卡片，点击弹窗看大图 -->
      <div v-if="isImageRole(role)" class="thumbs">
        <button
          v-for="a in group"
          :key="a.id"
          class="thumb"
          :title="fileName(a)"
          @click="openImage(a)"
        >
          <span class="thumb-img"><img :src="api.mediaUrl(a.id)" :alt="fileName(a)" loading="lazy" /></span>
          <span class="thumb-cap">{{ fileName(a) }}</span>
          <span class="thumb-sub">{{ fmtSize(a.size) }} · {{ a.ext.replace('.', '').toUpperCase() }}</span>
        </button>
      </div>

      <!-- 音频 / 歌词 / 工程等：一行一条 -->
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
          <router-link v-else-if="a.role === 'lyric' || a.role === 'note'" class="asset-name link" :to="`/text?open=${a.id}`">{{ fileName(a) }}</router-link>
          <span v-else class="asset-name">{{ fileName(a) }}</span>
          <span class="tag" v-if="a.stem">分轨</span>
          <span class="tag" v-if="a.master">母带</span>
          <span class="tag dim" v-if="a.version_tag">{{ a.version_tag }}</span>
          <span class="dim">{{ fmtSize(a.size) }} · {{ a.ext.replace('.', '').toUpperCase() }}</span>
        </div>
      </div>
    </div>

    <DialogRoot v-model:open="imgOpen">
      <DialogPortal>
        <DialogOverlay class="ui-dialog-overlay" />
        <DialogContent
          class="ui-dialog-content"
          @keydown.left.prevent="prevImage"
          @keydown.right.prevent="nextImage"
        >
          <DialogTitle class="ui-lightbox-title">{{ currentImage ? fileName(currentImage) : '' }}</DialogTitle>
          <img
            v-if="currentImage"
            class="ui-lightbox-img"
            :src="api.mediaUrl(currentImage.id)"
            :alt="fileName(currentImage)"
          />
          <div class="ui-lightbox-bar">
            <span class="ui-lightbox-name">{{ currentImage ? fileName(currentImage) : '' }}</span>
            <span class="ui-lightbox-sub">
              {{ currentImage ? fmtSize(currentImage.size) + ' · ' + currentImage.ext.replace('.', '').toUpperCase() : '' }}
            </span>
            <span class="ui-lightbox-count">{{ imgIndex + 1 }} / {{ images.length }}</span>
            <button class="ui-lightbox-btn" @click="prevImage">上一张</button>
            <button class="ui-lightbox-btn" @click="nextImage">下一张</button>
            <DialogClose class="ui-lightbox-btn">关闭</DialogClose>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { api, type AssetRow, type WorkOptions, type WorkPatch, type WorkRow } from '../../api';
import { usePlayerStore } from '../../stores/player';
import UiInput from '../../components/ui/UiInput.vue';
import { fileName, fmtDuration, fmtSize, roleLabel } from '../../utils';

const player = usePlayerStore();

const route = useRoute();
const work = ref<(WorkRow & { assets: AssetRow[] }) | null>(null);
const loading = ref(false);
const error = ref('');

/* ---------- 编辑：艺人 / 分类 / 平台 / 标题 ---------- */
const editing = ref(false);
const saving = ref(false);
const saveError = ref('');
const savedTip = ref('');
const options = ref<WorkOptions>({ artists: [], statuses: [], platforms: [] });
const form = reactive({ title: '', artist: '', status: '', platform: '' });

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
    work.value = await api.work(Number(route.params.id));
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
const currentImage = computed(() => (imgIndex.value >= 0 ? (images.value[imgIndex.value] ?? null) : null));
const imgOpen = computed({
  get: () => imgIndex.value >= 0,
  set: (v: boolean) => {
    if (!v) imgIndex.value = -1;
  },
});

function openImage(a: AssetRow) {
  const i = images.value.findIndex((x) => x.id === a.id);
  imgIndex.value = i < 0 ? 0 : i;
}
function nextImage() {
  if (!images.value.length) return;
  imgIndex.value = (imgIndex.value + 1) % images.value.length;
}
function prevImage() {
  if (!images.value.length) return;
  imgIndex.value = (imgIndex.value - 1 + images.value.length) % images.value.length;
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

// 从作品列表点另一个作品时，同一个组件实例不会重新挂载 → 必须自己跟着路由参数重新取数
watch(
  () => route.params.id,
  (id, old) => {
    if (id && id !== old) void loadWork();
  },
);
</script>

<style scoped>
.work-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wh-info { flex: 1; min-width: 0; }
.wh-info h1 { margin: 0 0 4px; }
.wh-actions { display: flex; gap: 8px; align-items: center; }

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
.thumb-cap {
  display: block;
  padding: 6px 8px 0;
  font-size: 12px;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.thumb-sub { display: block; padding: 1px 8px 7px; font-size: 11px; color: var(--text-3); }
</style>

