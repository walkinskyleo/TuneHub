import './style.css';
import '@tunehub/plugin-sdk/ui';
import '@tunehub/plugin-sdk/ui.css';
import { connectTheme } from '@tunehub/plugin-sdk/theme';
import {
  DEFAULT_SETTINGS,
  FORMATS,
  clampSettings,
  codecLabel,
  formatById,
  formatHasBitrate,
  type ConvertSettings,
  type FormatId,
  type WavDepth,
} from './lib/formats';
import { convertAudio, ensureEncoder, probeAudio, type AudioInfo, type ConvertResult } from './lib/convert';
import { safeBaseName } from './lib/names';

interface LibraryItem {
  id: number;
  work_title?: string | null;
  base_title?: string | null;
  rel_path?: string | null;
  ext?: string | null;
  duration?: number | null;
  sample_rate?: number | null;
  channels?: number | null;
  size?: number | null;
  bitrate?: number | null;
  artist?: string | null;
}

interface Source {
  kind: 'library' | 'file';
  name: string;
  url: string;
  blob?: Blob;
  item?: LibraryItem;
  file?: File;
}

interface ResultState {
  blob: Blob;
  url: string;
  name: string;
  info: AudioInfo;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const el = {
  formatGrid: $<HTMLDivElement>('formatGrid'),
  bitrateField: $<HTMLDivElement>('bitrateField'),
  bitrate: $<HTMLSelectElement>('bitrate'),
  sampleRate: $<HTMLSelectElement>('sampleRate'),
  channels: $<HTMLSelectElement>('channels'),
  wavDepthField: $<HTMLDivElement>('wavDepthField'),
  wavDepth: $<HTMLSelectElement>('wavDepth'),
  formatHint: $<HTMLParagraphElement>('formatHint'),
  estimate: $<HTMLDivElement>('estimate'),
  convertBtn: $<HTMLElement & { disabled: boolean }>('convertBtn'),
  sourceCard: $<HTMLDivElement>('sourceCard'),
  sourceBadge: $<HTMLSpanElement>('sourceBadge'),
  libraryPane: $<HTMLDivElement>('libraryPane'),
  filePane: $<HTMLDivElement>('filePane'),
  librarySearch: $<HTMLInputElement>('librarySearch'),
  libraryCount: $<HTMLSpanElement>('libraryCount'),
  libraryList: $<HTMLDivElement>('libraryList'),
  dropZone: $<HTMLDivElement>('dropZone'),
  fileInput: $<HTMLInputElement>('fileInput'),
  progressPanel: $<HTMLElement>('progressPanel'),
  progressTitle: $<HTMLElement>('progressTitle'),
  progressPct: $<HTMLElement>('progressPct'),
  progressBar: $<HTMLDivElement>('progressBar'),
  progressTime: $<HTMLElement>('progressTime'),
  cancelBtn: $<HTMLButtonElement>('cancelBtn'),
  resultPanel: $<HTMLElement>('resultPanel'),
  toast: $<HTMLDivElement>('toast'),
};

let settings: ConvertSettings = clampSettings({ ...DEFAULT_SETTINGS });
let source: Source | null = null;
let sourceInfo: AudioInfo | null = null;
let sourceError = '';
let sourceSeq = 0;
let result: ResultState | null = null;
let converting = false;
let abort: AbortController | null = null;
let libraryItems: LibraryItem[] = [];
let searchTimer: number | undefined;
let toastTimer: number | undefined;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[char] ?? char;
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '发生未知错误，请重试。';
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const digits = index === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[index]}`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatRate(rate: number): string {
  return `${(rate / 1000).toFixed(rate % 1000 === 0 ? 0 : 1)} kHz`;
}

function toast(message: string, tone: 'info' | 'error' | 'warn' = 'info'): void {
  el.toast.textContent = message;
  el.toast.dataset.tone = tone;
  el.toast.hidden = false;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.toast.hidden = true;
  }, tone === 'error' ? 5200 : 3000);
}

function initTheme(): void {
  connectTheme();
}

function itemTitle(item: LibraryItem): string {
  const fallback = item.rel_path?.split(/[\\/]/).pop() ?? '未命名音频';
  return item.base_title || item.work_title || fallback;
}

function itemMeta(item: LibraryItem): string {
  const bits: string[] = [];
  if (item.work_title && item.work_title !== itemTitle(item)) bits.push(item.work_title);
  if (item.artist) bits.push(item.artist);
  if (item.ext) bits.push(item.ext.toUpperCase());
  if (item.duration) bits.push(formatDuration(item.duration));
  if (item.sample_rate) bits.push(formatRate(item.sample_rate));
  if (item.channels) bits.push(`${item.channels} 声道`);
  if (item.size) bits.push(formatSize(item.size));
  return bits.join(' · ');
}

function renderFormatGrid(): void {
  el.formatGrid.innerHTML = FORMATS.map(
    (format) => `<button type="button" class="format" data-format="${format.id}" aria-pressed="false">
      <span class="format-top"><span class="format-name">${format.label}</span><span class="format-sub">${format.sublabel}</span></span>
      <span class="format-note">${format.note}</span>
    </button>`,
  ).join('');
}

function updateOutputControls(): void {
  const format = formatById(settings.format);
  for (const button of el.formatGrid.querySelectorAll<HTMLButtonElement>('[data-format]')) {
    const active = button.dataset.format === format.id;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }

  el.bitrateField.hidden = !formatHasBitrate(format);
  el.bitrate.innerHTML = format.bitrates
    .map((bitrate) => `<option value="${bitrate}">${bitrate} kbps</option>`)
    .join('');
  el.bitrate.value = String(settings.bitrateKbps);

  el.sampleRate.innerHTML = format.sampleRates
    .map((rate) => `<option value="${rate}">${rate === 0 ? '保持原样' : formatRate(rate)}</option>`)
    .join('');
  el.sampleRate.value = String(settings.sampleRate);

  el.wavDepthField.hidden = format.id !== 'wav';
  el.wavDepth.value = String(settings.wavDepth);
  el.formatHint.textContent = format.note;
  updateEstimate();
  updateConvertButton();
}

function updateEstimate(): void {
  if (!sourceInfo || !Number.isFinite(sourceInfo.duration) || sourceInfo.duration <= 0) {
    el.estimate.textContent = '选择音频后显示预计输出体积';
    return;
  }
  const format = formatById(settings.format);
  const rate = settings.sampleRate || sourceInfo.sampleRate;
  const channels = settings.channels || sourceInfo.channels;
  let bytes: number;
  if (format.id === 'wav') {
    bytes = rate * channels * (settings.wavDepth / 8) * sourceInfo.duration;
  } else if (format.id === 'flac') {
    bytes = rate * channels * 2 * sourceInfo.duration * 0.55;
  } else {
    bytes = (settings.bitrateKbps * 1000 * sourceInfo.duration) / 8;
  }
  el.estimate.textContent = `预计输出约 ${formatSize(bytes)}${format.id === 'flac' ? '（估算）' : ''}`;
}

function updateConvertButton(): void {
  el.convertBtn.disabled = converting || !source || !source.blob || !sourceInfo || Boolean(sourceError);
  el.convertBtn.textContent = converting ? '正在转换…' : `转换为 ${formatById(settings.format).label}`;
}

function setControlsDisabled(disabled: boolean): void {
  for (const button of el.formatGrid.querySelectorAll<HTMLButtonElement>('button')) button.disabled = disabled;
  for (const select of [el.bitrate, el.sampleRate, el.channels, el.wavDepth]) select.disabled = disabled;
}

function renderSourceCard(): void {
  if (!source) {
    el.sourceCard.hidden = true;
    el.sourceCard.innerHTML = '';
    el.sourceBadge.textContent = '未选择';
    return;
  }

  el.sourceCard.hidden = false;
  el.sourceBadge.textContent = source.kind === 'library' ? '来自音频库' : '本地文件';
  const title = escapeHtml(source.name);
  let meta = '正在读取音频信息…';
  if (sourceInfo) {
    meta = [
      codecLabel(sourceInfo.codec),
      formatDuration(sourceInfo.duration),
      formatRate(sourceInfo.sampleRate),
      `${sourceInfo.channels} 声道`,
      formatSize(sourceInfo.size),
    ].join(' · ');
  }
  if (sourceError) meta = sourceError;

  el.sourceCard.innerHTML = `
    <div class="source-row">
      <div class="source-art" aria-hidden="true">♫</div>
      <div class="source-main">
        <strong class="source-name" title="${escapeHtml(source.name)}">${title}</strong>
        <span class="source-meta${sourceError ? ' is-error' : ''}">${escapeHtml(meta)}</span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-clear>移除</button>
    </div>
    ${source.url ? `<audio class="source-audio" controls preload="metadata" src="${escapeHtml(source.url)}"></audio>` : ''}
    ${sourceError ? '<p class="inline-error">无法读取这个文件，换一个音频试试。</p>' : ''}
  `;
}

function clearResult(): void {
  if (result) {
    URL.revokeObjectURL(result.url);
    result = null;
  }
  el.resultPanel.hidden = true;
  el.resultPanel.innerHTML = '';
}

function resetSource(): void {
  sourceSeq += 1;
  if (source?.kind === 'file' && source.url.startsWith('blob:')) URL.revokeObjectURL(source.url);
  source = null;
  sourceInfo = null;
  sourceError = '';
  clearResult();
  renderSourceCard();
  updateEstimate();
  updateConvertButton();
}

function selectLibraryItem(item: LibraryItem): void {
  const ext = item.ext || 'audio';
  void selectSource({
    kind: 'library',
    name: `${itemTitle(item)}.${ext}`,
    url: `/media/${item.id}`,
    item,
  });
}

async function fetchBlob(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`读取音频失败（HTTP ${response.status}）`);
  return response.blob();
}

async function selectSource(next: Source): Promise<void> {
  const seq = ++sourceSeq;
  clearResult();
  if (source?.kind === 'file' && source.url.startsWith('blob:')) URL.revokeObjectURL(source.url);
  source = next;
  sourceInfo = null;
  sourceError = '';
  renderSourceCard();
  updateConvertButton();

  try {
    const blob = next.blob ?? (await fetchBlob(next.url));
    if (seq !== sourceSeq) return;
    next.blob = blob;
    const info = await probeAudio(blob);
    if (seq !== sourceSeq) return;
    sourceInfo = info;
  } catch (error) {
    if (seq !== sourceSeq) return;
    sourceError = errorMessage(error);
  }
  renderSourceCard();
  updateEstimate();
  updateConvertButton();
  if (sourceError) toast(sourceError, 'error');
}

function selectFile(file: File | undefined): void {
  if (!file) return;
  const nameOk = /\.(mp3|wav|flac|m4a|aac|ogg|oga|opus|webm|aiff?|wma|ape)$/i.test(file.name);
  if (!file.type.startsWith('audio/') && !nameOk) {
    toast('请选择音频文件。', 'error');
    return;
  }
  const url = URL.createObjectURL(file);
  void selectSource({ kind: 'file', name: file.name, url, blob: file, file });
}

function renderLibrary(): void {
  if (libraryItems.length === 0) {
    el.libraryList.innerHTML = '<div class="empty">音频库里还没有音频，先到「音频库」导入或直接拖入本地文件。</div>';
    el.libraryCount.textContent = '';
    return;
  }
  el.libraryCount.textContent = `显示 ${libraryItems.length} 条`;
  const activeId = source?.item?.id;
  el.libraryList.innerHTML = libraryItems
    .map(
      (item) => `<button type="button" class="asset${item.id === activeId ? ' is-active' : ''}" data-id="${item.id}">
        <span class="asset-main">
          <span class="asset-name">${escapeHtml(itemTitle(item))}</span>
          <span class="asset-meta">${escapeHtml(itemMeta(item))}</span>
        </span>
        <span class="asset-action">${item.id === activeId ? '已选择' : '选择'}</span>
      </button>`,
    )
    .join('');
}

async function loadLibrary(query = ''): Promise<void> {
  el.libraryList.innerHTML = '<div class="empty">正在读取音频库…</div>';
  try {
    const response = await fetch(`/api/audio?limit=100&q=${encodeURIComponent(query)}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { items?: LibraryItem[]; total?: number };
    libraryItems = Array.isArray(data.items) ? data.items : [];
    renderLibrary();
    if (typeof data.total === 'number' && data.total > libraryItems.length) {
      el.libraryCount.textContent = `显示 ${libraryItems.length} / ${data.total} 条`;
    }
  } catch (error) {
    el.libraryList.innerHTML = `<div class="empty is-error">音频库加载失败：${escapeHtml(errorMessage(error))}</div>`;
    el.libraryCount.textContent = '';
  }
}

