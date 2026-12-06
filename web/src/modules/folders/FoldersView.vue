<template>
  <section class="page folders-page">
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

    <FolderHeader
      :crumbs="crumbs"
      :can-go-up="!!current && !!list?.parent"
      :scanning="scanning"
      :editing="editing"
      :edit-disabled="locked || (!visibleDirs.length && !editing)"
      :organizing="organizing"
      @up="list?.parent && go(list.parent)"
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

          <div class="notice lock-notice" v-if="locked && !workHere">
            <IconLock />
            <span>
              这个文件夹属于{{ ownerLabel }}「<b>{{ ownerLock ? shortPath(ownerLock.path) : '' }}</b>」，里面的内容不能再单独标记。
            </span>
          </div>

          <div class="notice" v-if="containerHere">
            <IconStack />
            <span>容器目录：这里的文件会作为该分类的资产索引，不会生成作品。</span>
            <router-link
              v-if="currentMark?.classificationId"
              :to="`/category/${currentMark.classificationId}`"
              class="link"
            >打开分类页</router-link>
            <router-link v-else to="/assets" class="link">打开全部资产</router-link>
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
import IconStack from '~icons/ph/stack';
import IconTrash from '~icons/ph/trash';
import { useKeepScroll } from '../../composables/useKeepScroll';
import PathPicker from '../../components/PathPicker.vue';
import ScanDialog from './ScanDialog.vue';
import ScanToast from '../../components/ScanToast.vue';
import WorkDetailView from '../../components/work/WorkDetailView.vue';
import FileDetail from '../../components/file/FileDetail.vue';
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
import { clearRegion, closeRegion, isRegionView, openRegion } from '../../stores/regionViews';
import { useLayoutStore } from '../../stores/layout';
import OrganizePanel from '../organize/OrganizePanel.vue';
import { copyPath, fileMenuItems, folderMenuItems, parentDir, revealFolder } from '../../control';
import { useBlockingStore } from '../../stores/blocking';
import { trackScanProgress } from '../../composables/scanProgress';
import { shortPath } from './folderDisplay';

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

const customClasses = computed(
  () => meta.tags?.classifications.filter((c) => c.kind === 'custom') ?? [],
);

/** 标在资料库之外的标记 */
const orphans = computed(() => info.value?.orphans ?? []);

const currentMark = computed(() => (info.value?.marks ?? []).find((m) => norm(m.path) === norm(current.value)));

/**
 * 当前目录若在某个「歌曲」标记之内（含本身），里面的内容就不能再标记：
 * 一整个文件夹就是一部作品，作品内部的层级不再参与曲库组织。
 */
/**
 * 作品和资产库都是边界；内部不能再标记。
 */
const ownerLock = computed(() => {
  if (!current.value) return null;
  return (
    (info.value?.marks ?? []).find(
      (m) => (m.level === 'work' || m.level === 'container') && isUnder(current.value, m.path),
    ) ?? null
  );
});
const ownerLabel = computed(() => (ownerLock.value?.level === 'container' ? '容器' : '作品'));
const locked = computed(() => ownerLock.value !== null);

/** 当前目录本身就是一部作品 */
const workHere = computed(() => (currentMark.value?.level === 'work' ? (list.value?.workId ?? null) : null));

/** 当前目录本身就是一个自定义容器 */
const containerHere = computed(() => currentMark.value?.level === 'container');

/** 目录列表统一用虚拟滚动 */
const virtualMode = computed(() => !!list.value && !atLocal.value);

/** 选中了哪个文件：只用来给列表行做高亮，详情本身放在右侧辅助侧边栏 */
const activePath = ref<string | null>(null);

/** 点开作品目录：把作品详情送到右侧栏 */
function openWorkInspector(workId: number) {
  activePath.value = null;
  openRegion('inspector', {
    title: '作品详情',
    component: WorkDetailView,
    props: { workId, embedded: true },
  });
}

/** 点开文件：文件信息也送到右侧栏 */
function openFileInspector(entry: FsEntry) {
  activePath.value = entry.path;
  openRegion('inspector', {
    title: '文件信息',
    component: FileDetail,
    props: {
      file: entry,
      parentPath: parentDir(entry.path),
      onReveal: () => revealFolder(parentDir(entry.path)),
      onCopy: () => copyPath(entry.path),
    },
  });
}

async function loadInfo() {
  info.value = await api.hierarchy();
  void meta.ensureTags().catch(() => {
    /* 标签字典失败不影响文件夹浏览 */
  });
}

async function loadList(path: string) {
  if (!path) return;
  list.value = await api.fsList(path);
  current.value = list.value.path || path;
}

/** 空路径 = 回到「本地」视图；workIdHint 用于索引刚生成、list 还没带 workId 的情况 */
async function go(path: string, workIdHint: number | null = null) {
  editing.value = false;
  clearSel();
  filter.value = '';
  activePath.value = null;
  if (!path) {
    current.value = '';
    list.value = null;
    clearRegion('inspector');
    return;
  }
  await loadList(path);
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
    go(entry.path, entry.workId).catch((e) => pushToast(errText(e), 'error'));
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
  try {
    await api.tag([{ path, level: 'root' }]);
    await afterChange();
  } catch (e) {
    window.alert('添加失败：' + (e as Error).message);
  }
}

