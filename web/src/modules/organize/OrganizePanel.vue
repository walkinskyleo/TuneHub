<template>
  <section class="opanel">
    <div class="op-tools">
      <div class="op-modes" role="tablist" aria-label="整理视图">
        <button type="button" class="op-mode" :class="{ on: mode === 'issues' }" @click="setMode('issues')">
          问题 <b>{{ stats?.issues ?? 0 }}</b>
        </button>
        <button type="button" class="op-mode" :class="{ on: mode === 'trash' }" @click="setMode('trash')">
          回收站 <b>{{ trashCount }}</b>
        </button>
      </div>

      <template v-if="mode === 'issues'">
        <UiButton size="sm" :variant="stats ? 'default' : 'primary'" :disabled="busy" @click="runScan">
          {{ busy ? '体检中…' : stats ? '重新体检' : '开始体检' }}
        </UiButton>

        <div class="op-chips">
          <button type="button" class="op-chip" :class="{ on: active === null }" @click="clearFilter">
            全部 <b>{{ stats?.issues ?? 0 }}</b>
          </button>
          <button
            v-for="d in detectors"
            :key="d.id"
            type="button"
            class="op-chip"
            :class="{ on: active === d.id, empty: !counts[d.id] }"
            @click="toggle(d.id)"
          >
            {{ d.name }} <b>{{ counts[d.id] ?? 0 }}</b>
          </button>
        </div>

        <span class="op-sum">{{ summary }}</span>

        <UiPopover v-if="batches.length" side="top" align="end">
          <template #trigger>
            <button type="button" class="op-history">最近整理</button>
          </template>
          <div class="op-batch-list">
            <div v-for="b in batches.slice(0, 5)" :key="b.batchId" class="op-batch">
              <span class="op-batch-text">{{ batchLabel(b) }}</span>
              <button v-if="!b.undone" type="button" class="op-batch-undo" @click="undo(b.batchId)">撤销</button>
              <span v-else class="op-batch-done">已撤销</span>
            </div>
          </div>
        </UiPopover>
      </template>

      <template v-else>
        <span class="op-sum">共 {{ trashCount }} 个 · {{ sizeText(trashSize) }}</span>
        <span class="op-bar-gap" />
        <button
          v-if="trashCount"
          type="button"
          class="op-link is-danger"
          :class="{ armed: confirmEmpty === 'all' }"
          @click="armEmpty('all')"
        >
          {{ confirmEmpty === 'all' ? '确认清空（进系统回收站）' : '清空回收站' }}
        </button>
      </template>
    </div>

    <ScrollArea class="op-body">
      <!-- 体检问题 -->
      <div v-if="mode === 'issues'" class="op-list">
        <p v-if="error" class="op-notice is-error">{{ error }}</p>
        <p v-else-if="busy && !stats" class="op-notice">正在体检…</p>

        <div v-else-if="!stats" class="op-intro">
          <IconBroom class="op-intro-ico" />
          <div class="op-intro-text">
            <b>还没体检过</b>
            <span>列出空目录、空文件、名字不规范、重复文件和套得太深的目录。只读，不会动任何文件。</span>
          </div>
          <UiButton variant="primary" @click="runScan">开始体检</UiButton>
        </div>

        <p v-else-if="stats && !stats.roots.length" class="op-notice">
          还没有资料库。先在文件夹页标记一个资料库目录，再回来体检。
        </p>
        <p v-else-if="stats && stats.truncated" class="op-notice">
          问题太多，这里只列出前 {{ stats.shown }} 条（共 {{ stats.issues }} 条）。
        </p>

        <UiEmpty v-if="!busy && !error && stats && stats.roots.length && !rows.length">
          <template #icon><IconBroom class="ui-empty-ico" /></template>
          <span>没发现问题</span>
        </UiEmpty>

        <article v-for="row in rows" :key="row.key" class="op-item">
          <UiCheckbox
            class="op-check"
            size="sm"
            :model-value="isRowSelected(row)"
            :aria-label="row.name"
            @update:model-value="toggleRow(row)"
          />

          <!-- 单条问题 -->
          <div v-if="row.kind === 'single'" class="op-line">
            <span class="op-badge" :class="`is-${row.level}`">{{ LEVEL_TEXT[row.level] }}</span>
            <span class="op-text">
              <span class="op-reason">{{ row.reason }}</span>
              <span class="op-where">
                <span class="op-dir">{{ row.dir }}\</span><span class="op-name">{{ row.name }}</span>
              </span>
            </span>
            <span class="op-det">{{ detectorName(row.detector) }}</span>
            <UiIconButton class="op-reveal" label="打开本地文件夹" size="sm" ghost @click="openLocally(row.path)">
              <IconFolderOpen />
            </UiIconButton>
          </div>

          <!-- 一组重复文件 -->
          <div v-else class="op-group">
            <div class="op-line">
              <span class="op-badge is-check">需确认</span>
              <span class="op-text">
                <span class="op-reason">{{ row.reason }}</span>
                <span class="op-sub">每份 {{ sizeText(row.size) }}</span>
              </span>
              <span class="op-det">{{ detectorName(row.detector) }}</span>
            </div>
            <ul class="op-members">
              <li v-for="m in row.members ?? []" :key="m.path" class="op-member">
                <input
                  class="op-radio"
                  type="radio"
                  :name="`keep-${row.key}`"
                  :checked="keeperOf(row) === m.path"
                  :aria-label="`保留 ${m.name}`"
                  @change="setKeeper(row, m.path)"
                />
                <span class="op-flag" :class="{ 'is-keep': keeperOf(row) === m.path }">
                  {{ keeperOf(row) === m.path ? '保留' : '删除' }}
                </span>
                <span class="op-where">
                  <span class="op-dir">{{ m.dir }}\</span><span class="op-name">{{ m.name }}</span>
                </span>
                <UiIconButton class="op-reveal" label="打开本地文件夹" size="sm" ghost @click="openLocally(m.path)">
                  <IconFolderOpen />
                </UiIconButton>
              </li>
            </ul>
          </div>
        </article>
      </div>

      <!-- 回收站 -->
      <div v-else class="op-list">
        <p v-if="trashBusy && !trash" class="op-notice">正在读取回收站…</p>

        <div v-else-if="!trashCount" class="op-intro">
          <IconTrash class="op-intro-ico" />
          <div class="op-intro-text">
            <b>回收站是空的</b>
            <span>整理时删掉的文件会先放到这里。清空时会交给系统回收站，不是直接删。</span>
          </div>
        </div>

        <template v-else>
          <section v-for="b in trash?.batches ?? []" :key="b.batchId" class="op-tgroup">
          <div class="op-tgroup-head">
            <span class="op-tgroup-time">{{ timeText(b.createdAt) }}</span>
            <span class="op-tgroup-meta">{{ b.items.length }} 个 · {{ sizeText(b.size) }}</span>
            <span class="op-bar-gap" />
            <button type="button" class="op-link" @click="undo(b.batchId)">还原整批</button>
            <button
              type="button"
              class="op-link is-danger"
              :class="{ armed: confirmEmpty === b.batchId }"
              @click="armEmpty(b.batchId)"
            >
              {{ confirmEmpty === b.batchId ? '确认清空' : '清空' }}
            </button>
          </div>
          <ul class="op-titems">
            <li v-for="it in b.items" :key="it.id" class="op-titem">
              <span class="op-tsize">{{ sizeText(it.size) || '—' }}</span>
              <span class="op-where">
                <span class="op-dir">{{ pathParts(it.fromPath).dir }}\</span><span class="op-name">{{ pathParts(it.fromPath).name }}</span>
              </span>
              <span v-if="!it.exists" class="op-missing">已不在</span>
              <button v-else type="button" class="op-link" @click="restoreTrash([it.id])">还原</button>
              <UiIconButton class="op-reveal" label="打开本地文件夹" size="sm" ghost @click="openLocally(it.toPath)">
                <IconFolderOpen />
              </UiIconButton>
            </li>
          </ul>
          </section>
        </template>
      </div>
    </ScrollArea>

    <div v-if="mode === 'issues' && selectedCount" class="op-bar">
      <UiCheckbox
        size="sm"
        :model-value="allSelected ? true : 'indeterminate'"
        aria-label="全选"
        @update:model-value="toggleAll"
      />
      <span class="op-sel">已选 <b>{{ selectedCount }}</b> 项</span>
      <span class="op-bar-gap" />
      <UiButton variant="ghost" size="sm" @click="clearSelection">清空</UiButton>
      <UiButton variant="primary" size="sm" @click="openPlan">预览并修复</UiButton>
    </div>

    <OrganizePlanDialog v-model:open="planOpen" :plan="plan" :busy="applying" @apply="applyCurrentPlan" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import IconBroom from '~icons/ph/broom';
