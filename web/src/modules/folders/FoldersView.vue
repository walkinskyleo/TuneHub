<template>
  <section class="page folders-page">
    <ScanToast :result="scanResult" @close="scanResult = null">
      {{ scanResult?.mode === 'full' ? '全量扫描完成' : '增量扫描完成' }}：作品
      <b>{{ scanResult?.works }}</b> · 文件 <b>{{ scanResult?.files }}</b>
      <template v-if="scanResult?.errors"> · 失败 <b>{{ scanResult.errors }}</b> </template>
      <span class="dim">（{{ scanResult?.durationMs }}ms）</span>
    </ScanToast>

    <FolderHeader
      :crumbs="crumbs"
      :can-go-up="!!current"
      :scanning="scanning"
      :editing="editing"
      :edit-disabled="locked || (!visibleDirs.length && !editing)"
      :organizing="organizing"
      @up="go(list?.parent || '')"
      @navigate="go"
      @scan="scanOpen = true"
      @organize="toggleOrganize"
      @edit="toggleEdit"
    />

    <div class="folders-list-pane">
      <template v-if="virtualMode">
        <FolderToolbar
          v-if="list?.entries?.length"
          v-model="filter"
          :dir-count="visibleDirs.length"
          :file-count="visibleFileCount"
          :locked="locked"
        />

        <div class="notice lock-notice" v-if="locked">
          <IconLock />
          <span>
            这个文件夹属于{{ ownerLabel }}「<b>{{ ownerLock ? shortPath(ownerLock.path) : '' }}</b>」，里面的内容不能再单独标记。
          </span>
        </div>

        <div class="notice" v-if="currentMark?.level === 'work' && !list?.workId">
          <IconWarn />
          <span>这个作品刚刚标记，索引还没生成——稍等片刻刷新，或点一次「扫描…」。</span>
        </div>

        <ScrollArea v-if="visible.length" ref="listSa" class="list-sa">
          <div v-bind="wrapperProps" class="list">
            <FolderRow
              v-for="e in virtualEntries"
              :key="e.path"
              :entry="e"
              :selected="selected.has(e.path)"
              :active="activePath === e.path"
              :editing="editing"
              :locked="locked"
              :owner-label="ownerLabel"
              :category-name="categoryNameOf(e)"
              :menu-items="entryMenu(e)"
              @open="onRowClick(e)"
              @select="(v) => toggleSel(e.path, v)"
            />
          </div>
        </ScrollArea>
        <UiEmpty v-else class="list-empty">
          <template #icon><IconFolder class="ui-empty-ico" /></template>
          <span>{{ filter ? '没有匹配的文件夹' : '空目录' }}</span>
        </UiEmpty>
      </template>

      <ScrollArea v-else class="folder-sa">
        <div class="folder-body">
          <FolderLocalView
            v-if="atLocal"
            :roots="roots"
            :orphans="orphans"
            :scanning="scanning"
            :root-menu="rootMenu"
            :orphan-menu="orphanMenu"
            @go="go"
            @pick-root="openPicker('root')"
          />

          <div class="notice" v-if="info?.invalid?.length">
            <IconWarn />
            <span>有 <b>{{ info.invalid.length }}</b> 个标记指向已不存在的目录，它们不会参与扫描。</span>
            <UiButton size="xs" :disabled="scanning" @click="cleanupInvalid">清理失效标记</UiButton>
          </div>
        </div>
      </ScrollArea>
    </div>

    <FolderBatchBar
      v-if="editing && !atLocal && !locked"
      :sel-count="selCount"
      :dir-count="visibleDirs.length"
      :all-selected="allSelected"
      :scanning="scanning"
      :can-mark="canMark"
      :can-unmark="canUnmark"
      @toggle-all="toggleAll"
      @batch="batchSet"
      @clear="clearSel"
    />

    <PathPicker
      v-model:open="pickOpen"
      :start="pickerStart"
      :anywhere="pickMode === 'root'"
      @pick="onPick"
    />

    <ScanDialog v-model:open="scanOpen" :disabled="scanning" @scan="runScan" />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, reactive, ref, watch, watchEffect } from 'vue';
