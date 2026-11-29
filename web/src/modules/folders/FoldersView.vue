<template>
  <section class="page" :class="{ 'has-batch': selCount > 0 }">
    <header class="head">
      <h2 class="ttl">文件夹</h2>
      <div class="roots" v-if="info?.roots.length">
        <button
          v-for="r in info.roots"
          :key="r.path"
          class="root"
          :class="{ on: isUnder(current, r.path) }"
          :title="r.path"
          @click="go(r.path)"
        >
          {{ shortPath(r.path) }}
        </button>
      </div>
      <div class="head-tools">
        <label class="reparse" title="默认不读：文件没变就复用库里已存的元数据。勾上会重新打开每个音频文件（13GB 母带要几十秒）">
          <input type="checkbox" v-model="reparseAudio" :disabled="scanning" />
          <span>重读元数据</span>
        </label>
        <UiButton size="sm" variant="ghost" :disabled="scanning" title="只重读发生变动的作品" @click="doScan('incremental')">
          <IconScan /><span>增量</span>
        </UiButton>
        <UiButton size="sm" variant="ghost" :disabled="scanning" title="清空并完全重建索引" @click="doScan('full')">
          <IconFull /><span>全量</span>
        </UiButton>
      </div>
    </header>

    <div class="boot" v-if="info && !info.roots.length">
      <p class="boot-tip">还没有资料库。选一个文件夹打开它，再把里面的目录「标为资料库」。</p>
      <div class="boot-row">
        <UiButton size="sm" @click="pickOpen = true">
          <IconPick /><span>选择文件夹…</span>
        </UiButton>
        <span class="boot-cur" v-if="current">{{ current }}</span>
      </div>
      <p class="boot-tip dim">打开以后，用每行末尾的按钮把目录标成「资料库 / 分类 / 歌曲」；整盘也能当一个库。</p>
    </div>

    <ScanToast :result="scanResult" @close="scanResult = null">
      {{ scanResult?.mode === 'full' ? '全量扫描完成' : '增量扫描完成' }}：作品
      <b>{{ scanResult?.works }}</b> · 文件 <b>{{ scanResult?.files }}</b>
      <template v-if="scanResult?.mode !== 'full'">
        · 变更 <b>{{ scanResult?.changed ?? 0 }}</b> · 复用 <b>{{ scanResult?.reused ?? 0 }}</b> · 移除
        <b>{{ scanResult?.removed ?? 0 }}</b>
      </template>
      · 建议 <b>{{ scanResult?.suggestions?.length ?? 0 }}</b>
      <span class="dim">（{{ scanResult?.durationMs }}ms）</span>
    </ScanToast>

    <div class="pathbar">
      <UiIconButton label="上一级" size="sm" ghost :disabled="!list?.parent" @click="list?.parent && go(list.parent)">
        <IconUp />
      </UiIconButton>
      <UiIconButton label="选择文件夹…" size="sm" ghost @click="pickOpen = true">
        <IconPick />
      </UiIconButton>
      <nav class="crumbs">
        <template v-for="(seg, i) in crumbs" :key="seg.path">
          <span class="cr" :class="{ last: i === crumbs.length - 1 }" @click="go(seg.path)">{{ seg.name }}</span>
          <span class="sl" v-if="i < crumbs.length - 1">/</span>
        </template>
      </nav>
      <UiButton
        v-if="current && !isCurrentRoot"
        size="sm"
        variant="ghost"
        title="把当前目录标为资料库（扫描起点）"
        @click="markPath(current, 'root')"
      >
        标为资料库
      </UiButton>
      <div class="filter">
        <UiSearchInput v-model="filter" size="sm" placeholder="筛选" />
      </div>
    </div>

    <div class="batch-bar" v-if="selCount > 0" :style="batchStyle">
      <span class="dim">已选 <b class="sel-n">{{ selCount }}</b> 项</span>
      <UiButton size="sm" :disabled="scanning" @click="batchSet('category')">标为分类</UiButton>
      <UiButton size="sm" :disabled="scanning" @click="batchSet('song')">标为歌曲</UiButton>
      <UiButton size="sm" :disabled="scanning" @click="batchSet('sub')">标为素材</UiButton>
      <UiButton size="sm" :disabled="scanning" @click="batchSet('root')">标为资料库</UiButton>
      <UiButton size="sm" :disabled="scanning" @click="batchSet('unmarked')">取消标记</UiButton>
      <UiButton size="sm" variant="ghost" @click="clearSel">清空选择</UiButton>
    </div>

    <div class="meta" v-if="list && dirsInView.length">
      <UiCheckbox size="sm" :model-value="allSelected" aria-label="全选当前目录" @update:model-value="toggleAll" />
      <span>{{ dirsInView.length }} 个文件夹<template v-if="fileCount"> · {{ fileCount }} 个文件</template></span>
      <span class="legend">
        层级：<b>资料库</b> › <b>分类</b> › <b>歌曲</b> › <b>素材</b>
        <TooltipRoot>
          <TooltipTrigger as-child>
            <button type="button" class="legend-i" aria-label="层级说明"><IconInfo /></button>
          </TooltipTrigger>
          <TooltipPortal>
            <TooltipContent class="tooltip legend-tip" :side-offset="6">
              <div><b>资料库</b>：你添进来的文件夹，可以有多个</div>
              <div><b>分类</b>：分组文件夹，如「已发布」</div>
              <div><b>歌曲</b>：一首歌一个文件夹</div>
              <div><b>素材</b>：歌里的歌词、封面、分轨、工程</div>
            </TooltipContent>
          </TooltipPortal>
        </TooltipRoot>
      </span>
    </div>

    <div class="list" v-if="list">
      <div
        v-for="e in visible"
        :key="e.path"
        class="row"
        :class="{ sel: selected.has(e.path), dir: e.isDir }"
        @click="e.isDir && go(e.path)"
      >
        <UiCheckbox
          v-if="e.isDir"
          size="sm"
          :model-value="selected.has(e.path)"
          @click.stop
          @update:model-value="(v) => toggleSel(e.path, v)"
        />
        <span v-else class="cb-sp"></span>

        <span class="ico" :class="{ 'is-dir': e.isDir }">
          <component :is="e.isDir ? IconFolder : IconFile" />
        </span>
        <span class="name" :title="e.name">{{ e.name }}</span>
        <span v-if="!e.isDir" class="size">{{ fmtSize(e.size) }}</span>

        <template v-if="e.isDir">
          <span class="lvl" :class="'lv-' + (e.level || 'unmarked')">
            <i class="dot"></i>{{ levelShort(e.level) }}
          </span>

          <span
            class="sug"
            v-if="e.level === 'unmarked' && suggestionMap[e.path]"
            :title="suggestionMap[e.path].reason"
            @click.stop="markPath(e.path, suggestionMap[e.path].kind === 'song' ? 'song' : 'category')"
          >
            疑似{{ suggestionMap[e.path].kind === 'song' ? '歌曲' : '分类' }}
          </span>

          <span class="acts" @click.stop>
            <router-link v-if="e.workId" :to="`/work/${e.workId}`" class="ui-icon-btn ui-icon-btn--sm ui-icon-btn--ghost" title="查看作品">
              <IconEye />
            </router-link>
            <template v-if="e.level === 'unmarked'">
              <UiButton size="xs" variant="ghost" title="标为资料库" @click="markPath(e.path, 'root')">资料库</UiButton>
              <UiButton size="xs" variant="ghost" title="标为分类" @click="markPath(e.path, 'category')">分类</UiButton>
              <UiButton size="xs" variant="ghost" title="标为歌曲" @click="markPath(e.path, 'song')">歌曲</UiButton>
              <UiButton size="xs" variant="ghost" title="标为素材" @click="markPath(e.path, 'sub')">素材</UiButton>
            </template>
            <UiButton v-else size="xs" variant="ghost" @click="unmark(e.path)">取消标记</UiButton>
          </span>
        </template>
      </div>

      <UiEmpty v-if="!visible.length">
        <template #icon><IconFolder class="ui-empty-ico" /></template>
        <span>{{ filter ? '没有匹配的文件夹' : '空目录' }}</span>
      </UiEmpty>
    </div>
    <!-- 引导条已经在解释「还没有资料库」，这里不再重复说一遍 -->
    <UiEmpty v-else-if="!info || info.roots.length">
      <template #icon><IconFolder class="ui-empty-ico" /></template>
      <span>选择一个资料库开始浏览</span>
    </UiEmpty>

    <PathPicker v-model:open="pickOpen" :start="current" @pick="onPick" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { TooltipContent, TooltipPortal, TooltipRoot, TooltipTrigger } from 'reka-ui';
