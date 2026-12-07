<template>
  <header class="hero">
    <button
      v-if="coverAsset"
      type="button"
      class="cover"
      :aria-label="coverTitle"
      :title="coverTitle"
      @click="openCover"
    >
      <img v-if="!coverError" :src="coverSrc" alt="" decoding="async" @error="emit('cover-error')" />
      <span v-else class="cover-ph" aria-hidden="true">{{ coverInitial }}</span>
      <span class="cover-edit" aria-hidden="true"><IconCamera />更换封面</span>
    </button>
    <div v-else class="cover is-empty" aria-hidden="true">
      <span class="cover-ph">{{ coverInitial }}</span>
    </div>

    <div class="hero-main">
      <h1 class="hero-title">{{ work.title }}</h1>
      <p class="hero-artist">{{ work.artist || '未署艺人' }}</p>

      <div class="hero-stats">
        <span class="stat"><IconStack />{{ work.asset_count }} 个资产</span>
        <span v-if="audioCount" class="stat"><IconWaveform />{{ audioCount }} 首音频</span>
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
        :disabled="!playableCount"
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
        @click="rescan"
      >
        <IconArrowsClockwise class="scan-ico" :class="{ 'scan-ico--spin': scanning }" />
        {{ scanning ? '重扫中…' : '重扫本作品' }}
      </UiButton>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { AssetRow, TagRef, WorkRow } from '../../api';
import { fmtDuration, fmtSize } from '../../utils';
import UiButton from '../ui/UiButton.vue';
import WorkTagEditor from './WorkTagEditor.vue';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconArrowsClockwise from '~icons/ph/arrows-clockwise';
import IconCalendarBlank from '~icons/ph/calendar-blank';
import IconCamera from '~icons/ph/camera';
import IconClock from '~icons/ph/clock';
import IconFolder from '~icons/ph/folder';
import IconHardDrives from '~icons/ph/hard-drives';
import IconPencilSimple from '~icons/ph/pencil-simple';
import IconPlayFill from '~icons/ph/play-fill';
import IconStack from '~icons/ph/stack';
import IconWaveform from '~icons/ph/waveform';

/**
 * 作品详情顶部：封面、标题 / 艺人 / 基础信息、标签、目录入口与主要操作。
 * 纯展示 + 交互转发：封面图片状态、编辑开关、扫描状态都由页面传入，动作以事件抛回。
 */
const props = defineProps<{
  work: WorkRow;
  coverAsset: AssetRow | null;
  coverSrc: string;
  coverTitle: string;
  coverError: boolean;
  coverInitial: string;
  audioCount: number;
  totalSize: number;
  playableCount: number;
  scanning: boolean;
  editing: boolean;
}>();

const emit = defineEmits<{
  'open-cover': [];
  'cover-error': [];
  'reveal-folder': [];
  'play-all': [];
  'toggle-edit': [];
  'rescan': [];
  'tags-updated': [tags: TagRef[]];
}>();

const workPath = computed(() => props.work.folder_path ?? '');

function openCover() {
  emit('open-cover');
}
function revealFolder() {
  emit('reveal-folder');
}
function playAll() {
  emit('play-all');
}
function toggleEdit() {
  emit('toggle-edit');
}
function rescan() {
  emit('rescan');
}
function onTagsUpdated(tags: TagRef[]) {
  emit('tags-updated', tags);
}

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
</script>

<style scoped>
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
  background: color-mix(in srgb, var(--scrim) 62%, transparent);
  color: var(--scrim-ink);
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
  color: var(--scrim-ink);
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
/* 徽标里的文字是自由文本，太长时换行而不是把信息区撑破 */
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

/* ---------- 容器变窄时：操作换行、封面缩小 ---------- */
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
@container (max-width: 460px) {
  .hero {
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 12px;
    padding: 14px;
  }
  .hero-title { font-size: 21px; }
}
</style>