function switchTab(tab: 'library' | 'file'): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
    button.classList.toggle('is-active', button.dataset.tab === tab);
  }
  el.libraryPane.hidden = tab !== 'library';
  el.filePane.hidden = tab !== 'file';
}

function showProgress(ratio: number, processedTime: number, label: string): void {
  el.progressPanel.hidden = false;
  el.resultPanel.hidden = true;
  const percent = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  el.progressTitle.textContent = percent >= 100 ? `正在写入 ${label} 文件…` : `正在转换为 ${label}…`;
  el.progressPct.textContent = `${percent}%`;
  el.progressBar.style.width = `${percent}%`;
  const total = sourceInfo?.duration ?? 0;
  if (processedTime > 0 && total > 0) {
    el.progressTime.textContent = `已处理 ${formatDuration(Math.min(processedTime, total))} / ${formatDuration(total)}`;
  } else {
    el.progressTime.textContent = '正在准备音频数据…';
  }
}

function hideProgress(): void {
  el.progressPanel.hidden = true;
  el.progressBar.style.width = '0%';
}

function renderResult(): void {
  if (!result) return;
  const format = formatById(settings.format);
  const info = result.info;
  el.resultPanel.hidden = false;
  el.resultPanel.innerHTML = `
    <div class="result-head">
      <div class="result-art" aria-hidden="true">✓</div>
      <div class="result-main">
        <strong>转换完成</strong>
        <span>${escapeHtml(result.name)} · ${formatSize(result.blob.size)} · ${formatDuration(info.duration)}</span>
      </div>
      <th-button variant="primary" size="sm" data-download>下载文件</th-button>
    </div>
    <div class="result-meta">
      <span>${format.label}</span>
      <span>${formatRate(info.sampleRate)}</span>
      <span>${info.channels} 声道</span>
      ${format.lossy
        ? `<span>${settings.bitrateKbps} kbps</span>`
        : format.id === 'wav'
          ? `<span>${settings.wavDepth === 24 ? '24-bit' : '16-bit'}</span>`
          : '<span>无损</span>'}
      <span>${codecLabel(info.codec)}</span>
    </div>
    <audio class="result-audio" controls preload="metadata" src="${result.url}"></audio>
    <p class="result-hint">文件只在本地生成。点击「下载文件」保存到电脑，或换一种格式继续转换。</p>
  `;
}