import { useEventListener, useVirtualList } from '@vueuse/core';
import IconFolder from '~icons/ph/folder';
import IconWarn from '~icons/ph/warning-circle';
import IconLock from '~icons/ph/lock-simple';
import IconTrash from '~icons/ph/trash';
import { useKeepScroll } from '../../composables/useKeepScroll';
import PathPicker from '../../components/PathPicker.vue';
import ScanDialog from './ScanDialog.vue';
import ScanToast from '../../components/ScanToast.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import FolderHeader from './FolderHeader.vue';
import FolderToolbar from './FolderToolbar.vue';
import FolderRow from './FolderRow.vue';
import FolderLocalView from './FolderLocalView.vue';
import FolderBatchBar from './FolderBatchBar.vue';
import type { DropdownMenuItem } from '../../types/menu';
import {
  api,
  type FolderLevel,
  type FsEntry,
  type FsList,
  type HierarchyInfo,
  type ScanResult,
} from '../../api';
import { pushToast } from '../../stores/toast';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import { clearRegion, closeRegion, isRegionView, openRegion, regionViews } from '../../stores/regionViews';
import { useLayoutStore } from '../../stores/layout';
import OrganizePanel from '../organize/OrganizePanel.vue';
import { errorText, fileMenuItems, folderMenuItems, openFileDetail, openWork } from '../../control';
import { useBlockingStore } from '../../stores/blocking';
import { trackScanProgress } from '../../composables/scanProgress';
import { shortPath, uiLevel } from './folderDisplay';

const blocking = useBlockingStore();
const meta = useLibraryMetaStore();
const layout = useLayoutStore();

/** 底部面板现在装的是不是整理（按钮高亮用）；面板被收起也算没开 */
const organizing = computed(() => isRegionView('panel', OrganizePanel) && layout.isRegionOn('panel'));

/** 页头「整理」：没开就开面板，开着就收起 */
function toggleOrganize() {
  if (organizing.value) {
    closeRegion('panel');
    return;
  }
  // 面板太矮看不下列表，第一次打开给到 38%
  if (layout.sizes.panel < 34) layout.setSizes({ panel: 38 });
  openRegion('panel', { title: '整理', component: OrganizePanel });
}

const info = ref<HierarchyInfo | null>(null);
const list = ref<FsList | null>(null);
/** 空串 = 「本地」视图（列出所有资料库根目录）；否则是当前浏览的绝对路径 */
const current = ref('');
const filter = ref('');
const scanning = ref(false);
/** 扫描对话框：模式与「重读元数据」都在里面选，页面上只留一个入口按钮 */
const scanOpen = ref(false);
const scanResult = ref<ScanResult | null>(null);
const selected = reactive(new Set<string>());
const editing = ref(false);
const pickOpen = ref(false);
/** 选目录对话框的用途：'root' = 添加资料库（留在本地），'browse' = 直接打开 */
const pickMode = ref<'root' | 'browse'>('browse');

const roots = computed(() => info.value?.roots ?? []);
const atLocal = computed(() => !current.value);
const pickerStart = computed(() => (pickMode.value === 'root' ? '' : current.value));

