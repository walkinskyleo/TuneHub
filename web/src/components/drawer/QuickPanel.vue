<template>
  <div class="qp">
    <button type="button" class="qp-search" @click="openSearchFromPanel">
      <IconSearch class="qp-search-ico" />
      <span class="qp-search-text">搜索作品、艺人、标签…</span>
    </button>

    <section class="qp-sec">
      <h3 class="qp-sec-title">常用</h3>
      <div class="qp-grid">
        <button
          v-for="item in SHORTCUTS"
          :key="item.to"
          type="button"
          class="qp-entry"
          :title="item.label"
          @click="goAndClose(item.to)"
        >
          <component :is="item.icon" class="qp-entry-ico" />
          <span class="qp-entry-label">{{ item.label }}</span>
        </button>
      </div>
    </section>

    <section class="qp-sec">
      <div class="qp-sec-head">
        <h3 class="qp-sec-title">最近编辑</h3>
        <button type="button" class="qp-more" @click="goAndClose('/works')">全部作品</button>
      </div>

      <p v-if="recentLoading" class="qp-empty">读取中…</p>
      <p v-else-if="!recent.length" class="qp-empty">还没有作品</p>
      <div v-else class="qp-recent">
        <button
          v-for="w in recent"
          :key="w.id"
          type="button"
          class="qp-work"
          :title="w.title"
          @click="goAndClose(`/work/${w.id}`)"
        >
          <span class="qp-cover">
            <img
              v-if="w.cover_asset_id"
              :src="api.thumbUrl(w.cover_asset_id, 128)"
              alt=""
              loading="lazy"
              decoding="async"
            />
            <IconMusic v-else />
          </span>
          <span class="qp-work-title">{{ w.title }}</span>
          <span class="qp-work-sub">{{ w.artist || '未署艺人' }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import IconMusic from '~icons/ph/music-notes';
import IconHouse from '~icons/ph/house';
import IconWaveform from '~icons/ph/waveform';
import IconNotebook from '~icons/ph/notebook';
import IconFolders from '~icons/ph/folders';
import IconTasks from '~icons/ph/list-checks';
import IconGear from '~icons/ph/gear-six';
import IconSearch from '~icons/ph/magnifying-glass';
import { api, type WorkRow } from '../../api';
import { closeDrawer, drawerOpen } from '../../stores/drawer';
import { openSearch } from '../../stores/nav';

const router = useRouter();

/** 常用入口：路由即入口，不新增页面 */
const SHORTCUTS = [
  { label: '主页', to: '/', icon: IconHouse },
  { label: '作品', to: '/works', icon: IconMusic },
  { label: '音频', to: '/audio', icon: IconWaveform },
  { label: '文本', to: '/text', icon: IconNotebook },
  { label: '文件夹', to: '/folders', icon: IconFolders },
  { label: '任务', to: '/tasks', icon: IconTasks },
  { label: '设置', to: '/settings', icon: IconGear },
];

/* 最近编辑：抽屉打开时才拉一次，拉不到就留空，不打断操作 */
const recent = ref<WorkRow[]>([]);
const recentLoading = ref(false);
let recentLoaded = false;

async function loadRecent() {
  recentLoading.value = true;
  try {
    const page = await api.works({ sort: 'updated', dir: 'desc', limit: 6 });
    recent.value = page.items;
    recentLoaded = true;
  } catch {
    /* 离线 / 后端未就绪时保持空态 */
  } finally {
    recentLoading.value = false;
  }
}

/* 视图只在抽屉打开时挂载，所以要在挂载时就判断一次（immediate） */
watch(
  drawerOpen,
  (open) => {
    if (open && !recentLoaded && !recentLoading.value) void loadRecent();
  },
  { immediate: true },
);

function goAndClose(to: string) {
  closeDrawer();
  void router.push(to);
}

function openSearchFromPanel() {
  closeDrawer();
  openSearch();
}
</script>

<style scoped>
.qp-search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0 12px;
  height: var(--h-md);
  margin-bottom: 16px;
  border: var(--border-w) solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-sm);
  text-align: left;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
.qp-search:hover {
  background: var(--surface-3);
  color: var(--text);
}
.qp-search:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow: var(--ring);
}
.qp-search-ico {
  flex: none;
  font-size: 15px;
  opacity: 0.8;
}
.qp-search-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.qp-sec + .qp-sec {
  margin-top: 18px;
}
.qp-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.qp-sec-title {
  margin: 0 0 8px;
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.04em;
  color: var(--text-3);
}
.qp-more {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--text-3);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.qp-more:hover {
  color: var(--accent);
}

.qp-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: 6px;
}
.qp-entry {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px 6px;
  border: 0;
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
  transition: background 0.15s, color 0.15s, transform 0.12s;
}
.qp-entry:hover {
  background: var(--surface-3);
  color: var(--text);
}
.qp-entry:active {
  transform: scale(0.97);
}
.qp-entry-ico {
  font-size: 20px;
}
.qp-entry-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.qp-recent {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 10px;
}
.qp-work {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.qp-cover {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  width: 100%;
  margin-bottom: 3px;
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 20px;
  overflow: hidden;
  transition: background 0.15s, box-shadow 0.15s;
}
.qp-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.qp-work:hover .qp-cover {
  background: var(--surface-3);
  box-shadow: var(--elev-1);
}
.qp-work:focus-visible {
  outline: none;
}
.qp-work:focus-visible .qp-cover {
  box-shadow: var(--ring);
}
.qp-work-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  color: var(--text);
}
.qp-work-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.qp-empty {
  margin: 4px 0 0;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
</style>