import IconFolderOpen from '~icons/ph/folder-open';
import IconTrash from '~icons/ph/trash';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiPopover from '../../components/ui/UiPopover.vue';
import OrganizePlanDialog from './OrganizePlanDialog.vue';
import { reveal } from '../../control';
import { pathParts, useOrganize } from './useOrganize';
import type { OrganizeBatch } from '../../api/types';

const {
  busy,
  error,
  detectors,
  stats,
  active,
  counts,
  rows,
  summary,
  selectedCount,
  plan,
  planOpen,
  applying,
  batches,
  mode,
  trash,
  trashBusy,
  trashCount,
  trashSize,
  setMode,
  ensureLoaded,
  runScan,
  toggle,
  clearFilter,
  isRowSelected,
  toggleRow,
  toggleAll,
  clearSelection,
  keeperOf,
  setKeeper,
  openPlan,
  applyCurrentPlan,
  undo,
  restoreTrash,
  emptyTrash,
} = useOrganize();

const LEVEL_TEXT: Record<string, string> = { auto: '可自动', check: '需确认', info: '提醒' };

const allSelected = computed(() => rows.value.length > 0 && rows.value.every((r) => isRowSelected(r)));

/** 清空是两步：第一下变成确认态，4 秒内再点才真的清 */
const confirmEmpty = ref<string | null>(null);
let confirmTimer: ReturnType<typeof setTimeout> | undefined;

