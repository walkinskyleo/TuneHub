import './style.css';
import { connectTheme } from '@tunehub/plugin-sdk/theme';
import { connectHostBridge } from '@tunehub/plugin-sdk/bridge';
import {
  createRecorder,
  createWaveform,
  waveformColors,
  type RecorderHandle,
  type Region,
  type WaveformHandle,
} from '@tunehub/plugin-sdk/wavesurfer';
import { formatBytes, formatClock, formatTimer, safeBaseName, stampName } from './lib/time';
import { clampRange, peakLevel, trimBuffer } from './lib/trim';
import { encodeWav16 } from './lib/wav';
import { saveBlob } from './lib/save';

interface AudioItem {
  id: number;
  work_title?: string | null;
  rel_path?: string | null;
  duration?: number | null;
  sample_rate?: number | null;
  channels?: number | null;
}

interface LibraryResponse {
  items?: AudioItem[];
}

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`missing #${id}`);
  return element as T;
};

const els = {
  btnRecord: byId<HTMLButtonElement>('btnRecord'),
  recordLabel: byId<HTMLSpanElement>('recordLabel'),
  btnLibrary: byId<HTMLButtonElement>('btnLibrary'),
  btnLocal: byId<HTMLButtonElement>('btnLocal'),
  btnSelectAll: byId<HTMLButtonElement>('btnSelectAll'),
  btnExport: byId<HTMLButtonElement>('btnExport'),
  fileInput: byId<HTMLInputElement>('fileInput'),
  sourceCard: byId<HTMLElement>('sourceCard'),
  sourceName: byId<HTMLDivElement>('sourceName'),
  sourceMeta: byId<HTMLDivElement>('sourceMeta'),
  btnClear: byId<HTMLButtonElement>('btnClear'),
  waveWrap: byId<HTMLDivElement>('waveWrap'),
  waveHint: byId<HTMLSpanElement>('waveHint'),
  selInfo: byId<HTMLSpanElement>('selInfo'),
  emptyHint: byId<HTMLDivElement>('emptyHint'),
  btnPlay: byId<HTMLButtonElement>('btnPlay'),
  curTime: byId<HTMLSpanElement>('curTime'),
  totalTime: byId<HTMLSpanElement>('totalTime'),
  recState: byId<HTMLDivElement>('recState'),
  recTimer: byId<HTMLSpanElement>('recTimer'),
  recCard: byId<HTMLElement>('recCard'),
  recWave: byId<HTMLDivElement>('recWave'),
  recTimerBig: byId<HTMLSpanElement>('recTimerBig'),
  srInfo: byId<HTMLSpanElement>('srInfo'),
  libraryModal: byId<HTMLDivElement>('libraryModal'),
  btnCloseLibrary: byId<HTMLButtonElement>('btnCloseLibrary'),
  libSearch: byId<HTMLInputElement>('libSearch'),
  libList: byId<HTMLDivElement>('libList'),
  toast: byId<HTMLDivElement>('toast'),
};

let buffer: AudioBuffer | null = null;
let sourceName = '';
let sourceKind = '音频';
let sourceBytes = 0;
let selection = { start: 0, end: 0 };
let current = 0;
let activeRegion: Region | null = null;
let creatingRegion = false;
let suppressInteractionUntil = 0;

let audioContext: AudioContext | null = null;
let recorder: RecorderHandle | null = null;
let recording = false;
let recordLimitId = 0;
let exportBusy = false;

const bridge = connectHostBridge();

let libSearchTimer = 0;
let toastTimer = 0;

const wave: WaveformHandle = createWaveform(els.waveWrap, {
  height: 190,
  barWidth: 2,
  barGap: 1,
  barRadius: 2,
});
const { wavesurfer, regions } = wave;

function ensureContext(): AudioContext {
  audioContext ??= new AudioContext();
  return audioContext;
}

function toast(message: string, tone: 'info' | 'error' = 'info'): void {
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', tone === 'error');
  els.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 2800);
}

function setControlsEnabled(enabled: boolean): void {
  els.btnPlay.disabled = !enabled;
  els.btnSelectAll.disabled = !enabled;
  els.btnExport.disabled = !enabled;
  els.btnClear.disabled = !enabled;
  els.waveWrap.classList.toggle('is-ready', enabled);
}

