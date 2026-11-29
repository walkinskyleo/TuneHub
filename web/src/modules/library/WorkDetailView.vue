<template>
  <section class="page" v-if="work">
    <div class="work-head">
      <div class="wh-info">
        <h1>{{ work.title }}</h1>
        <div class="sub">
          {{ work.artist || '未分类' }} · {{ work.status }} · {{ work.asset_count }} 资产
          · 总时长 {{ fmtDuration(work.total_duration) }}
        </div>
      </div>
      <button class="primary" @click="playAll" :disabled="!playableAssets.length">▶ 播放全部</button>
    </div>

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
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { api, type AssetRow, type WorkRow } from '../../api';
import { usePlayerStore } from '../../stores/player';
import { fileName, fmtDuration, fmtSize, roleLabel } from '../../utils';

const player = usePlayerStore();

const route = useRoute();
const work = ref<(WorkRow & { assets: AssetRow[] }) | null>(null);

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
  const id = Number(route.params.id);
  work.value = await api.work(id);
  try {
    const ext = await api.extTypes();
    const map: Record<string, number> = {};
    for (const t of ext.items) map[t.ext] = t.playable;
    playableExts.value = map;
  } catch {
    // 字典取不到就按 role 判断
  }
});
</script>

<style scoped>
.work-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wh-info { flex: 1; min-width: 0; }
.wh-info h1 { margin: 0 0 4px; }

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
