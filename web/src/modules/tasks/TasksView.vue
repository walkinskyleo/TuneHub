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
        <CheckboxRoot :model-value="autoScan" class="checkbox" @update:model-value="setAutoScan">
          <CheckboxIndicator class="checkbox-ind"><IconCheck /></CheckboxIndicator>
        </CheckboxRoot>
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
import { computed, onMounted, ref } from 'vue';
import IconPlay from '~icons/ph/play';
import IconCheck from '~icons/ph/check';
import { api } from '../../api';
import UiButton from '../../components/ui/UiButton.vue';
import { useBlockingStore } from '../../stores/blocking';
import type { StartupReport, TaskResult, TasksInfo } from '../../api';

const blocking = useBlockingStore();

const tasks = ref<TasksInfo>({ tasks: [], last: {}, startup: null });
const startup = ref<StartupReport | null>(null);
const autoScan = ref(true);
const busy = ref(false);
const error = ref('');

const last = computed(() => tasks.value.last);

async function load() {
  try {
    tasks.value = await api.tasks();
    startup.value = tasks.value.startup;
    const cfg = await api.config();
    autoScan.value = cfg.startup?.autoScan !== false;
  } catch (e) {
    error.value = (e as Error).message;
  }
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

onMounted(load);
</script>

<style scoped>
.page {
  padding: 4px 0 24px;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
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
  margin-bottom: 16px;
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
.checkbox {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  border-radius: 5px;
  border: 1.5px solid var(--border);
  background: var(--surface);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.checkbox[data-state='checked'] {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.checkbox-ind {
  display: grid;
  place-items: center;
  font-size: 11px;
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