function updateTransport(): void {
  const playing = wavesurfer.isPlaying();
  els.curTime.textContent = formatClock(current);
  els.totalTime.textContent = buffer ? formatClock(buffer.duration) : '00:00.0';
  els.btnPlay.textContent = playing ? '❚❚' : '▶';
  els.btnPlay.setAttribute('aria-label', playing ? '暂停' : '播放');
}

function updateSelectionUI(): void {
  if (!buffer) {
    els.selInfo.textContent = '';
    return;
  }
  const range = clampRange(selection.start, selection.end, buffer.duration);
  const length = Math.max(0, range.end - range.start);
  if (length >= buffer.duration - 0.01) {
    els.selInfo.textContent = `整段 · ${buffer.duration.toFixed(1)} 秒`;
  } else {
    els.selInfo.textContent = `${formatClock(range.start)} – ${formatClock(range.end)} · ${length.toFixed(1)} 秒`;
  }
}

function updateSourceCard(): void {
  if (!buffer) {
    els.sourceCard.hidden = true;
    els.srInfo.textContent = '—';
    return;
  }
  const parts = [
    formatClock(buffer.duration),
    `${(buffer.sampleRate / 1000).toFixed(1)} kHz`,
    `${buffer.numberOfChannels} 声道`,
  ];
  if (sourceBytes > 0) parts.push(formatBytes(sourceBytes));
  els.sourceName.textContent = sourceName;
  els.sourceMeta.textContent = `${sourceKind} · ${parts.join(' · ')}`;
  els.sourceCard.hidden = false;
  els.srInfo.textContent = `${buffer.sampleRate} Hz · ${buffer.numberOfChannels} ch`;
  els.waveHint.textContent = sourceKind === '录音' ? '新录音' : '已载入音频';
}

function updateAll(): void {
  updateTransport();
  updateSelectionUI();
  updateSourceCard();
}

function removeActiveRegion(): void {
  if (!activeRegion) return;
  activeRegion.remove();
  activeRegion = null;
}

function pause(): void {
  if (!wavesurfer.isPlaying()) return;
  current = wavesurfer.getCurrentTime();
  wavesurfer.pause();
  updateTransport();
}

function seek(time: number): void {
  if (!buffer) return;
  const target = Math.max(0, Math.min(buffer.duration, time));
  current = target;
  wavesurfer.setTime(target);
  updateTransport();
}

function selectAll(): void {
  if (!buffer) return;
  pause();
  selection = { start: 0, end: buffer.duration };
  current = 0;
  wavesurfer.setTime(0);
  removeActiveRegion();
  creatingRegion = true;
  activeRegion = regions.addRegion({
    start: 0,
    end: buffer.duration,
    color: waveformColors().region,
    drag: false,
    resize: true,
    resizeStart: true,
    resizeEnd: true,
    minLength: 0.05,
  });
  creatingRegion = false;
  updateSelectionUI();
}

const DEFAULT_SELECTION_SECONDS = 30;

/** 载入后默认选前 30 秒（短音频整段），两端手柄可继续调整。 */
function selectDefault(): void {
  if (!buffer) return;
  setSelection(0, Math.min(DEFAULT_SELECTION_SECONDS, buffer.duration));
  current = 0;
  wavesurfer.setTime(0);
  updateTransport();
}

function setSelection(start: number, end: number): void {
  if (!buffer) return;
  const range = clampRange(start, end, buffer.duration);
  selection = range;
  if (range.end - range.start < 0.02) {
    selection = { start: range.start, end: Math.min(buffer.duration, range.start + 0.02) };
  }
  current = Math.max(selection.start, Math.min(selection.end, current));
  if (activeRegion) {
    activeRegion.setOptions({ start: selection.start, end: selection.end });
  } else {
    creatingRegion = true;
    activeRegion = regions.addRegion({
      start: selection.start,
      end: selection.end,
      color: waveformColors().region,
      drag: false,
      resize: true,
      resizeStart: true,
      resizeEnd: true,
      minLength: 0.05,
    });
    creatingRegion = false;
  }
  updateSelectionUI();
}

async function togglePlay(): Promise<void> {
  if (!buffer) return;
  if (wavesurfer.isPlaying()) {
    pause();
    return;
  }
  if (selection.end - selection.start < 0.02) return;
  if (current < selection.start || current >= selection.end - 0.02) current = selection.start;
  await wavesurfer.play(current, selection.end);
  updateTransport();
}