import IconFolder from '~icons/ph/folder';
import IconFile from '~icons/ph/file';
import IconUp from '~icons/ph/arrow-up-left';
import IconEye from '~icons/ph/eye';
import IconScan from '~icons/ph/arrows-clockwise';
import IconFull from '~icons/ph/database';
import IconPick from '~icons/ph/folder-open';
import IconInfo from '~icons/ph/info';
import PathPicker from '../../components/PathPicker.vue';
import ScanToast from '../../components/ScanToast.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import {
  api,
  type FolderLevel,
  type FsList,
  type HierarchyInfo,
  type HierarchySuggestion,
  type ScanResult,
} from '../../api';
import { fmtSize } from '../../utils';
import { usePlayerStore } from '../../stores/player';
import { useBlockingStore } from '../../stores/blocking';
import { trackScanProgress } from '../../composables/scanProgress';

const player = usePlayerStore();
const blocking = useBlockingStore();

const info = ref<HierarchyInfo | null>(null);
const list = ref<FsList | null>(null);
const current = ref('');
const filter = ref('');
const scanning = ref(false);
/** 「重读元数据」：默认 false（复用库里已存的元数据），只有需要强制刷新时才勾 */
const reparseAudio = ref(false);
const scanResult = ref<ScanResult | null>(null);
const selected = reactive(new Set<string>());
const pickOpen = ref(false);

