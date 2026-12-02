<template>
  <section class="page">
    <div class="page-head">
      <div>
        <h2 class="page-title">运行任务</h2>
        <p class="page-sub">启动检测与手动任务。任务只读文件系统或维护索引，不会改动你的原文件。</p>
      </div>
      <div class="head-actions">
        <UiButton :disabled="busy" @click="doStartup">
          <IconPlay /><span>{{ busy ? '执行中…' : '重新执行启动检测' }}</span>
        </UiButton>
      </div>
    </div>

    <div v-if="error" class="err">{{ error }}</div>

    <section class="card">
      <header class="card-head">
        <h3 class="card-title">启动检测</h3>
        <span class="muted">{{ startup ? `上次运行 ${fmtTime(startup.ranAt)}` : '尚未运行' }}</span>
      </header>

      <div class="opt">
        <UiCheckbox
          :model-value="autoScan"
          aria-label="启动时发现变更就自动增量扫描"
          @update:model-value="setAutoScan"
        />
        <div>
          <div class="opt-title">启动时发现变更就自动增量扫描</div>
          <div class="opt-sub">关闭后只报告变更，不自动写入索引</div>
        </div>
      </div>

      <div v-if="startup" class="results">
        <div v-for="r in startup.results" :key="r.id" class="res" :class="r.severity">
          <span class="dot" />
          <div class="res-main">
            <div class="res-title">{{ r.name }}</div>
            <div class="res-sum">{{ r.summary }}</div>
            <div v-if="detailOf(r)" class="res-detail">{{ detailOf(r) }}</div>
          </div>
          <span class="res-ms">{{ r.durationMs }}ms</span>
        </div>
        <div v-if="startup.scan" class="scan-line">
          自动增量扫描 · 作品 {{ startup.scan.works }} · 变更 {{ startup.scan.changed }} · 移除 {{ startup.scan.removed }} ·
          复用 {{ startup.scan.reused }} · {{ startup.scan.durationMs }}ms
        </div>
        <div v-else class="scan-line muted">未触发自动扫描（没有变更，或已在上面关闭）</div>
      </div>
      <div v-else class="empty">还没有启动检测记录，点右上角运行一次。</div>
    </section>

    <section class="card">
      <header class="card-head">
        <h3 class="card-title">缩略图预热</h3>
        <span class="muted">{{ prewarmStateText }}</span>
      </header>

      <p class="opt-sub pw-hint">
        后台把封面预先压成 128 / 384 两档。只在你没在看图时干活（滚动首页时自动让路），详情页大图仍按需生成。
      </p>

      <div class="pw-bar">
        <div class="pw-fill" :style="{ width: `${prewarmPct}%` }" />
      </div>
      <div class="pw-line">
        <span>
          {{ prewarm.done }}/{{ prewarm.total }} 张 · 新生成 {{ prewarm.generated }} · 已存在
          {{ prewarm.existed }} · 失败 {{ prewarm.failed }}
        </span>
        <span class="muted">{{ prewarmElapsed }}</span>
      </div>

      <div class="pw-actions">
        <UiButton size="sm" :disabled="prewarm.running" @click="startPrewarm">
          {{ prewarm.state === 'done' ? '重新预热' : '开始预热' }}
        </UiButton>
        <UiButton v-if="prewarm.running" size="sm" variant="ghost" @click="stopPrewarm">停止</UiButton>
      </div>

      <div class="opt">
        <UiCheckbox
          :model-value="autoPrewarm"
          aria-label="启动后自动预热"
          @update:model-value="setAutoPrewarm"
        />
        <div>
          <div class="opt-title">启动后自动预热</div>
          <div class="opt-sub">服务启动 3 秒后自动开始；扫描出新封面后也会自动补一遍</div>
        </div>
      </div>
    </section>

    <section class="card">
      <header class="card-head"><h3 class="card-title">全部任务</h3></header>
      <table class="tbl">
        <thead>
          <tr>
            <th>任务</th>
            <th class="nowrap">上次运行</th>
            <th class="nowrap">结果</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in tasks.tasks" :key="t.id">
            <td>
              <div class="t-name">{{ t.name }}</div>
              <div class="t-desc">{{ t.description }}</div>
            </td>
            <td class="muted nowrap">{{ last[t.id] ? fmtTime(last[t.id].ranAt) : '—' }}</td>
            <td>
              <span v-if="last[t.id]" class="chip" :class="last[t.id].severity">{{ sevLabel(last[t.id].severity) }}</span>
              <span v-else class="muted">未运行</span>
            </td>
            <td class="right nowrap">
              <UiButton size="sm" variant="ghost" :disabled="busy" @click="runOne(t.id)">运行</UiButton>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref } from 'vue';