async function loadArrayBuffer(data: ArrayBuffer, name: string, kind: string): Promise<void> {
  if (!data || data.byteLength < 32) {
    toast('音频文件为空或过小', 'error');
    return;
  }
  pause();
  els.waveHint.textContent = '解码中…';
  els.btnLibrary.disabled = true;
  els.btnLocal.disabled = true;
  els.btnRecord.disabled = true;
  try {
    const context = ensureContext();
    const decoded = await context.decodeAudioData(data.slice(0));
    buffer = decoded;
    sourceName = safeBaseName(name);
    sourceKind = kind;
    sourceBytes = data.byteLength;
    selection = { start: 0, end: Math.min(DEFAULT_SELECTION_SECONDS, decoded.duration) };
    current = 0;
    await wavesurfer.loadBlob(new Blob([data]));
    els.emptyHint.hidden = true;
    setControlsEnabled(true);
    selectDefault();
    updateAll();
    toast(`已载入「${sourceName}」`);
  } catch {
    toast('无法解码这段音频，请换一个文件试试', 'error');
    els.waveHint.textContent = buffer ? '已载入音频' : '尚未载入音频';
  } finally {
    els.btnLibrary.disabled = false;
    els.btnLocal.disabled = false;
    els.btnRecord.disabled = false;
  }
}

async function loadFile(file: File): Promise<void> {
  if (file.size > 200 * 1024 * 1024) {
    toast('文件超过 200MB，暂不支持', 'error');
    return;
  }
  try {
    const data = await file.arrayBuffer();
    await loadArrayBuffer(data, file.name, '本地文件');
  } catch {
    toast('读取文件失败', 'error');
  }
}

function libraryName(item: AudioItem): string {
  if (item.work_title) return item.work_title;
  const path = item.rel_path ?? '';
  const base = path.split(/[\\/]/).pop() ?? '';
  return base.replace(/\.[a-z0-9]{1,8}$/i, '') || `音频 ${item.id}`;
}

function renderLibrary(items: AudioItem[]): void {
  els.libList.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'modal-empty';
    empty.textContent = '没有找到匹配的音频';
    els.libList.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement('button');
    row.className = 'lib-row';
    row.type = 'button';
    row.dataset.id = String(item.id);

    const main = document.createElement('span');
    main.className = 'lib-main';
    const name = document.createElement('span');
    name.className = 'lib-name';
    name.textContent = libraryName(item);
    const meta = document.createElement('span');
    meta.className = 'lib-meta';
    const duration = typeof item.duration === 'number' ? formatClock(item.duration) : '--:--';
    const rate = item.sample_rate ? `${(item.sample_rate / 1000).toFixed(1)} kHz` : '';
    const channels = item.channels ? `${item.channels} 声道` : '';
    meta.textContent = [duration, rate, channels].filter(Boolean).join(' · ');
    main.append(name, meta);

    const pick = document.createElement('span');
    pick.className = 'lib-pick';
    pick.textContent = '载入';
    row.append(main, pick);
    els.libList.append(row);
  }
}

async function loadLibrary(query: string): Promise<void> {
  els.libList.replaceChildren();
  const loading = document.createElement('div');
  loading.className = 'modal-empty';
  loading.textContent = '搜索中…';
  els.libList.append(loading);
  try {
    const response = await fetch(`/api/audio?limit=100&q=${encodeURIComponent(query)}`);
    if (!response.ok) throw new Error(String(response.status));
    const data = (await response.json()) as LibraryResponse;
    renderLibrary(Array.isArray(data.items) ? data.items : []);
  } catch {
    els.libList.replaceChildren();
    const failed = document.createElement('div');
    failed.className = 'modal-empty';
    failed.textContent = '音频库读取失败，请稍后再试';
    els.libList.append(failed);
  }
}

function openLibrary(): void {
  els.libraryModal.hidden = false;
  els.libSearch.value = '';
  void loadLibrary('');
  window.setTimeout(() => els.libSearch.focus(), 30);
}

function closeLibrary(): void {
  els.libraryModal.hidden = true;
}

async function pickLibrary(id: number): Promise<void> {
  closeLibrary();
  els.waveHint.textContent = '载入中…';
  els.btnLibrary.disabled = true;
  try {
    const response = await fetch(`/media/${id}`);
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.arrayBuffer();
    const item = els.libList.querySelector<HTMLElement>(`[data-id="${id}"]`);
    const label = item?.querySelector('.lib-name')?.textContent ?? `音频 ${id}`;
    await loadArrayBuffer(data, label, '音频库');
  } catch {
    toast('音频读取失败', 'error');
  } finally {
    els.btnLibrary.disabled = false;
  }
}

