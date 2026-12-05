import { fetch, j } from './client';
import type {
  AppConfig,
  AssetRole,
  ExtType,
  ExtTypeList,
  ExtTypePatch,
  PrewarmStatus,
  SavedView,
  SavedViewScope,
  ScanProgress,
  ScanResult,
  ScanRule,
  ScanRuleKind,
  StartupConfig,
  StartupReport,
  Stats,
  TaskResult,
  TasksInfo,
} from './types';

/** 系统设置：统计、配置、扫描、后台任务、保存视图、扫描规则、文件类型字典。 */
export const systemApi = {
  savedViews(scope?: SavedViewScope) {
    const p = scope ? `?scope=${scope}` : '';
    return fetch(`/api/saved-views${p}`).then((r) => j<{ items: SavedView[] }>(r));
  },
  createSavedView(body: { scope: SavedViewScope; name: string; config: string; isDefault?: boolean }) {
    return fetch('/api/saved-views', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: SavedView }>(r));
  },
  updateSavedView(id: number, body: { name?: string; config?: string; isDefault?: boolean }) {
    return fetch(`/api/saved-views/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: SavedView }>(r));
  },
  deleteSavedView(id: number) {
    return fetch(`/api/saved-views/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: true }>(r));
  },
  scanRules() {
    return fetch('/api/scan-rules').then((r) => j<{ items: ScanRule[] }>(r));
  },
  createScanRule(body: { kind: ScanRuleKind; pattern: string; enabled?: boolean }) {
    return fetch('/api/scan-rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: ScanRule }>(r));
  },
  updateScanRule(id: number, body: { pattern?: string; enabled?: boolean }) {
    return fetch(`/api/scan-rules/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: true; item: ScanRule }>(r));
  },
  deleteScanRule(id: number) {
    return fetch(`/api/scan-rules/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: true }>(r));
  },
  stats() {
    return fetch('/api/stats').then((r) => j<Stats>(r));
  },
  config() {
    return fetch('/api/config').then((r) => j<AppConfig>(r));
  },
  saveConfig(body: { port?: number; startup?: Partial<StartupConfig> }) {
    return fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: boolean; restartRequired: boolean; config: AppConfig }>(r));
  },
  /**
   * 触发扫描。
   * `reparseAudio`：强制重读音频元数据；默认 false = 没变的文件复用库里的数字。
   */
  scan(mode: 'incremental' | 'full' = 'incremental', opts: { reparseAudio?: boolean } = {}) {
    return fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, reparseAudio: opts.reparseAudio === true }),
    }).then((r) => j<ScanResult>(r));
  },
  scanProgress() {
    return fetch('/api/scan/progress').then((r) => j<ScanProgress>(r));
  },
  tasks() {
    return fetch('/api/tasks').then((r) => j<TasksInfo>(r));
  },
  runTask(id: string) {
    return fetch(`/api/tasks/${encodeURIComponent(id)}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<TaskResult>(r));
  },
  runStartup() {
    return fetch('/api/tasks/run-startup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<StartupReport>(r));
  },
  prewarmStatus() {
    return fetch('/api/tasks/prewarm').then((r) => j<PrewarmStatus>(r));
  },
  startPrewarm() {
    return fetch('/api/tasks/prewarm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<PrewarmStatus>(r));
  },
  stopPrewarm() {
    return fetch('/api/tasks/prewarm/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).then((r) => j<PrewarmStatus>(r));
  },
  extTypes() {
    return fetch('/api/ext-types').then((r) => j<ExtTypeList>(r));
  },
  saveExtType(ext: string, patch: ExtTypePatch) {
    const body = { ...patch } as Record<string, unknown>;
    if (typeof body.enabled === 'boolean') body.enabled = body.enabled ? 1 : 0;
    return fetch(`/api/ext-types/${encodeURIComponent(ext)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => j<{ ok: boolean; item: ExtType }>(r));
  },
  adoptExts(exts: string[], role: AssetRole = 'other', label?: string | null) {
    return fetch('/api/ext-types/adopt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exts, role, label: label || null }),
    }).then((r) => j<{ ok: boolean; updated: number }>(r));
  },
  deleteExtType(ext: string) {
    return fetch(`/api/ext-types/${encodeURIComponent(ext)}`, { method: 'DELETE' }).then((r) =>
      j<{ ok: boolean; deleted?: boolean; reset?: boolean; item?: ExtType }>(r),
    );
  },
};
