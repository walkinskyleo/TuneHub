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

    <header class="page-header folder-head">
      <div class="pathbar">
        <UiIconButton
          label="上一级"
          size="sm"
          ghost
          :disabled="!current || !list?.parent"
          @click="list?.parent && go(list.parent)"
        >
          <IconUp />
        </UiIconButton>
        <nav class="crumbs">
          <template v-for="(seg, i) in crumbs" :key="seg.path || 'local'">
            <span class="cr" :class="{ last: i === crumbs.length - 1, home: !seg.path }" @click="go(seg.path)">
              <IconHome v-if="!seg.path" class="cr-ico" />{{ seg.name }}
            </span>
            <span class="sl" v-if="i < crumbs.length - 1">/</span>
          </template>
        </nav>
      </div>
      <div class="ph-actions">
        <UiButton
          class="scan-btn"
          size="sm"
          variant="primary"
          :disabled="scanning"
          title="增量 / 全量 / 重读元数据"
          @click="scanOpen = true"
        >
          <IconScan /><span>扫描…</span>
        </UiButton>
        <UiButton
          class="folders-edit"
          size="sm"
          :variant="editing ? 'primary' : 'default'"
          :aria-pressed="editing"
          :disabled="locked || (!visibleDirs.length && !editing)"
          @click="toggleEdit"
        >
          <IconCheck v-if="editing" />
          <IconPencilSimple v-else />
          {{ editing ? '完成' : '编辑' }}
        </UiButton>
      </div>
    </header>

    <div class="folders-list-pane">

        <template v-if="virtualMode">
          <div class="toolbar" v-if="list?.entries?.length">
        <span class="dir-count">
          {{ visibleDirs.length }} 个文件夹<template v-if="visibleFileCount"> · {{ visibleFileCount }} 个文件</template>
        </span>

        <div class="levels" role="note" aria-label="层级图例">
          <span class="lvchip lv-root" title="你添进来的文件夹，可以有多个"><i class="dot"></i>资料库</span>
          <span class="lvchip lv-work" title="一部作品一个文件夹"><i class="dot"></i>作品</span>
          <span class="lvchip lv-container" title="自定义分类的容器"><i class="dot"></i>容器</span>
          <span class="lvchip lv-sub" title="作品内的资产分组"><i class="dot"></i>资产组</span>
          <span class="lvchip lv-unmarked" title="未标记：直属文件归零散资产"><i class="dot"></i>未标记</span>
        </div>

        <div class="filter">
          <UiSearchInput v-model="filter" size="sm" placeholder="筛选当前目录" />
        </div>
      </div>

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
          <div
            v-for="e in virtualEntries"
            :key="e.path"
            class="row"
            :class="{ sel: selected.has(e.path), dir: e.isDir, active: activePath === e.path }"
            @click="onRowClick(e)"
          >
            <UiCheckbox
              v-if="editing && e.isDir && !locked"
              size="sm"
              :model-value="selected.has(e.path)"
              :aria-label="`选择 ${e.name}`"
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
              <span v-if="e.ignored" class="ignored-badge">已忽略</span>
            </template>

            <span class="row-menu" @click.stop>
              <UiDropdownMenu :items="entryMenu(e)" side="bottom" align="end">
                <template #default="{ open }">
                  <UiIconButton label="更多操作" size="sm" ghost :active="open">
                    <IconDotsThreeVertical />
                  </UiIconButton>
                </template>
              </UiDropdownMenu>
            </span>
          </div>
        </div>
      </ScrollArea>
      <UiEmpty v-else class="list-empty">
        <template #icon><IconFolder class="ui-empty-ico" /></template>
        <span>{{ filter ? '没有匹配的文件夹' : '空目录' }}</span>
      </UiEmpty>
    </template>

    <ScrollArea v-else class="folder-sa">
      <div class="folder-body">
        <div class="local" v-if="atLocal">
          <div class="local-head">
            <span class="local-tip">这里是「本地」：曲径看到的全部资料库目录。想再管一个文件夹，把它添进来即可。</span>
            <UiButton size="sm" :disabled="scanning" @click="openPicker('root')">
              <IconPick /><span>添加资料库目录…</span>
            </UiButton>
          </div>

          <div class="list" v-if="roots.length">
            <div v-for="r in roots" :key="r.path" class="row dir" :title="r.path" @click="go(r.path)">
              <span class="ico is-dir"><IconFolder /></span>
              <span class="name">{{ shortPath(r.path) }}</span>
              <span class="rpath">{{ r.path }}</span>
              <span class="acts" @click.stop>
                <UiButton size="xs" @click="go(r.path)">打开</UiButton>
                <UiDropdownMenu :items="rootMenu(r.path)" side="bottom" align="end">
                  <template #default="{ open }">
                    <UiIconButton label="更多操作" size="sm" ghost :active="open">
                      <IconDotsThreeVertical />
                    </UiIconButton>
                  </template>
                </UiDropdownMenu>
              </span>
            </div>
          </div>

          <UiEmpty v-else>
            <template #icon><IconFolder class="ui-empty-ico" /></template>
            <span>还没有资料库目录。点右上角「添加资料库目录…」，选一个装着作品的文件夹。</span>
          </UiEmpty>

          <div class="warn" v-if="orphans.length">
            <div class="warn-head">
              <IconWarn />
              <span>
                有 <b>{{ orphans.length }}</b> 个标记不在任何资料库里，扫描不会走到它们。
              </span>
            </div>
            <div class="warn-row" v-for="o in orphans" :key="o.path">
              <span class="warn-lv" :class="'lv-' + o.level">{{ levelShort(o.level) }}</span>
              <span class="warn-p" :title="o.path">{{ o.path }}</span>
              <span class="row-menu" @click.stop>
                <UiDropdownMenu :items="orphanMenu(o)" side="bottom" align="end">
                  <template #default="{ open }">
                    <UiIconButton label="更多操作" size="sm" ghost :active="open">
                      <IconDotsThreeVertical />
                    </UiIconButton>
                  </template>
                </UiDropdownMenu>
              </span>
            </div>
          </div>
        </div>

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

    <div v-if="editing && !atLocal && !locked" class="batch-bar" role="toolbar" aria-label="批量编辑">
      <UiCheckbox
        size="sm"
        :model-value="allSelected ? true : selCount ? 'indeterminate' : false"
        :aria-label="allSelected ? '取消全选当前目录' : '全选当前目录'"
        @update:model-value="toggleAll"
      />
      <span class="batch-dim">已选 <b>{{ selCount }}</b> / {{ visibleDirs.length }}</span>
      <UiButton size="sm" variant="primary" :disabled="!selCount || scanning" @click="batchSet('work')">标为作品</UiButton>
      <UiButton size="sm" :disabled="!selCount || scanning" @click="batchSet('sub')">标为资产组</UiButton>
      <UiButton size="sm" :disabled="!selCount || scanning" @click="batchSet('unmarked')">取消标记</UiButton>
      <UiButton size="sm" variant="ghost" :disabled="!selCount" @click="clearSel">清空选择</UiButton>
    </div>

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
import IconFile from '~icons/ph/file';
import IconUp from '~icons/ph/arrow-up-left';
import IconHome from '~icons/ph/house';
import IconScan from '~icons/ph/arrows-clockwise';
import IconWarn from '~icons/ph/warning-circle';
import IconLock from '~icons/ph/lock-simple';
import IconCheck from '~icons/ph/check';
import IconPencilSimple from '~icons/ph/pencil-simple';
import { useKeepScroll } from '../../composables/useKeepScroll';
import IconPick from '~icons/ph/folder-open';
import IconStack from '~icons/ph/stack';
import IconTrash from '~icons/ph/trash';
import IconDotsThreeVertical from '~icons/ph/dots-three-vertical';
import PathPicker from '../../components/PathPicker.vue';
import ScanDialog from './ScanDialog.vue';
import ScanToast from '../../components/ScanToast.vue';
import WorkDetailView from '../../components/work/WorkDetailView.vue';
import FileDetail from '../../components/file/FileDetail.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiDropdownMenu from '../../components/ui/UiDropdownMenu/UiDropdownMenu.vue';
import UiEmpty from '../../components/ui/UiEmpty.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import type { DropdownMenuItem } from '../../components/ui/UiDropdownMenu/types';
import {
  api,
  type FolderLevel,
  type FsEntry,
  type FsList,
  type HierarchyInfo,
  type ScanResult,
  type TagClassification,
} from '../../api';
import { pushToast } from '../../stores/toast';
import { openInspector, closeInspector } from '../../stores/inspector';
import { copyPath, fileMenuItems, folderMenuItems, parentDir, revealFolder } from '../../control';
import { fmtSize } from '../../utils';
import { useBlockingStore } from '../../stores/blocking';
import { trackScanProgress } from '../../composables/scanProgress';