function downloadResult(): void {
  if (!result) return;
  const anchor = document.createElement('a');
  anchor.href = result.url;
  anchor.download = result.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  toast('已开始下载');
}

async function startConvert(): Promise<void> {
  if (!source?.blob || !sourceInfo || converting) return;
  const format = formatById(settings.format);
  const controller = new AbortController();
  converting = true;
  abort = controller;
  setControlsDisabled(true);
  updateConvertButton();
  showProgress(0, 0, format.label);

  try {
    const supported = await ensureEncoder(format.id);
    if (!supported) throw new Error(`当前浏览器不支持 ${format.label} 编码，请换一种格式。`);
    const conversion: ConvertResult = await convertAudio(source.blob, settings, {
      signal: controller.signal,
      onProgress: (ratio, processedTime) => showProgress(ratio, processedTime, format.label),
    });
    if (controller.signal.aborted) {
      toast('已取消转换', 'warn');
      return;
    }
    if (result) URL.revokeObjectURL(result.url);
    result = {
      blob: conversion.blob,
      url: URL.createObjectURL(conversion.blob),
      name: `${safeBaseName(source.name)}.${format.ext}`,
      info: conversion.info,
    };
    renderResult();
    toast('转换完成');
  } catch (error) {
    if (controller.signal.aborted) toast('已取消转换', 'warn');
    else toast(errorMessage(error), 'error');
  } finally {
    converting = false;
    if (abort === controller) abort = null;
    hideProgress();
    setControlsDisabled(false);
    updateConvertButton();
  }
}