function norm(p: string): string {
  return (p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function isUnder(path: string, root: string): boolean {
  const p = norm(path);
  const r = norm(root);
  return p === r || p.startsWith(r + '/');
}

const crumbs = computed(() => {
  const out: { name: string; path: string }[] = [{ name: '本地', path: '' }];
  if (!current.value) return out;
  const root = (info.value?.roots ?? [])
    .filter((r) => isUnder(current.value, r.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  if (!root) {
    out.push({ name: shortPath(current.value), path: current.value });
    return out;
  }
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

const visible = computed(() => {
  const kw = filter.value.trim().toLowerCase();
  const items = list.value?.entries ?? [];
  return kw ? items.filter((e) => e.name.toLowerCase().includes(kw)) : items;
});

const visibleDirs = computed(() => visible.value.filter((e) => e.isDir));
const visibleFileCount = computed(() => visible.value.length - visibleDirs.value.length);

/** 与 FolderRow.vue 里 `.row` 的 height 保持一致；改行高时必须同时改这里，否则虚拟滚动会漂移 */
const ROW_H = 46;
const listSa = ref<InstanceType<typeof ScrollArea> | null>(null);
const listView = computed(() => listSa.value?.view ?? null);
const {
  list: virtualRows,
  wrapperProps,
  containerProps,
  scrollTo,
} = useVirtualList(visible, { itemHeight: ROW_H, overscan: 8 });
const virtualEntries = computed(() => virtualRows.value.map((r) => r.data));

/** ScrollArea 内部那层才是真滚动视口；空态→有数据时容器会换，必须跟着 ref 走 */
watchEffect(() => {
  const el = listView.value;
  if (el) containerProps.ref.value = el;
});
useEventListener(listView, 'scroll', () => containerProps.onScroll(), { passive: true });

/** 切目录/改筛选回到顶部；同目录刷新（扫描/标记）保留滚动位置 */
watch([current, filter], () => nextTick(() => scrollTo(0)));
watch(filter, () => {
  if (editing.value) clearSel();
});

const selCount = computed(() => selected.size);

const allSelected = computed(() => {
  const dirs = visibleDirs.value;
  if (!dirs.length) return false;
  return dirs.every((e) => selected.has(e.path));
});

/** 批量操作只对当前可见的直接子目录生效 */
const selectedDirs = computed(() => visibleDirs.value.filter((e) => selected.has(e.path)));
/** 选中的目录里有已标记项时，批量「取消标记」才有意义 */
const canUnmark = computed(() => selectedDirs.value.some((e) => !!uiLevel(e.level)));
/** 已标记的目录不改写；内部已有作品 / 分类的目录不能再标成边界 */
const canMark = computed(
  () =>
    selectedDirs.value.length > 0 &&
    selectedDirs.value.every((e) => !uiLevel(e.level) && !hasMarkedChildren(e.path)),
);

const categories = computed(
  () => meta.tags?.categories.filter((c) => c.kind === 'category') ?? [],
);
/** 可标注清单由服务端 folderPolicy 下发，前端不再硬编码作品/分类。 */
const markOptions = computed(() => info.value?.policy?.markOptions ?? []);

/** 分类目录在行徽标里显示真实分类名，而不是泛称「分类」 */
function categoryNameOf(entry: FsEntry): string {
  if (entry.level !== 'category' || entry.categoryId == null) return '';
  return categories.value.find((c) => c.id === entry.categoryId)?.name ?? '';
}

/** 目录内部已经有作品 / 分类时，外层不能再标成边界 */
function hasMarkedChildren(path: string): boolean {
  const target = norm(path);
  return (info.value?.marks ?? []).some(
    (m) =>
      (m.level === 'work' || m.level === 'category') &&
      isUnder(m.path, path) &&
      norm(m.path) !== target,
  );
}

/** 标在资料库之外的标记 */
const orphans = computed(() => info.value?.orphans ?? []);

const currentMark = computed(() => (info.value?.marks ?? []).find((m) => norm(m.path) === norm(current.value)));

/**
 * 作品和分类都是边界：内部不能再标记。当前目录落在这个范围内时就是 locked。
 */
const ownerLock = computed(() => {
  if (!current.value) return null;
  return (
    (info.value?.marks ?? []).find(
      (m) => (m.level === 'work' || m.level === 'category') && isUnder(current.value, m.path),
    ) ?? null
  );
});
const ownerLabel = computed(() => (ownerLock.value?.level === 'category' ? '分类' : '作品'));
const locked = computed(() => ownerLock.value !== null);

/** 目录列表统一用虚拟滚动 */
const virtualMode = computed(() => !!list.value && !atLocal.value);

/** 选中了哪个文件：只用来给列表行做高亮，详情本身放在右侧辅助侧边栏 */
const activePath = ref<string | null>(null);

// 右侧栏被它自己的 ✕ 收起时，行上的选中高亮跟着清掉
watch(
  () => regionViews.inspector,
  (v) => {
    if (!v) activePath.value = null;
  },
);

/** 点开作品目录：把作品详情送到右侧栏 */
function openWorkInspector(workId: number) {
  activePath.value = null;
  openWork(workId, { where: 'inspector' });
}

/** 点开文件：文件信息也送到右侧栏 */
function openFileInspector(entry: FsEntry) {
  activePath.value = entry.path;
  openFileDetail(entry);
}

async function loadInfo() {
  info.value = await api.hierarchy();
  void meta.ensureTags().catch(() => {
    /* 标签字典失败不影响文件夹浏览 */
  });
}

/** 请求序号：连点两个目录时只认最后一次，慢请求不会把新目录盖回去 */
let listSeq = 0;

/** 读目录；返回 false 表示这次请求已经过期（被更晚的导航覆盖） */
async function loadList(path: string): Promise<boolean> {
  if (!path) return false;
  const seq = ++listSeq;
  const res = await api.fsList(path);
  if (seq !== listSeq) return false;
  list.value = res;
  current.value = res.path || path;
  return true;
}

/** 空路径 = 回到「本地」视图；workIdHint 用于索引刚生成、list 还没带 workId 的情况 */
async function go(path: string, workIdHint: number | null = null) {
  editing.value = false;
  clearSel();
  filter.value = '';
  activePath.value = null;
  if (!path) {
    listSeq++; // 还在路上的目录请求作废
    current.value = '';
    list.value = null;
    clearRegion('inspector');
    return;
  }
  let ok = false;
  try {
    ok = await loadList(path);
  } catch (e) {
    // 目录可能已被删除 / 没有权限：留在原地，把原因说清楚
    pushToast(`打不开「${path}」：${errorText(e)}`, 'error');
    return;
  }
  if (!ok) return;
  const workId = list.value?.workId ?? workIdHint;
  if (workId != null && workId > 0) openWorkInspector(workId);
  else clearRegion('inspector');
}

/** 目录进入；文件只换右侧栏的详情，不导航 */
function onRowClick(entry: FsEntry) {
  if (editing.value && entry.isDir && !locked.value) {
    toggleSel(entry.path, !selected.has(entry.path));
    return;
  }
  if (entry.isDir) {
    void go(entry.path, entry.workId);
    return;
  }
  openFileInspector(entry);
}

function openPicker(mode: 'root' | 'browse') {
  pickMode.value = mode;
  pickOpen.value = true;
}

/** 从「本地」添加一个资料库目录：只登记，不导航 */
async function addRoot(path: string) {
  await run(async () => {
    await api.tag([{ path, level: 'root' }]);
    await afterChange();
  });
}

/** 从曲径移出资料库目录（不动磁盘文件）；当前正在看它时回到本地 */
async function removeRoot(path: string) {
  if (!window.confirm(`从曲径移出「${path}」？\n只会取消登记，磁盘上的文件不会被删除。`)) return;
  await run(async () => {
    await api.untag(path);
    if (isUnder(current.value, path)) {
      current.value = '';
      list.value = null;
      activePath.value = null;
      clearRegion('inspector');
    }
    await afterChange();
  });
}

/** 写库 / 读目录的统一出口：失败就弹提示，不再让异常悄悄进控制台 */
async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    pushToast(errorText(e), 'error');
    return undefined;
  }
}

/** 主列表每一行的操作：标记在前，文件动作在后；忽略目录暂时只给已忽略的留恢复 */
function entryMenu(entry: FsEntry): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [];
  const level = uiLevel(entry.level);

  if (entry.isDir) {
    if (!locked.value && level === null) {
      if (hasMarkedChildren(entry.path)) {
        items.push({
          label: '内部已有作品或分类',
          description: '不能再把这个目录标成作品或分类',
          disabled: true,
        });
      } else {
        const categoryItems: DropdownMenuItem[] = markOptions.value.map((o) => ({
          label: o.label,
          description: o.description,
          onSelect: () => markPath(entry.path, o.level, o.categoryId ?? undefined),
        }));
        if (categoryItems.length) items.push({ label: '标为分类', children: categoryItems });
      }
    } else if (level) {
      items.push({ label: '取消标记', onSelect: () => unmark(entry.path) });
    }
    // 「忽略目录」功能保留但暂不开放：只给历史上已忽略的目录留一条恢复
    if (entry.ignored) {
      items.push({ label: '恢复索引', description: '重新进入扫描', onSelect: () => setIgnored(entry.path, false) });
    }
    if (items.length) items.push({ type: 'separator' });
  }

  items.push(...fileMenuItems({ path: entry.path, isDir: entry.isDir }));
  items.push({ type: 'separator' });
  items.push({
    label: '删除',
    icon: IconTrash,
    disabled: true,
    description: '预留，后续接入',
  });
  return items;
}

/** 「本地」资料库根目录的操作：本页动作在前，文件动作在后 */
function rootMenu(path: string): DropdownMenuItem[] {
  return [
    {
      label: '移出资料库',
      description: '只取消登记，不动磁盘文件',
      onSelect: () => removeRoot(path),
    },
    { type: 'separator' },
    ...folderMenuItems(path),
    { type: 'separator' },
    {
      label: '删除',
      icon: IconTrash,
      disabled: true,
      description: '预留，后续接入',
    },
  ];
}

/** 资料库之外的标记行：本页动作在前，文件动作在后 */
function orphanMenu(o: { path: string }): DropdownMenuItem[] {
  return [
    {
      label: '设为资料库',
      description: '加入后扫描会走到它',
      onSelect: () => adoptOrphan(o.path),
    },
    { label: '移出标记', onSelect: () => unmark(o.path) },
    { type: 'separator' },
    ...folderMenuItems(o.path),
    { type: 'separator' },
    {
      label: '删除',
      icon: IconTrash,
      disabled: true,
      description: '预留，后续接入',
    },
  ];
}

async function runScan(mode: 'incremental' | 'full', reparse: boolean) {
  if (scanning.value) return;
  scanning.value = true;
  const stop = trackScanProgress();
  try {
    await blocking.run(
      {
        label: mode === 'full' ? '正在全量重建索引…' : '正在增量扫描…',
        detail: reparse
          ? '已勾选「重读元数据」：会重新打开每个音频文件，大工程可能要几十秒'
          : mode === 'full'
            ? '未变的文件复用库里已存的元数据，只有新增/改动的才读文件'
            : '只重读发生变动的作品',
      },
      async () => {
        scanResult.value = await api.scan(mode, { reparseAudio: reparse });
        await loadInfo();
        if (current.value) await loadList(current.value);
        void Promise.all([meta.refreshTags(), meta.refreshArtists(), meta.refreshStats()]).catch(() => {});
      }
    );
  } catch (e) {
    pushToast(`扫描失败：${errorText(e)}`, 'error');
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
    // 标记可能新建分类，也让侧栏/筛选项跟上；统计与艺人会随扫描变化
    window.dispatchEvent(new Event('tunehub:tags-changed'));
    void Promise.all([meta.refreshArtists(), meta.refreshStats()]).catch(() => {});
  });
}

async function markPath(path: string, level: FolderLevel, categoryId?: number) {
  if (locked.value) return;
  await run(async () => {
    await api.tag([{ path, level, categoryId }]);
    await afterChange();
  });
}

/** 选目录对话框选完后：添资料库（留在本地）或直接打开 */
async function onPick(path: string) {
  if (pickMode.value === 'root') {
    await addRoot(path);
    return;
  }
  await go(path);
}

async function unmark(path: string) {
  await run(async () => {
    await api.untag(path);
    await afterChange();
  });
}

async function setIgnored(path: string, ignored: boolean) {
  await run(async () => {
    await api.ignoreFolder(path, ignored);
    await afterChange();
  });
}

async function cleanupInvalid() {
  const paths = (info.value?.invalid ?? []).map((m) => m.path);
  if (!paths.length) return;
  await run(async () => {
    for (const path of paths) await api.untag(path);
    await afterChange();
  });
}

async function batchSet(level: FolderLevel) {
  if (!selected.size || locked.value) return;
  const items = [...selected].map((path) => ({ path, level }));
  await run(async () => {
    await api.tag(items);
    clearSel();
    await afterChange();
  });
}

/** 把一个「不在资料库里」的标记直接升格为资料库 */
async function adoptOrphan(path: string) {
  await run(async () => {
    await api.tag([{ path, level: 'root' }]);
    await afterChange();
  });
}

function toggleEdit() {
  editing.value = !editing.value;
  clearSel();
}

function toggleSel(path: string, v: boolean | 'indeterminate') {
  if (v === true) selected.add(path);
  else selected.delete(path);
}

function toggleAll(v: boolean | 'indeterminate') {
  if (v === true) {
    for (const e of visibleDirs.value) selected.add(e.path);
  } else {
    selected.clear();
  }
}

function clearSel() {
  selected.clear();
}

onActivated(async () => {
  // 首次挂载与从缓存回来走同一条路：只刷新层级信息，目录列表和当前路径保持原样
  try {
    await loadInfo();
  } catch {
    /* 首屏失败时保持空态 */
  }
});

useKeepScroll(() => listView.value);
</script>

<style scoped>
/* ---------- 页面骨架：顶栏固定，列表自己滚 ---------- */
/* 页面根撑满 content-inner，路径栏留在滚动区外；只有列表/页面体在内部滚。 */
.folders-page {
  height: 100%;
  padding: 0;
  gap: 0;
  overflow: hidden;
}
/* 单栏：列表吃满整个内容区，详情交给右侧辅助侧边栏 */
.folders-list-pane {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  padding: 12px var(--pad-x) var(--pad-b);
}
.folders-list-pane > .notice {
  flex: none;
  margin: 0 0 10px;
}
.folder-sa {
  flex: 1 1 0;
  min-height: 0;
}
.folder-body {
  padding: 0 0 var(--pad-b);
}
/* 列表的外框放在滚动区上，wrapper 只负责撑高度；
   否则虚拟滚动的 marginTop 会把边框一起推走。 */
.list-sa {
  flex: 1 1 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: var(--r-lg);
  background: var(--surface);
}
.list-sa :deep(.sarea-view) {
  padding: 0;
}
.list-sa .list {
  border: 0;
  border-radius: 0;
  background: transparent;
  overflow: visible;
}
.list-empty {
  flex: 1;
  margin: 0;
}
/* 分类页里的提示条 */
.notice {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 10px;
  padding: 9px 12px;
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--warn) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--warn) 38%, transparent);
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.6;
}
.notice svg {
  flex: none;
  color: var(--warn);
  font-size: 16px;
}
.notice :deep(.ui-btn) {
  margin-left: auto;
  flex: none;
}
/* 作品 / 分类内部：里面的内容不再参与标记 */
.lock-notice {
  background: color-mix(in srgb, var(--success) 10%, transparent);
  border-color: color-mix(in srgb, var(--success) 32%, transparent);
}
.lock-notice svg {
  color: var(--success);
}
</style>