function armEmpty(id: string) {
  if (confirmTimer) clearTimeout(confirmTimer);
  if (confirmEmpty.value === id) {
    confirmEmpty.value = null;
    void emptyTrash(id === 'all' ? undefined : id);
    return;
  }
  confirmEmpty.value = id;
  confirmTimer = setTimeout(() => {
    confirmEmpty.value = null;
  }, 4000);
}

onUnmounted(() => {
  if (confirmTimer) clearTimeout(confirmTimer);
});

function detectorName(id: string): string {
  return detectors.value.find((d) => d.id === id)?.name ?? id;
}

function sizeText(n?: number): string {
  if (!n) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function timeText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
}

function batchLabel(b: OrganizeBatch): string {
  return `${timeText(b.createdAt)} · ${b.done} 处`;
}

/** 在资源管理器里看一眼真实文件：目录直接打开，文件打开所在目录并选中 */
function openLocally(path: string) {
  void reveal({ path });
}

// 状态是模块级单例：面板重开不重新拉清单，也不丢体检结果
onMounted(ensureLoaded);
</script>

<style scoped>
.opanel {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

/* 工具行：模式切换 + 体检 + 检测器筛选 + 概要，始终一行 */
.op-tools {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px var(--sp-3) 6px;
  min-width: 0;
}
.op-modes {
  flex: none;
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: var(--r-full);
  background: var(--surface-2);
}
.op-mode {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--r-full);
  background: transparent;
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
  white-space: nowrap;
}
.op-mode b {
  font-weight: var(--fw-medium);
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}
.op-mode.on {
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-sm);
}
.op-chips {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.op-chips::-webkit-scrollbar {
  display: none;
}
.op-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--r-full);
  background: transparent;
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
  white-space: nowrap;
}
.op-chip:hover {
  background: var(--surface-2);
}
.op-chip.on {
  background: var(--accent-weak);
  color: var(--accent);
}
.op-chip b {
  font-weight: var(--fw-medium);
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
}
.op-chip.empty b {
  opacity: 0.4;
}
.op-sum {
  flex: none;
  margin-left: auto;
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.op-history {
  flex: none;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: var(--r-xs);
}
.op-history:hover {
  background: var(--surface-2);
  color: var(--text);
}

.op-body {
  flex: 1 1 0;
  min-height: 0;
}
.op-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 var(--sp-3) 8px;
}