function bindEvents(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab === 'file' ? 'file' : 'library'));
  });

  el.formatGrid.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-format]');
    if (!button || converting) return;
    const id = button.dataset.format as FormatId | undefined;
    if (!id) return;
    settings = clampSettings({ ...settings, format: id });
    updateOutputControls();
  });

  el.bitrate.addEventListener('change', () => {
    settings.bitrateKbps = Number(el.bitrate.value) || settings.bitrateKbps;
    updateEstimate();
  });
  el.sampleRate.addEventListener('change', () => {
    settings.sampleRate = Number(el.sampleRate.value) || 0;
    updateEstimate();
  });
  el.channels.addEventListener('change', () => {
    const value = Number(el.channels.value);
    settings.channels = value === 1 || value === 2 ? value : 0;
    updateEstimate();
  });
  el.wavDepth.addEventListener('change', () => {
    settings.wavDepth = (Number(el.wavDepth.value) === 24 ? 24 : 16) as WavDepth;
    updateEstimate();
  });

  el.convertBtn.addEventListener('click', () => void startConvert());
  el.cancelBtn.addEventListener('click', () => {
    abort?.abort();
  });

  el.sourceCard.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('[data-clear]')) resetSource();
  });

  el.resultPanel.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('[data-download]')) downloadResult();
  });

  el.libraryList.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-id]');
    if (!button) return;
    const item = libraryItems.find((candidate) => String(candidate.id) === button.dataset.id);
    if (item) selectLibraryItem(item);
  });

  el.librarySearch.addEventListener('input', () => {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void loadLibrary(el.librarySearch.value.trim()), 250);
  });

  el.fileInput.addEventListener('change', () => {
    selectFile(el.fileInput.files?.[0]);
    el.fileInput.value = '';
  });

  for (const type of ['dragenter', 'dragover']) {
    el.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      el.dropZone.classList.add('is-over');
    });
  }
  for (const type of ['dragleave', 'drop']) {
    el.dropZone.addEventListener(type, (event) => {
      event.preventDefault();
      el.dropZone.classList.remove('is-over');
    });
  }
  el.dropZone.addEventListener('drop', (event) => {
    const file = (event as DragEvent).dataTransfer?.files?.[0];
    selectFile(file);
  });

  window.addEventListener('beforeunload', () => {
    if (source?.kind === 'file' && source.url.startsWith('blob:')) URL.revokeObjectURL(source.url);
    if (result) URL.revokeObjectURL(result.url);
  });
}

function init(): void {
  initTheme();
  renderFormatGrid();
  updateOutputControls();
  bindEvents();
  renderSourceCard();
  updateConvertButton();
  void loadLibrary();
}

init();