/** 从曲径移出资料库目录（不动磁盘文件）；当前正在看它时回到本地 */
async function removeRoot(path: string) {
  if (!window.confirm(`从曲径移出「${path}」？\n只会取消登记，磁盘上的文件不会被删除。`)) return;
  try {
    await api.untag(path);
    if (isUnder(current.value, path)) {
      current.value = '';
      list.value = null;
      activePath.value = null;
      clearRegion('inspector');
    }
    await afterChange();
  } catch (e) {
    window.alert('移出失败：' + (e as Error).message);
  }
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 主列表每一行的操作；没有后端能力的项保留为禁用占位 */
function entryMenu(entry: FsEntry): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [
    ...fileMenuItems({ path: entry.path, isDir: entry.isDir }),
  ];

  if (entry.isDir) {
    items.push({ type: 'separator' });
    if (!locked.value && entry.level === 'unmarked') {
      items.push(
        { label: '标为作品', onSelect: () => markPath(entry.path, 'work') },
        { label: '标为资产组', onSelect: () => markPath(entry.path, 'sub') },
      );
      if (customClasses.value.length) {
        for (const c of customClasses.value) {
          items.push({ label: `标为容器 · ${c.name}`, onSelect: () => markPath(entry.path, 'container', c.id) });
        }
      } else {
        items.push({ label: '标为容器（先到设置创建自定义分类）', disabled: true });
      }
    } else if (entry.level && entry.level !== 'unmarked') {
      items.push({ label: '取消标记', onSelect: () => unmark(entry.path) });
    }
    if (entry.level !== 'work' && entry.level !== 'container' && entry.level !== 'root') {
      items.push({
        label: entry.ignored ? '恢复索引' : '忽略此目录',
        description: entry.ignored ? '重新进入扫描' : '不索引其子树',
        onSelect: () => setIgnored(entry.path, !entry.ignored),
      });
    }
  }

  items.push({ type: 'separator' });
  items.push({
    label: '删除',
    icon: IconTrash,
    disabled: true,
    description: '预留，后续接入',
  });
  return items;
}

/** 「本地」资料库根目录的操作 */
function rootMenu(path: string): DropdownMenuItem[] {
  return [
    ...folderMenuItems(path),
    { type: 'separator' },
    {
      label: '移出资料库',
      description: '只取消登记，不动磁盘文件',
      onSelect: () => removeRoot(path),
    },
    {
      label: '删除',
      icon: IconTrash,
      disabled: true,
      description: '预留，后续接入',
    },
  ];
}

/** 资料库之外的标记行 */
function orphanMenu(o: { path: string }): DropdownMenuItem[] {
  return [
    ...folderMenuItems(o.path),
    { type: 'separator' },
    {
      label: '设为资料库',
      description: '加入后扫描会走到它',
      onSelect: () => adoptOrphan(o.path),
    },
    { label: '移出标记', onSelect: () => unmark(o.path) },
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

async function markPath(path: string, level: FolderLevel, classificationId?: number) {
  if (locked.value) return;
  await api.tag([{ path, level, classificationId }]);
  await afterChange();
}

/** 选目录对话框选完后：添资料库（留在本地）或直接打开 */
async function onPick(path: string) {
  if (pickMode.value === 'root') {
    await addRoot(path);
    return;
  }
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

async function setIgnored(path: string, ignored: boolean) {
  await api.ignoreFolder(path, ignored);
  await afterChange();
}

async function cleanupInvalid() {
  const paths = (info.value?.invalid ?? []).map((m) => m.path);
  if (!paths.length) return;
  for (const path of paths) await api.untag(path);
  await afterChange();
}

async function batchSet(level: FolderLevel) {
  if (!selected.size || locked.value) return;
  const items = [...selected].map((path) => ({ path, level }));
  await api.tag(items);
  clearSel();
  await afterChange();
}

/** 把一个「不在资料库里」的标记直接升格为资料库 */
async function adoptOrphan(path: string) {
  await api.tag([{ path, level: 'root' }]);
  await afterChange();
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
.sug {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--warn);
  text-decoration: underline dashed;
  text-underline-offset: 3px;
  cursor: pointer;
}
/* 分类目录的进度：已有几首作品 / 还差几个疑似歌曲 */
.cat-st {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
  white-space: nowrap;
}
.cat-st.warn {
  color: var(--warn);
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
/* 作品内部：被「歌曲」标记罩住的目录，内容不再参与标记 */
.lock-notice {
  background: color-mix(in srgb, var(--success) 10%, transparent);
  border-color: color-mix(in srgb, var(--success) 32%, transparent);
}
.lock-notice svg {
  color: var(--success);
}
/* 作品详情模板下方：内部嵌套作品的入口 */
.nested-works {
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  overflow: hidden;
}
.nw-head {
  padding: 9px 14px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  background: var(--surface-2);
  border-bottom: 1px solid var(--border);
}
.nw-row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 42px;
  padding: 0 14px;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
}
.nw-row:last-child {
  border-bottom: 0;
}
.nw-row:hover {
  background: var(--surface-2);
}
.nw-ico {
  flex: none;
  color: color-mix(in srgb, var(--accent) 75%, var(--text-3));
}
.nw-name {
  flex: none;
  font-size: var(--fs-md);
}
.nw-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}
</style>