const blocking = useBlockingStore();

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

const LEVEL_LABEL: Record<string, string> = {
  root: '资料库',
  work: '作品',
  container: '容器',
  sub: '资产组',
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

function shortPath(p: string): string {
  const parts = (p || '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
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

/** 与 `.row` 的 height 保持一致；改行高时必须同时改这里，否则虚拟滚动会漂移 */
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

const customClasses = ref<TagClassification[]>([]);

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

/** 点开作品目录：把作品详情送到右侧辅助侧边栏 */
function openWorkInspector(workId: number) {
  activePath.value = null;
  openInspector({
    title: '作品详情',
    component: WorkDetailView,
    props: { workId, embedded: true },
  });
}

/** 点开文件：文件信息也送到右侧辅助侧边栏 */
function openFileInspector(entry: FsEntry) {
  activePath.value = entry.path;
  openInspector({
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
  try {
    const t = await api.tags();
    customClasses.value = t.classifications.filter((c) => c.kind === 'custom');
  } catch {
    /* 标签字典失败不影响文件夹浏览 */
  }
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
    closeInspector();
    return;
  }
  await loadList(path);
  const workId = list.value?.workId ?? workIdHint;
  if (workId != null && workId > 0) openWorkInspector(workId);
  else closeInspector();
}

/** 目录进入；文件只换右侧辅助侧边栏的详情，不导航 */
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
      closeInspector();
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
.folder-head {
  gap: 10px;
}
.folders-list-pane > .toolbar {
  flex: none;
  margin: 4px 0 10px;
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
  border-radius: 12px;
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
/* ---------- 顶部一行 ---------- */
/* 标题行已去掉（页面顶部直接从路径栏开始） */
/* ---------- 「本地」：资料库目录清单 ---------- */
.local {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.local-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.local-tip {
  flex: 1;
  min-width: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.6;
}
.rpath {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 46%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
/* ---------- 路径栏 ---------- */
/* 路径栏在页头里，和「详情 / 扫描 / 编辑」同一行 */
.pathrow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
/* 下边距挪到行上，否则按钮会比路径栏高出一条、垂直对不齐 */
.pathrow .pathbar {
  margin-bottom: 0;
}
.scan-btn {
  flex: none;
}
/* 无背景框：路径本身是导航，不再画一个盒子把它和内容隔开 */
.pathbar {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0;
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
.cr.home {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-2);
}
.cr-ico {
  font-size: 13px;
}
.sl {
  color: var(--text-3);
  padding: 0 1px;
}
/* ---------- 列表工具栏：全选 / 计数 / 层级图例 / 筛选 ---------- */
.toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin: 4px 2px 10px;
}
.dir-count {
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.levels {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 14px;
  border-left: 1px solid var(--border);
}
.lvchip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: var(--fs-xs);
  cursor: help;
  white-space: nowrap;
}
.lvchip .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-3);
}
.lvchip:hover {
  background: var(--surface-3);
  color: var(--text-2);
}
.toolbar .filter {
  margin-left: auto;
  flex: none;
  width: 180px;
}
.folders-edit {
  flex: none;
}

/* ---------- 列表 ---------- */
.list {
  background: var(--surface);
  border: 0;
  border-radius: 12px;
  overflow: hidden;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  padding: 0 14px;
  border-radius: 8px;
}
.row:last-child {
  border-bottom: 0;
}
.row.dir {
  cursor: pointer;
}
.row:not(.dir) {
  cursor: pointer;
}
.row.dir:hover,
.row:not(.dir):hover {
  background: var(--surface-2);
}
.row.sel,
.row.active {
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
.lv-work .dot {
  background: #10b981;
}
.ignored-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
}
.lv-container .dot {
  background: #f59e0b;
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
/* 分类目录的进度：已有几首作品 / 还差几个疑似歌曲 */
.cat-st {
  flex: none;
  font-size: var(--fs-xs);
  color: var(--text-3);
  white-space: nowrap;
}
.cat-st.warn {
  color: #d97706;
}
/* 分类页里的提示条 */
.notice {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 10px;
  padding: 9px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, #d97706 12%, transparent);
  border: 1px solid color-mix(in srgb, #d97706 38%, transparent);
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.6;
}
.notice svg {
  flex: none;
  color: #d97706;
  font-size: 16px;
}
.notice :deep(.ui-btn) {
  margin-left: auto;
  flex: none;
}
/* 作品内部：被「歌曲」标记罩住的目录，内容不再参与标记 */
.lock-notice {
  background: color-mix(in srgb, #10b981 10%, transparent);
  border-color: color-mix(in srgb, #10b981 32%, transparent);
}
.lock-notice svg {
  color: #10b981;
}
/* 作品详情模板下方：内部嵌套作品的入口 */
.nested-works {
  border: 1px solid var(--border);
  border-radius: 10px;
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
/* 「本地」里的无效标记提示 */
.warn {
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, #d97706 10%, transparent);
  border: 1px solid color-mix(in srgb, #d97706 34%, transparent);
}
.warn-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.warn-head svg {
  flex: none;
  color: #d97706;
  font-size: 16px;
}
.warn-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 0 0 24px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.warn-lv {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-3);
  color: var(--text-3);
}
.warn-p {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}
.acts {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
}
.row-menu {
  flex: none;
  display: flex;
  align-items: center;
  margin-left: 2px;
}
.row-menu :deep(.ui-icon-btn) {
  color: var(--text-3);
}
.row-menu :deep(.ui-icon-btn:hover:not(:disabled)),
.row-menu :deep(.ui-icon-btn--active) {
  color: var(--text);
}
.cb-sp {
  flex: none;
  width: 16px;
}

</style>