import IconPlay from '~icons/ph/play';
import { api } from '../../api';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import { useBlockingStore } from '../../stores/blocking';
import type { PrewarmStatus, StartupReport, TaskResult, TasksInfo } from '../../api';

const blocking = useBlockingStore();

const tasks = ref<TasksInfo>({ tasks: [], last: {}, startup: null });
const startup = ref<StartupReport | null>(null);
const autoScan = ref(true);
const busy = ref(false);
const error = ref('');

const last = computed(() => tasks.value.last);

/* ---- 缩略图预热：后台任务，运行中每秒轮询一次状态 ---- */
const prewarm = ref<PrewarmStatus>({
  state: 'idle',
  running: false,
  waiting: false,
  total: 0,
  done: 0,
  generated: 0,
  existed: 0,
  failed: 0,
  elapsedMs: 0,
});
const autoPrewarm = ref(true);
let prewarmTimer: ReturnType<typeof setInterval> | undefined;

const prewarmStateText = computed(() => {
  const p = prewarm.value;
  if (p.state === 'running') return p.waiting ? '等待空闲（你正在看图）' : '运行中';
  if (p.state === 'done') return '已完成';
  if (p.state === 'stopped') return '已停止';
  return '未运行';
});

const prewarmPct = computed(() => {
  const p = prewarm.value;
  if (!p.total) return p.state === 'done' ? 100 : 0;
  return Math.min(100, Math.round((p.done / p.total) * 100));
});

const prewarmElapsed = computed(() => {
  const s = Math.round(prewarm.value.elapsedMs / 1000);
  if (!s) return '';
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
});

async function loadPrewarm() {
  try {
    prewarm.value = await api.prewarmStatus();
  } catch {
    /* 轮询失败不打断界面 */
  }
  syncPrewarmTimer();
}

/** 页面是否处于激活状态：缓存期间不发轮询，哪怕此时还有一个请求在路上 */
let pageActive = true;

/** 只在运行时开定时器，停了就关掉，别一直打服务端 */
function syncPrewarmTimer() {
  if (!pageActive) {
    if (prewarmTimer) {
      clearInterval(prewarmTimer);
      prewarmTimer = undefined;
    }
    return;
  }
  if (prewarm.value.running && !prewarmTimer) {
    prewarmTimer = setInterval(() => void loadPrewarm(), 1000);
  } else if (!prewarm.value.running && prewarmTimer) {
    clearInterval(prewarmTimer);
    prewarmTimer = undefined;
  }
}

async function startPrewarm() {
  error.value = '';
  try {
    prewarm.value = await api.startPrewarm();
    syncPrewarmTimer();
  } catch (e) {
    error.value = (e as Error).message;
  }
}

async function stopPrewarm() {
  try {
    prewarm.value = await api.stopPrewarm();
    syncPrewarmTimer();
  } catch (e) {
    error.value = (e as Error).message;
  }
}

async function setAutoPrewarm(v: boolean | 'indeterminate') {
  autoPrewarm.value = v === true;
  try {
    await api.saveConfig({ startup: { prewarm: autoPrewarm.value } });
  } catch (e) {
    error.value = (e as Error).message;
  }
}

async function load() {
  try {
    tasks.value = await api.tasks();
    startup.value = tasks.value.startup;
    const cfg = await api.config();
    autoScan.value = cfg.startup?.autoScan !== false;
    autoPrewarm.value = cfg.startup?.prewarm !== false;
  } catch (e) {
    error.value = (e as Error).message;
  }
  await loadPrewarm();
}