/* 第一次打开：一句说明 + 开始体检 */
.op-intro {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 4px;
  padding: 12px 14px;
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.op-intro-ico {
  flex: none;
  width: 26px;
  height: 26px;
  color: var(--text-3);
}
.op-intro-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.op-intro-text b {
  color: var(--text);
  font-weight: var(--fw-medium);
}

.op-notice {
  margin: 6px 4px;
  padding: 8px 12px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-sm);
}
.op-notice.is-error {
  background: var(--danger-weak);
  color: var(--danger);
}

.op-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 6px 8px;
  border-radius: var(--r-sm);
}
.op-item:hover {
  background: var(--surface-2);
}
.op-check {
  margin-top: 2px;
  flex: none;
}
.op-line {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}
.op-group {
  flex: 1;
  min-width: 0;
}
.op-badge {
  flex: none;
  padding: 1px 8px;
  border-radius: var(--r-full);
  font-size: var(--fs-xs);
  white-space: nowrap;
}
.op-badge.is-auto {
  background: var(--success-weak);
  color: var(--success);
}
.op-badge.is-check {
  background: var(--warn-weak);
  color: var(--warn);
}
.op-badge.is-info {
  background: var(--info-weak);
  color: var(--info);
}
.op-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.op-reason {
  font-size: var(--fs-sm);
  color: var(--text);
}
.op-sub {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.op-where {
  display: flex;
  min-width: 0;
  font-size: var(--fs-xs);
  line-height: 1.45;
}
.op-dir {
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 0 1 auto;
}
.op-name {
  color: var(--text-2);
  flex: none;
  white-space: nowrap;
}
.op-det {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
/* 每行末尾的「打开本地文件夹」 */
.op-reveal {
  flex: none;
  color: var(--text-3);
}
.op-item:hover .op-reveal,
.op-titem:hover .op-reveal,
.op-reveal:hover {
  color: var(--text-2);
}

/* 重复文件的分组成员 */
.op-members {
  list-style: none;
  margin: 2px 0 0;
  padding: 0 0 0 12px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  border-left: 2px solid var(--border);
}
.op-member {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.op-member .op-where {
  flex: 1;
}
/* 选「保留哪一份」的小圆点 */
.op-radio {
  flex: none;
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
}
.op-flag {
  flex: none;
  width: 32px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.op-flag.is-keep {
  color: var(--success);
}

/* 最近整理的下拉 */
.op-batch-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 200px;
}
.op-batch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 6px;
  font-size: var(--fs-xs);
  color: var(--text-2);
}
.op-batch-text {
  white-space: nowrap;
}
.op-batch-undo {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: var(--fs-xs);
  cursor: pointer;
  padding: 0;
}
.op-batch-undo:hover {
  text-decoration: underline;
}
.op-batch-done {
  color: var(--text-3);
}

/* 回收站：一批一组 */
.op-tgroup {
  margin-top: 6px;
  padding: 4px 8px 6px;
  border-radius: var(--r-sm);
}
.op-tgroup:hover {
  background: var(--surface-2);
}
.op-tgroup-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 0 4px;
  font-size: var(--fs-xs);
  color: var(--text-2);
}
.op-tgroup-time {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.op-tgroup-meta {
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.op-titems {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.op-titem {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 2px 0;
}
.op-titem .op-where {
  flex: 1;
}
.op-tsize {
  flex: none;
  width: 64px;
  text-align: right;
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.op-missing {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--danger);
}
.op-link {
  flex: none;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: var(--fs-xs);
  cursor: pointer;
  padding: 0 2px;
}
.op-link:hover {
  text-decoration: underline;
}
.op-link.is-danger {
  color: var(--danger);
}
.op-link.armed {
  padding: 0 6px;
  border-radius: var(--r-xs);
  background: var(--danger-weak);
}

/* 底部批量条 */
.op-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px var(--sp-3) 8px;
  background: var(--surface);
}
.op-sel {
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.op-sel b {
  color: var(--text);
}
.op-bar-gap {
  flex: 1;
}
.ui-empty-ico {
  width: 26px;
  height: 26px;
}
</style>
