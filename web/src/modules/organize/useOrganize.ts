import { computed, ref } from 'vue';
import { api } from '../../api';
import { pushToast } from '../../stores/toast';
import { useBlockingStore } from '../../stores/blocking';
import type {
  OrganizeBatch,
  OrganizeDetectorMeta,
  OrganizeIssue,
  OrganizePlanResult,
  OrganizeScanStats,
  OrganizeTrashList,
} from '../../api/types';

/** 列表里的一行：单条问题，或者一组重复文件 */
export interface OrganizeRow {
  key: string;
  kind: 'single' | 'group';
  level: string;
  reason: string;
  detector: string;
  /** 单条是文件路径；分组是默认建议保留的那份 */
  path: string;
  /** 最近两级父目录：整条路径太长，读起来反而看不清 */
  dir: string;
  name: string;
  size?: number;
  total?: number;
  /** 分组才有的组 id，用来记住用户选了哪份保留 */
  groupId?: string;
  members?: { path: string; dir: string; name: string }[];
  /** 勾中这一行会提交的问题 key */
  keys: string[];
}

function normPath(p: string): string {
  return p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

/** 包含这个路径的最深资料库根（一个库套另一个库时取更深的） */
function deepestRoot(path: string): string | null {
  const target = normPath(path);
  let best: string | null = null;
  for (const root of roots.value) {
    const r = normPath(root);
    if (!r) continue;
    if (target === r || target.startsWith(r + '\\')) {
      if (!best || r.length > normPath(best).length) best = root;
    }
  }
  return best;
}

/**
 * 列表里的路径：从资料库根目录开始显示，形如 `音乐\1.已发布\我想你了\`。
 * 层级太深时中间用 … 收一下，保留库名和最近两级目录；不在任何资料库内就退回整条路径。
 */
export function pathParts(full: string): { dir: string; name: string } {
  const segs = full.split(/[\\/]/).filter(Boolean);
  const name = segs.pop() ?? full;

  const root = deepestRoot(full);
  if (!root) return { dir: segs.slice(-2).join('\\'), name };

  const rootSegs = root.split(/[\\/]/).filter(Boolean);
  const rootName = rootSegs[rootSegs.length - 1] ?? root;
  const rel = segs.slice(rootSegs.length);
  // 常规深度（资料库/作品/分类）整条显示；再深就收成「库名\…\最近两级」
  const dir =
    rel.length <= 3 ? [rootName, ...rel].join('\\') : [rootName, '…', ...rel.slice(-2)].join('\\');
  return { dir, name };
}

/** 问题在前后端之间的稳定标识，和 server 的 issueKey 一致 */
function issueKey(issue: OrganizeIssue): string {
  return `${issue.detector}|${issue.path}`;
}

/* ------------------------------------------------------------------ *
 * 模块级单例：面板会随页面开合，状态不能跟着组件走。
 * 关掉面板、切到别的页面再回来，体检结果和勾选都还在。
 * ------------------------------------------------------------------ */

const busy = ref(false);
const error = ref<string | null>(null);
const detectors = ref<OrganizeDetectorMeta[]>([]);
const issues = ref<OrganizeIssue[]>([]);
const stats = ref<OrganizeScanStats | null>(null);
const scanId = ref<string | null>(null);
const active = ref<string | null>(null);

const selected = ref<Set<string>>(new Set());
/** 重复文件组里用户选了保留哪份：groupId → path；没选就用检测器给的默认值 */
const keepers = ref<Record<string, string>>({});
/** 资料库根：路径按它显示成「库名\目录\文件名」 */
const roots = ref<string[]>([]);
const plan = ref<OrganizePlanResult | null>(null);
const planOpen = ref(false);
const applying = ref(false);
const batches = ref<OrganizeBatch[]>([]);

/** 面板的两个模式：体检问题 / 回收站 */
const mode = ref<'issues' | 'trash'>('issues');
const trash = ref<OrganizeTrashList | null>(null);
const trashBusy = ref(false);

let loaded = false;

const counts = computed<Record<string, number>>(() => stats.value?.byDetector ?? {});
const selectedCount = computed(() => selected.value.size);
const trashCount = computed(() => trash.value?.total ?? 0);
const trashSize = computed(() => trash.value?.size ?? 0);

const visible = computed(() =>
  active.value ? issues.value.filter((i) => i.detector === active.value) : issues.value,
);

/** 把同组的重复文件收成一行，组里成员按「保留 / 重复」列出来 */
const rows = computed<OrganizeRow[]>(() => {
  const out: OrganizeRow[] = [];
  const groups = new Map<string, OrganizeRow>();

  for (const issue of visible.value) {
    const g = issue.group;
    if (!g) {
      out.push({
        kind: 'single',
        key: `s:${issue.path}`,
        level: issue.level,
        reason: issue.reason,
        detector: issue.detector,
        path: issue.path,
        ...pathParts(issue.path),
        keys: [issueKey(issue)],
      });
      continue;
    }

    let row = groups.get(g.id);
    if (!row) {
      row = {
        kind: 'group',
        key: `g:${g.id}`,
        level: 'check',
        reason: `${g.total} 份内容完全相同`,
        detector: issue.detector,
        path: g.keeper,
        ...pathParts(g.keeper),
        size: g.size,
        total: g.total,
        groupId: g.id,
        members: [],
        keys: [],
      };
      groups.set(g.id, row);
      out.push(row);
    }
    row.members!.push({ path: issue.path, ...pathParts(issue.path) });
    row.keys.push(issueKey(issue));
  }

  // 默认保留的那份放每组最前
  for (const row of out) {
    if (row.kind !== 'group' || !row.members) continue;
    row.members.unshift({ path: row.path, ...pathParts(row.path) });
  }
  return out;
});

const summary = computed(() => {
  const s = stats.value;
  if (!s) return '还没体检';
  if (!s.roots.length) return '还没有资料库';
  return `文件 ${s.files} · 目录 ${s.dirs} · 问题 ${s.issues} · ${(s.durationMs / 1000).toFixed(1)}s`;
});

/** 检测器清单只取一次：列表本身由服务端注册表决定 */
async function loadDetectors() {
  try {
    const data = await api.organizeProfile();
    detectors.value = data.detectors;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

/** 资料库根：列表里的路径要从这里开始显示 */
async function loadRoots() {
  try {
    const info = await api.hierarchy();
    roots.value = info.roots.map((r) => r.path);
  } catch {
    /* 拿不到根就退回显示原本的整条路径 */
  }
}

async function loadBatches() {
  try {
    batches.value = (await api.organizeBatches()).items;
  } catch {
    /* 撤销入口拿不到不影响体检 */
  }
}

async function loadTrash() {
  trashBusy.value = true;
  try {
    trash.value = await api.organizeTrash();
  } catch (e) {
    pushToast(e instanceof Error ? e.message : String(e), 'error');
  } finally {
    trashBusy.value = false;
  }
}

function setMode(next: 'issues' | 'trash') {
  if (mode.value === next) return;
  mode.value = next;
  if (next === 'trash') void loadTrash();
}

/** 第一次打开面板时拉一次清单和最近批次 */
async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  await Promise.all([loadDetectors(), loadRoots(), loadBatches(), loadTrash()]);
}

async function runScan() {
  if (busy.value) return;
  busy.value = true;
  error.value = null;
  void loadRoots();
  try {
    const data = await api.organizeScan();
    issues.value = data.issues;
    stats.value = data.stats;
    scanId.value = data.scanId;
    selected.value = new Set();
    keepers.value = {};
    if (active.value && !data.stats.byDetector[active.value]) active.value = null;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}

function toggle(id: string) {
  active.value = active.value === id ? null : id;
}

function clearFilter() {
  active.value = null;
}

function isRowSelected(row: OrganizeRow): boolean {
  return row.keys.length > 0 && row.keys.every((k) => selected.value.has(k));
}

function toggleRow(row: OrganizeRow) {
  if (!row.keys.length) return;
  const next = new Set(selected.value);
  const all = row.keys.every((k) => next.has(k));
  for (const k of row.keys) {
    if (all) next.delete(k);
    else next.add(k);
  }
  selected.value = next;
}

function clearSelection() {
  selected.value = new Set();
}

/** 这组当前保留哪一份 */
function keeperOf(row: OrganizeRow): string {
  if (!row.groupId) return row.path;
  return keepers.value[row.groupId] ?? row.path;
}

function setKeeper(row: OrganizeRow, path: string) {
  if (!row.groupId) return;
  keepers.value = { ...keepers.value, [row.groupId]: path };
}

function toggleAll() {
  const all = rows.value.every((r) => isRowSelected(r));
  const next = new Set<string>();
  if (!all) for (const r of rows.value) for (const k of r.keys) next.add(k);
  selected.value = next;
}

/** 勾选 → 让服务端复核磁盘并换算成步骤 */
async function openPlan() {
  if (!scanId.value || !selected.value.size) return;
  error.value = null;
  try {
    plan.value = await api.organizePlan(scanId.value, [...selected.value], keepers.value);
    planOpen.value = true;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

function closePlan() {
  planOpen.value = false;
}

/**
 * 执行成功后立刻把这些条目从列表里摘掉，不等全量重扫。
 * 重扫要重新遍历整个资料库，几秒钟才回来，用户看到的却是「已经处理完了」。
 */
function forgetIssues(keys: Set<string>) {
  if (!keys.size) return;

  const remaining: OrganizeIssue[] = [];
  const byDetector: Record<string, number> = { ...(stats.value?.byDetector ?? {}) };
  const byLevel = { ...(stats.value?.byLevel ?? { auto: 0, check: 0, info: 0 }) };
  let removed = 0;

  for (const issue of issues.value) {
    if (keys.has(issueKey(issue))) {
      removed += 1;
      byDetector[issue.detector] = Math.max(0, (byDetector[issue.detector] ?? 0) - 1);
      byLevel[issue.level] = Math.max(0, byLevel[issue.level] - 1);
      continue;
    }
    remaining.push(issue);
  }

  issues.value = remaining;
  if (!stats.value || !removed) return;
  stats.value = {
    ...stats.value,
    issues: Math.max(0, stats.value.issues - removed),
    shown: Math.max(0, stats.value.shown - removed),
    byDetector,
    byLevel,
  };
}

async function applyCurrentPlan() {
  const current = plan.value;
  if (!current || applying.value) return;
  applying.value = true;
  const blocking = useBlockingStore();
  const submitted = new Set(selected.value);
  try {
    const res = await blocking.run(
      { label: '正在整理…', detail: '文件先移到回收站，随时可以整批撤销' },
      () => api.organizeApply(current.planId),
    );
    planOpen.value = false;
    plan.value = null;
    if (res.done > 0) forgetIssues(submitted);
    clearSelection();
    const trashedNote = res.trashed ? `，${res.trashed} 个已放进回收站` : '';
    if (res.failed) pushToast(`已整理 ${res.done} 处${trashedNote}，${res.failed} 处失败`, 'error');
    else pushToast(`已整理 ${res.done} 处${trashedNote}`, 'success');

    // 成功就不重扫了：列表已经就地更新，索引由服务端自己收敛。
    // 只有失败时才需要核对真实磁盘——把没做成的条目重新找回来。
    void Promise.all([loadBatches(), loadTrash()]);
    if (res.failed) void runScan();
  } catch (e) {
    pushToast(e instanceof Error ? e.message : String(e), 'error');
  } finally {
    applying.value = false;
  }
}

async function undo(batchId: string) {
  const blocking = useBlockingStore();
  try {
    const res = await blocking.run({ label: '正在撤销…' }, () => api.organizeUndo(batchId));
    if (res.failed) pushToast(`已还原 ${res.done} 处，${res.failed} 处没还原`, 'error');
    else pushToast(`已还原 ${res.done} 处`, 'success');
    const tasks: Promise<unknown>[] = [loadTrash(), loadBatches()];
    if (stats.value) tasks.push(runScan());
    await Promise.all(tasks);
  } catch (e) {
    pushToast(e instanceof Error ? e.message : String(e), 'error');
  }
}

/** 回收站里还原选中的几条 */
async function restoreTrash(ids: number[]) {
  if (!ids.length) return;
  const blocking = useBlockingStore();
  try {
    const res = await blocking.run({ label: '正在还原…' }, () => api.organizeTrashRestore(ids));
    if (res.failed) pushToast(`已还原 ${res.done} 个，${res.failed} 个没还原`, 'error');
    else pushToast(`已还原 ${res.done} 个`, 'success');
    const tasks: Promise<unknown>[] = [loadTrash(), loadBatches()];
    if (stats.value) tasks.push(runScan());
    await Promise.all(tasks);
  } catch (e) {
    pushToast(e instanceof Error ? e.message : String(e), 'error');
  }
}

/** 清空回收站：文件交给系统回收站，不是直接删 */
async function emptyTrash(batchId?: string) {
  const blocking = useBlockingStore();
  try {
    const res = await blocking.run(
      { label: '正在清空回收站…', detail: '文件会交给系统回收站' },
      () => api.organizeTrashEmpty(batchId),
    );
    if (res.failed) {
      const why = res.errors[0]?.message ? `（${res.errors[0].message}）` : '';
      pushToast(`已把 ${res.removed} 个移到系统回收站，${res.failed} 个没成功${why}`, 'error');
    } else {
      pushToast(`已把 ${res.removed} 个文件移到系统回收站`, 'success');
    }
    await Promise.all([loadTrash(), loadBatches()]);
  } catch (e) {
    pushToast(e instanceof Error ? e.message : String(e), 'error');
  }
}

export function useOrganize() {
  return {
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
    loadTrash,
    ensureLoaded,
    loadBatches,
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
  };
}