function updateRecordUI(): void {
  els.btnRecord.classList.toggle('is-recording', recording);
  els.recordLabel.textContent = recording ? '停止录音' : '录音';
  els.recState.hidden = !recording;
  if (recording) {
    els.btnPlay.disabled = true;
    els.btnExport.disabled = true;
    els.btnSelectAll.disabled = true;
    els.btnLibrary.disabled = true;
    els.btnLocal.disabled = true;
  } else {
    els.btnPlay.disabled = !buffer;
    els.btnExport.disabled = !buffer || exportBusy;
    els.btnSelectAll.disabled = !buffer;
    els.btnLibrary.disabled = false;
    els.btnLocal.disabled = false;
  }
}

function stopRecordTimer(): void {
  window.clearTimeout(recordLimitId);
  recordLimitId = 0;
}

async function finishRecording(blob: Blob): Promise<void> {
  if (!recording && !recorder) return;
  recording = false;
  stopRecordTimer();
  els.recCard.hidden = true;
  els.recTimer.textContent = '00:00';
  recorder?.destroy();
  recorder = null;
  updateRecordUI();

  if (blob.size < 1500) {
    toast('录音太短，未保存', 'error');
    return;
  }
  try {
    const data = await blob.arrayBuffer();
    await loadArrayBuffer(data, `录音 ${stampName()}`, '录音');
  } catch {
    toast('录音解码失败', 'error');
  }
}

async function toggleRecord(): Promise<void> {
  if (recording && recorder) {
    recorder.record.stopRecording();
    return;
  }

  pause();
  els.recWave.replaceChildren();
  els.recTimerBig.textContent = '00:00';
  els.recTimer.textContent = '00:00';
  els.recCard.hidden = false;

  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((item) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(item),
  );
  const handle = createRecorder(els.recWave, {
    scrollingWaveform: true,
    scrollingWaveformWindow: 5,
    continuousWaveform: false,
    ...(mime ? { mimeType: mime } : {}),
  });
  recorder = handle;

  handle.record.on('record-progress', (duration) => {
    // wavesurfer 的 record-progress 在部分浏览器上报毫秒。
    const seconds = duration > 600 ? duration / 1000 : duration;
    els.recTimer.textContent = formatTimer(seconds);
    els.recTimerBig.textContent = formatTimer(seconds);
  });
  handle.record.on('record-end', (blob) => {
    void finishRecording(blob);
  });

  try {
    await handle.record.startRecording({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    });
  } catch (error) {
    recorder = null;
    handle.destroy();
    els.recCard.hidden = true;
    const denied =
      error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
    toast(denied ? '麦克风权限被拒绝，请在浏览器/系统设置里允许' : '没有找到可用的麦克风', 'error');
    return;
  }

  recording = true;
  updateRecordUI();
  recordLimitId = window.setTimeout(() => {
    if (recording && recorder) {
      toast('录音超过 10 分钟，已自动停止');
      recorder.record.stopRecording();
    }
  }, 10 * 60 * 1000);
}

function clearAudio(): void {
  pause();
  removeActiveRegion();
  buffer = null;
  sourceName = '';
  sourceKind = '音频';
  sourceBytes = 0;
  selection = { start: 0, end: 0 };
  current = 0;
  wavesurfer.empty();
  regions.clearRegions();
  setControlsEnabled(false);
  els.emptyHint.hidden = false;
  els.waveHint.textContent = '尚未载入音频';
  updateAll();
}

function filenameTag(seconds: number): string {
  return formatClock(seconds).replace(/[:.]/g, '-');
}