async function doStartup() {
  busy.value = true;
  error.value = '';
  try {
    // 5 个启动任务顺序跑，其中「检测变更」要遍历整个资料库（几秒到几十秒），
    // 期间服务端单线程，别的请求都会排队
    await blocking.run(
      { label: '正在执行启动检测…', detail: '逐个检查变更、资料库可达性、数据库完整性与元数据缺口' },
      async () => {
        startup.value = await api.runStartup();
        tasks.value = await api.tasks();
      }
    );
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

async function runOne(id: string) {
  busy.value = true;
  error.value = '';
  try {
    const name = tasks.value.tasks.find((t) => t.id === id)?.name ?? '任务';
    await blocking.run({ label: `正在执行「${name}」…`, detail: '检测类任务需要遍历文件系统' }, async () => {
      await api.runTask(id);
      tasks.value = await api.tasks();
      startup.value = tasks.value.startup;
    });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

async function setAutoScan(v: boolean | 'indeterminate') {
  autoScan.value = v === true;
  try {
    await api.saveConfig({ startup: { autoScan: autoScan.value } });
  } catch (e) {
    error.value = (e as Error).message;
  }
}

function sevLabel(s: TaskResult['severity']) {
  return s === 'error' ? '错误' : s === 'warn' ? '需关注' : s === 'info' ? '提示' : '正常';
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function detailOf(r: TaskResult) {
  const d = r.details as Record<string, unknown>;
  const parts: string[] = [];
  for (const k of ['added', 'changed', 'missing', 'gone']) {
    const v = d[k];
    if (Array.isArray(v) && v.length) parts.push((v as string[]).slice(0, 3).join('、'));
  }
  return parts.length ? `例：${parts.join(' | ')}` : '';
}

/** 首次 onActivated 与 onMounted 同时发生，只让 onMounted 负责第一次加载 */
let activatedOnce = false;

onMounted(load);
onActivated(() => {
  pageActive = true;
  if (!activatedOnce) {
    activatedOnce = true;
    return;
  }
  void load();
});
onDeactivated(() => {
  // 页面进缓存后不再每秒轮询；回来时 load() 会按当前运行状态重建定时器
  pageActive = false;
  if (prewarmTimer) clearInterval(prewarmTimer);
  prewarmTimer = undefined;
});
onUnmounted(() => {
  if (prewarmTimer) clearInterval(prewarmTimer);
  prewarmTimer = undefined;
});
</script>

<style scoped>
.page {
  /* 左右留白跟其他页面一致（.content-inner 的 padding 归零后由页面自己给） */
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.page-title {
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 600;
}
.page-sub {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-2);
}
.err {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--accent-weak);
  color: var(--accent);
  font-size: 13px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px 16px 16px;
}
.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
}
.card-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
}
.muted {
  color: var(--text-3);
  font-size: 12px;
}
.opt {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-2);
  margin-bottom: 12px;
}
.opt-title {
  font-size: 13px;
}
.opt-sub {
  font-size: 11.5px;
  color: var(--text-3);
  margin-top: 2px;
}
.pw-hint {
  margin: 0 0 12px;
}
.pw-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
  margin-bottom: 8px;
}
.pw-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent-strong));
  transition: width 0.3s ease;
}
.pw-line {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 11.5px;
  color: var(--text-2);
  margin-bottom: 12px;
  font-variant-numeric: tabular-nums;
}
.pw-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.opt > .ui-checkbox {
  margin-top: 1px;
}
.results {
  display: flex;
  flex-direction: column;
}
.res {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 2px;
  border-top: 1px solid var(--border);
}
.res:first-child {
  border-top: none;
}
.dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-top: 6px;
  background: var(--text-3);
}
.res.warn .dot {
  background: #f59e0b;
}
.res.error .dot {
  background: var(--accent);
}
.res.info .dot {
  background: #3b82f6;
}
.res-main {
  flex: 1 1 auto;
  min-width: 0;
}
.res-title {
  font-size: 13px;
}
.res-sum {
  font-size: 12px;
  color: var(--text-2);
  margin-top: 2px;
}
.res-detail {
  font-size: 11.5px;
  color: var(--text-3);
  margin-top: 3px;
  word-break: break-all;
}
.res-ms {
  flex: 0 0 auto;
  font-size: 11px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.scan-line {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--border);
  font-size: 12px;
  color: var(--text-2);
}
.empty {
  padding: 18px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 12.5px;
}
.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.tbl th {
  text-align: left;
  font-weight: 500;
  color: var(--text-3);
  font-size: 11.5px;
  padding: 0 8px 8px 0;
  border-bottom: 1px solid var(--border);
}
.tbl td {
  padding: 10px 8px 10px 0;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
.tbl tr:last-child td {
  border-bottom: none;
}
.t-name {
  font-size: 13px;
}
.t-desc {
  font-size: 11.5px;
  color: var(--text-3);
  margin-top: 2px;
  max-width: 460px;
}
.chip {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: var(--surface-2);
  color: var(--text-2);
}
.chip.ok {
  background: #e8f7ee;
  color: #17803d;
}
.chip.info {
  background: #eaf1fe;
  color: #1d4ed8;
}
.chip.warn {
  background: #fef3e2;
  color: #b45309;
}
.chip.error {
  background: var(--accent-weak);
  color: var(--accent);
}
:global([data-theme='dark']) .chip.ok {
  background: #10301c;
  color: #4ade80;
}
:global([data-theme='dark']) .chip.info {
  background: #12234a;
  color: #93b4fd;
}
:global([data-theme='dark']) .chip.warn {
  background: #3a2708;
  color: #fbbf24;
}
.right {
  text-align: right;
}
.nowrap {
  white-space: nowrap;
}
</style>