const LEVEL_LABEL: Record<string, string> = {
  root: '资料库',
  category: '分类',
  song: '歌曲',
  sub: '素材',
  unmarked: '未标记',
};

function levelShort(level?: FolderLevel | null): string {
  return LEVEL_LABEL[level ?? 'unmarked'] ?? '未标记';
}

function norm(p: string): string {
  return (p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function isUnder(path: string, root: string): boolean {
  const p = norm(path);
  const r = norm(root);
  return p === r || p.startsWith(r + '/');
}

function samePath(a: string, b: string): boolean {
  return norm(a) === norm(b);
}

function shortPath(p: string): string {
  const parts = (p || '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

const crumbs = computed(() => {
  const out: { name: string; path: string }[] = [];
  if (!current.value) return out;
  const root = (info.value?.roots ?? [])
    .filter((r) => isUnder(current.value, r.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  if (!root) return [{ name: shortPath(current.value), path: current.value }];
  out.push({ name: shortPath(root.path), path: root.path });
  const rel = current.value.split(/[\\/]/).filter(Boolean);
  const base = root.path.split(/[\\/]/).filter(Boolean);
  const relSegs = rel.slice(base.length);
  let acc = root.path.replace(/[\\/]+$/, '');
  for (const seg of relSegs) {
    acc = acc + '\\' + seg;
    out.push({ name: seg, path: acc });
  }
  return out;
});

const isCurrentRoot = computed(() =>
  (info.value?.roots ?? []).some((r) => samePath(r.path, current.value)),
);

const dirsInView = computed(() => (list.value?.entries ?? []).filter((e) => e.isDir));

const fileCount = computed(() => (list.value?.entries ?? []).filter((e) => !e.isDir).length);

const visible = computed(() => {
  const kw = filter.value.trim().toLowerCase();
  const items = list.value?.entries ?? [];
  return kw ? items.filter((e) => e.name.toLowerCase().includes(kw)) : items;
});

const selCount = computed(() => selected.size);

const allSelected = computed(() => {
  const dirs = dirsInView.value;
  if (!dirs.length) return false;
  return dirs.every((e) => selected.has(e.path));
});

const suggestionMap = computed<Record<string, HierarchySuggestion>>(() => {
  const map: Record<string, HierarchySuggestion> = {};
  for (const s of info.value?.suggestions ?? []) map[s.path] = s;
  return map;
});

const batchStyle = computed(() => ({ bottom: player.current ? '96px' : '22px' }));

async function loadInfo() {
  info.value = await api.hierarchy();
}

async function loadList(path: string) {
  if (!path) return;
  list.value = await api.fsList(path);
  current.value = list.value.path || path;
}

async function go(path: string) {
  clearSel();
  filter.value = '';
  await loadList(path);
}

async function doScan(mode: 'incremental' | 'full') {
  if (scanning.value) return;
  scanning.value = true;
  const stop = trackScanProgress();
  try {
    await blocking.run(
      {
        label: mode === 'full' ? '正在全量重建索引…' : '正在增量扫描…',
        detail: reparseAudio.value
          ? '已勾选「重读元数据」：会重新打开每个音频文件，大工程可能要几十秒'
          : mode === 'full'
            ? '未变的文件复用库里已存的元数据，只有新增/改动的才读文件'
            : '只重读发生变动的作品',
      },
      async () => {
        scanResult.value = await api.scan(mode, { reparseAudio: reparseAudio.value });
        await loadInfo();
        if (current.value) await loadList(current.value);
      }
    );
  } finally {
    stop();
    scanning.value = false;
  }
}

async function afterChange() {
  // 标记/取消标记会连带一次增量扫描：库里作品一多就是几百毫秒到数秒的沉默，
  // 所以整段包进全屏等待，避免用户以为没点到而重复点
  await blocking.run({ label: '正在更新索引…', detail: '标记已保存，正在重算作品列表' }, async () => {
    await loadInfo();
    if (current.value) await loadList(current.value);
    try {
      scanResult.value = await api.scan('incremental');
      await loadInfo();
    } catch {
      /* 扫描失败不影响标记结果 */
    }
  });
}

async function markPath(path: string, level: FolderLevel) {
  await api.tag([{ path, level }]);
  await afterChange();
}

/** 首启引导：选目录对话框选完后打开它 */
async function onPick(path: string) {
  try {
    await go(path);
  } catch (e) {
    window.alert('打不开：' + (e as Error).message);
  }
}

async function unmark(path: string) {
  await api.untag(path);
  await afterChange();
}

async function batchSet(level: FolderLevel) {
  if (!selected.size) return;
  const items = [...selected].map((path) => ({ path, level }));
  await api.tag(items);
  clearSel();
  await afterChange();
}

function toggleSel(path: string, v: boolean | 'indeterminate') {
  if (v === true) selected.add(path);
  else selected.delete(path);
}

function toggleAll(v: boolean | 'indeterminate') {
  if (v === true) {
    for (const e of dirsInView.value) selected.add(e.path);
  } else {
    selected.clear();
  }
}

function clearSel() {
  selected.clear();
}

onMounted(async () => {
  try {
    await loadInfo();
    const first = info.value?.roots[0]?.path;
    if (first) await loadList(first);
  } catch {
    /* 首屏失败时保持空态 */
  }
});
</script>

<style scoped>
/* ---------- 顶部一行 ---------- */
.head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.ttl {
  margin: 0;
  font-size: var(--fs-title);
  font-weight: var(--fw-semibold);
  letter-spacing: -0.01em;
}
.boot {
  margin-bottom: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface);
}
.boot-tip {
  margin: 0 0 8px;
  color: var(--text-2);
  font-size: var(--fs-sm);
}
.boot-tip:last-child {
  margin: 8px 0 0;
}
.boot-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.boot-cur {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.roots {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
}
.root {
  flex: none;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 4px 10px;
  border-radius: var(--r-full);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.root:hover {
  border-color: var(--accent);
  color: var(--text);
}
.root.on {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.head-tools {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}
.reparse {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-right: 2px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  cursor: pointer;
  user-select: none;
}
.reparse input {
  accent-color: var(--accent);
  cursor: pointer;
}
.reparse:hover {
  color: var(--text-2);
}

/* ---------- 路径栏 ---------- */
.pathbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  margin-bottom: 10px;
}
.crumbs {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 1px;
  overflow: hidden;
  white-space: nowrap;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.cr {
  padding: 2px 5px;
  border-radius: 5px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cr:hover {
  background: var(--surface-2);
  color: var(--text);
}
.cr.last {
  color: var(--text);
  font-weight: 500;
}
.sl {
  color: var(--text-3);
  padding: 0 1px;
}
.filter {
  flex: none;
  width: 150px;
}

/* ---------- 列表头 ---------- */
.meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  margin: 0 2px 8px;
}
.legend {
  margin-left: auto;
  letter-spacing: 0.01em;
}
.legend-i {
  display: inline-flex;
  align-items: center;
  margin-left: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-3);
  cursor: help;
  vertical-align: middle;
}
.legend-i:hover {
  color: var(--accent);
}
.legend-tip {
  font-size: var(--fs-xs);
  line-height: 1.8;
  color: var(--tooltip-text);
}
/* 气泡是反色背景，必须跟随 --tooltip-text，否则加粗词在浅色主题下几乎不可见 */
.legend-tip b {
  color: inherit;
  font-weight: 700;
}

/* ---------- 列表 ---------- */
.list {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  padding: 0 14px;
  border-bottom: 1px solid var(--border);
}
.row:last-child {
  border-bottom: 0;
}
.row.dir {
  cursor: pointer;
}
.row.dir:hover {
  background: var(--surface-2);
}
.row.sel {
  background: var(--accent-weak);
}
.ico {
  flex: none;
  display: inline-flex;
  font-size: 15px;
  color: var(--text-3);
}
.ico.is-dir {
  color: color-mix(in srgb, var(--accent) 75%, var(--text-3));
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-md);
}
.size {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.lvl {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: 70px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.lvl .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-3);
}
.lv-root {
  color: var(--accent);
}
.lv-root .dot {
  background: var(--accent);
}
.lv-category .dot {
  background: #3b82f6;
}
.lv-song .dot {
  background: #10b981;
}
.lv-sub .dot {
  background: #8b5cf6;
}
.sug {
  flex: none;
  font-size: var(--fs-xs);
  color: #d97706;
  text-decoration: underline dashed;
  text-underline-offset: 3px;
  cursor: pointer;
}
.acts {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
}
.cb-sp {
  flex: none;
  width: 16px;
}

/* ---------- 批量条（深色毛玻璃胶囊） ---------- */
.batch-bar {
  position: fixed;
  left: calc(50% + 110px);
  transform: translateX(-50%);
  z-index: 40;
  max-width: min(860px, calc(100vw - 40px));
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 9px 14px;
  border-radius: 999px;
  background: rgba(24, 27, 33, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.38), 0 2px 8px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(16px) saturate(1.5);
  -webkit-backdrop-filter: blur(16px) saturate(1.5);
  color: #fff;
}
.batch-bar .dim {
  color: rgba(255, 255, 255, 0.86);
}
.batch-bar .sel-n {
  color: #fff;
}
.batch-bar :deep(.ui-btn) {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(255, 255, 255, 0.3);
  color: #fff;
}
.batch-bar :deep(.ui-btn:hover:not(:disabled)) {
  background: rgba(255, 255, 255, 0.3);
  color: #fff;
}
.batch-bar :deep(.ui-btn--ghost) {
  background: transparent;
  border-color: rgba(255, 255, 255, 0.5);
}
.batch-bar :deep(.ui-btn--ghost:hover:not(:disabled)) {
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
}
@media (max-width: 900px) {
  .batch-bar {
    left: 50%;
  }
}
.page.has-batch {
  padding-bottom: 84px;
}
</style>