async function exportSelection(): Promise<void> {
  if (!buffer || exportBusy) return;
  const range = clampRange(selection.start, selection.end, buffer.duration);
  if (range.end - range.start < 0.05) {
    toast('选择范围太短，至少 0.05 秒', 'error');
    return;
  }

  exportBusy = true;
  els.btnExport.disabled = true;
  const originalLabel = els.btnExport.textContent;
  els.btnExport.textContent = '编码 MP3…';
  try {
    const trimmed = trimBuffer(buffer, range);
    const wav = encodeWav16(trimmed);
    const { encodeMp3 } = await import('./lib/mp3');
    const mp3 = await encodeMp3(wav);
    const name = `${safeBaseName(sourceName)}-${filenameTag(range.start)}-${filenameTag(range.end)}.mp3`;
    const outcome = await saveBlob(mp3, name, bridge);
    if (outcome.canceled) {
      toast('已取消导出');
      return;
    }
    if (!outcome.saved) {
      toast('导出失败，请重试', 'error');
      return;
    }
    const peak = peakLevel(trimmed);
    const where = outcome.method === 'picker' ? '已保存' : outcome.method === 'host' ? '已保存' : '已下载';
    const path = outcome.path ? `「${outcome.path}」` : name;
    toast(`${where} ${path} · ${formatBytes(mp3.size)} · 峰值 ${(20 * Math.log10(peak || 1e-6)).toFixed(1)} dB`);
  } catch (error) {
    toast(error instanceof Error ? error.message : '导出失败', 'error');
  } finally {
    exportBusy = false;
    els.btnExport.disabled = !buffer;
    els.btnExport.textContent = originalLabel;
  }
}

regions.on('region-created', (region) => {
  if (creatingRegion) return;
  if (!buffer) {
    region.remove();
    return;
  }
  if (activeRegion && region !== activeRegion) activeRegion.remove();
  activeRegion = region;
  selection = clampRange(region.start, region.end, buffer.duration);
  current = selection.start;
  updateSelectionUI();
  updateTransport();
});

regions.on('region-updated', (region) => {
  if (region !== activeRegion || !buffer) return;
  pause();
  selection = clampRange(region.start, region.end, buffer.duration);
  current = Math.max(selection.start, Math.min(selection.end, current));
  updateSelectionUI();
  updateTransport();
});

regions.on('region-clicked', (region, event) => {
  event.stopPropagation();
  suppressInteractionUntil = performance.now() + 80;
  seek(region.start);
});

wavesurfer.on('interaction', (time) => {
  if (!buffer || performance.now() < suppressInteractionUntil) return;
  seek(time);
});

wavesurfer.on('timeupdate', (time) => {
  current = time;
  updateTransport();
  if (wavesurfer.isPlaying() && selection.end - selection.start > 0.02 && time >= selection.end - 0.02) {
    wavesurfer.pause();
    wavesurfer.setTime(selection.end);
    current = selection.end;
    updateTransport();
  }
});

wavesurfer.on('play', updateTransport);
wavesurfer.on('pause', updateTransport);
wavesurfer.on('finish', () => {
  current = selection.end;
  updateTransport();
});

els.btnPlay.addEventListener('click', () => void togglePlay());
els.btnRecord.addEventListener('click', () => void toggleRecord());
els.btnLibrary.addEventListener('click', openLibrary);
els.btnLocal.addEventListener('click', () => els.fileInput.click());
els.btnCloseLibrary.addEventListener('click', closeLibrary);
els.btnSelectAll.addEventListener('click', () => {
  if (!buffer) return;
  selectAll();
  updateTransport();
});
els.btnExport.addEventListener('click', () => void exportSelection());
els.btnClear.addEventListener('click', clearAudio);

els.fileInput.addEventListener('change', () => {
  const file = els.fileInput.files?.[0];
  if (file) void loadFile(file);
  els.fileInput.value = '';
});

els.libraryModal.addEventListener('click', (event) => {
  if (event.target === els.libraryModal) closeLibrary();
});

els.libList.addEventListener('click', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('[data-id]');
  if (!row) return;
  const id = Number(row.dataset.id);
  if (Number.isFinite(id)) void pickLibrary(id);
});

els.libSearch.addEventListener('input', () => {
  window.clearTimeout(libSearchTimer);
  libSearchTimer = window.setTimeout(() => void loadLibrary(els.libSearch.value.trim()), 250);
});

document.addEventListener('dragover', (event) => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
});
document.addEventListener('drop', (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  event.preventDefault();
  void loadFile(file);
});

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement) return;
  if (event.code === 'Space') {
    event.preventDefault();
    void togglePlay();
  } else if (event.key.toLowerCase() === 'r' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    void toggleRecord();
  } else if (event.key === 'Escape') {
    closeLibrary();
  }
});

connectTheme({
  onChange: () => {
    const colors = waveformColors();
    wavesurfer.setOptions({
      waveColor: colors.wave,
      progressColor: colors.progress,
      cursorColor: colors.cursor,
    });
    activeRegion?.setOptions({ color: colors.region });
  },
});

setControlsEnabled(false);
els.btnClear.disabled = true;
updateAll();
