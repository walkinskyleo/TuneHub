(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /** 宿主允许透传的主题 token，和 plugins/sdk/src/protocol.ts 的 THEME_TOKEN_NAMES 保持一致。 */
  const THEME_TOKENS = [
    'bg', 'surface', 'surface-2', 'surface-3', 'border', 'text', 'text-2', 'text-3',
    'accent', 'accent-weak', 'accent-strong', 'track', 'danger', 'danger-weak', 'warn',
    'warn-weak', 'success', 'success-weak', 'info', 'info-weak', 'radius', 'radius-sm',
    'tooltip-bg', 'tooltip-text', 'sp-1', 'sp-2', 'sp-3', 'sp-4', 'sp-5', 'sp-6',
    'r-sm', 'r-md', 'r-lg', 'r-full', 'h-xs', 'h-sm', 'h-md', 'h-lg', 'fs-xs', 'fs-sm',
    'fs-md', 'fs-lg', 'fs-title', 'fw-medium', 'fw-semibold', 'fw-bold', 'shadow-sm',
    'shadow-md', 'elev-1', 'elev-2', 'elev-3', 'ring', 'cb-size',
  ];

  const els = {
    audio: $('audio'),
    pickBtn: $('pickBtn'),
    libraryBtn: $('libraryBtn'),
    fileInput: $('fileInput'),
    audioDialog: $('audioDialog'),
    audioDialogClose: $('audioDialogClose'),
    audioSearch: $('audioSearch'),
    audioDialogStatus: $('audioDialogStatus'),
    audioDialogList: $('audioDialogList'),
    audioName: $('audioName'),
    playBtn: $('playBtn'),
    timeNow: $('timeNow'),
    timeTotal: $('timeTotal'),
    seek: $('seek'),
    status: $('status'),
    count: $('count'),
    editor: $('editor'),
    lyricsInput: $('lyricsInput'),
    loadBtn: $('loadBtn'),
    cancelBtn: $('cancelBtn'),
    lines: $('lines'),
    reloadBtn: $('reloadBtn'),
    resetBtn: $('resetBtn'),
    lineTools: $('lineTools'),
    selIndex: $('selIndex'),
    selTime: $('selTime'),
    applyTimeBtn: $('applyTimeBtn'),
    stampSelBtn: $('stampSelBtn'),
    clearSelTimeBtn: $('clearSelTimeBtn'),
    deselectBtn: $('deselectBtn'),
    offsetInput: $('offsetInput'),
    exportBtn: $('exportBtn'),
  };

  const state = {
    /** @type {{ text: string, time: number | null }[]} */
    lines: [],
    /** 用户微调的时间平移（毫秒），只影响预览和导出 */
    offset: 0,
    active: -1,
    selected: -1,
    /** 默认打轴状态下的下一条目标行（当前行 + 1） */
    cursor: -1,
    editing: true,
    audioName: '',
    audioUrl: '',
    seeking: false,
  };

  /* ---------- 纯格式化 ---------- */

  /** 毫秒 → mm:ss.cc（LRC 用两位百分秒） */
  function fmt(ms) {
    const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    const totalCs = Math.round(safe / 10);
    const minutes = Math.floor(totalCs / 6000);
    const seconds = Math.floor((totalCs % 6000) / 100);
    const cs = totalCs % 100;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  function lrcTime(ms) {
    return `[${fmt(ms)}]`;
  }

  /** 工具条输入：mm:ss.xx / mm:ss / 纯秒数 → 毫秒；非法返回 null。 */
  function parseStamp(value) {
    const text = value.trim();
    if (!text) return null;
    const matched = /^(\d+):(\d{1,2})(?:\.(\d{1,2}))?$/.exec(text);
    if (matched) {
      const fraction = (matched[3] ?? '0').padEnd(2, '0').slice(0, 2);
      return Number(matched[1]) * 60_000 + Number(matched[2]) * 1000 + Number(fraction) * 10;
    }
    const numeric = Number(text);
    return Number.isFinite(numeric) && numeric >= 0 ? Math.round(numeric * 1000) : null;
  }

  function selectedLine() {
    return state.selected >= 0 ? state.lines[state.selected] ?? null : null;
  }

  function stampedCount() {
    return state.lines.filter((line) => line.time != null).length;
  }

  function calcActive() {
    const now = (els.audio.currentTime || 0) * 1000;
    let idx = -1;
    for (let i = 0; i < state.lines.length; i++) {
      const time = state.lines[i].time;
      if (time != null && time + state.offset <= now) idx = i;
    }
    return idx;
  }

  /* ---------- DOM ---------- */

  function setStatus(text, kind = '') {
    els.status.textContent = text;
    els.status.className = `status${kind ? ` ${kind}` : ''}`;
  }

  function updateExportState() {
    els.exportBtn.disabled = !state.lines.some((line) => line.time != null);
  }

  function paintActive(idx) {
    state.active = idx;
    for (const li of els.lines.children) li.classList.remove('active');
    const target = idx >= 0 ? els.lines.children[idx] : null;
    if (target instanceof HTMLElement) target.classList.add('active');
  }

  function scrollToIndex(idx) {
    if (els.lines.hidden || idx < 0 || idx >= els.lines.children.length) return;
    const el = els.lines.children[idx];
    if (!(el instanceof HTMLElement)) return;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < els.lines.scrollTop) els.lines.scrollTop = Math.max(0, top - 6);
    else if (bottom > els.lines.scrollTop + els.lines.clientHeight) {
      els.lines.scrollTop = bottom - els.lines.clientHeight + 6;
    }
  }

  function seekToLine(ms) {
    if (!els.audio.src || !Number.isFinite(ms)) return;
    const duration = els.audio.duration;
    const seconds = Math.max(0, ms / 1000);
    els.audio.currentTime = Number.isFinite(duration) && duration > 0 ? Math.min(seconds, duration) : seconds;
    els.timeNow.textContent = fmt((els.audio.currentTime || 0) * 1000);
    const idx = calcActive();
    if (idx !== state.active) paintActive(idx);
  }

  function syncLineTools() {
    const line = selectedLine();
    const show = Boolean(line) && !state.editing && state.lines.length > 0;
    els.lineTools.hidden = !show;
    if (!line || state.selected < 0) return;
    els.selIndex.textContent = String(state.selected + 1).padStart(2, '0');
    els.selTime.value = line.time == null ? '' : fmt(line.time + state.offset);
  }

  function focusLine(index) {
    const el = els.lines.children[index];
    if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  }

  function selectLine(index) {
    if (index < 0 || index >= state.lines.length) return;
    state.selected = index;
    const line = state.lines[index];
    if (line.time != null) seekToLine(line.time);
    render();
    focusLine(index);
    setStatus(
      `已选中第 ${index + 1} 行${line.time == null ? '（未打轴）' : `（${fmt(line.time + state.offset)}）`}；空格 / 回车写入当前时间，Esc 取消`,
      'ok',
    );
  }

  function moveSelection(delta) {
    if (!state.lines.length) return;
    if (state.selected < 0) {
      const start = state.cursor >= 0 ? state.cursor : Math.max(0, state.active);
      state.selected = Math.min(Math.max(start, 0), state.lines.length - 1);
    } else {
      state.selected = Math.min(Math.max(state.selected + delta, 0), state.lines.length - 1);
    }
    const line = state.lines[state.selected];
    render();
    focusLine(state.selected);
    setStatus(
      `已选中第 ${state.selected + 1} 行${line?.time == null ? '（未打轴）' : `（${fmt(line.time + state.offset)}）`}；空格 / 回车写入当前时间，Esc 取消`,
      'ok',
    );
  }

  function applySelectedTime() {
    const line = selectedLine();
    if (!line || state.selected < 0) return;
    const text = els.selTime.value.trim();
    if (!text) {
      clearSelectedTime();
      return;
    }
    const parsed = parseStamp(text);
    if (parsed == null) {
      setStatus('时间格式不正确，用 mm:ss.xx，例如 01:23.45', 'err');
      syncLineTools();
      return;
    }
    // 输入框显示的是导出时间；存回原始时间时扣掉整体平移
    const edited = state.selected;
    const ms = Math.max(0, parsed - state.offset);
    line.time = ms;
    const cursor = finishEdit(edited);
    setStatus(
      `第 ${edited + 1} 行 → ${fmt(ms + state.offset)}（原始 ${fmt(ms)}）${
        cursor >= 0 ? `；已回到默认打轴，聚焦第 ${cursor + 1} 行` : '；已到最后一行，可以导出 LRC'
      }`,
      'ok',
    );
  }

  function clearSelectedTime() {
    const line = selectedLine();
    if (!line || state.selected < 0) return;
    const edited = state.selected;
    line.time = null;
    const cursor = finishEdit(edited);
    setStatus(
      `第 ${edited + 1} 行已清除时间；${
        cursor >= 0 ? `已回到默认打轴，聚焦第 ${cursor + 1} 行` : '已到最后一行'
      }`,
      'ok',
    );
  }

  function deselect() {
    if (state.selected < 0) return;
    const cursor = finishEdit(state.selected);
    setStatus(cursor >= 0 ? `已回到默认打轴，聚焦第 ${cursor + 1} 行` : '已到最后一行', 'ok');
  }

  /** 完成当前行的修改：默认目标指向该行的下一行，并聚焦过去 */
  function finishEdit(edited) {
    const next = edited + 1;
    state.cursor = next < state.lines.length ? next : -1;
    state.selected = -1;
    render();
    const focus = state.cursor >= 0 ? state.cursor : edited;
    if (focus >= 0) {
      scrollToIndex(focus);
      focusLine(focus);
    }
    return state.cursor;
  }

  function render() {
    if (state.selected < -1 || state.selected >= state.lines.length) state.selected = -1;
    if (state.cursor < -1 || state.cursor >= state.lines.length) {
      state.cursor = state.lines.length ? state.lines.length - 1 : -1;
    }
    const hasLines = state.lines.length > 0;
    const showEditor = state.editing || !hasLines;

    els.editor.hidden = !showEditor;
    els.lines.hidden = showEditor;
    els.reloadBtn.hidden = showEditor || !hasLines;
    els.resetBtn.hidden = showEditor || !hasLines;
    els.cancelBtn.hidden = !(state.editing && hasLines);
    els.count.textContent = hasLines && !showEditor ? `${stampedCount()} / ${state.lines.length} 行` : '';

    if (!hasLines) {
      els.lines.replaceChildren();
      state.active = -1;
      state.selected = -1;
      state.cursor = -1;
      updateExportState();
      syncLineTools();
      return;
    }

    const frag = document.createDocumentFragment();
    state.lines.forEach((line, i) => {
      const li = document.createElement('li');
      li.className = 'line';
      if (line.time == null) li.classList.add('pending');
      if (i === state.selected) li.classList.add('selected');
      if (state.selected < 0 && i === state.cursor) li.classList.add('next-target');
      li.dataset.i = String(i);
      li.tabIndex = -1;
      li.title = line.time == null ? '点击选中该行；空格 / 回车写入当前时间' : '点击选中并定位到该行';
      li.addEventListener('click', () => selectLine(i));

      const ln = document.createElement('span');
      ln.className = 'ln';
      ln.textContent = String(i + 1).padStart(2, '0');

      const lt = document.createElement('span');
      lt.className = 'lt';
      lt.textContent = line.time == null ? '--:--.--' : fmt(line.time + state.offset);

      const lx = document.createElement('span');
      lx.className = 'lx';
      lx.textContent = line.text;

      const lm = document.createElement('span');
      lm.className = 'lm';
      if (state.selected < 0 && i === state.cursor) lm.textContent = '下一行';
      else if (line.time == null) lm.textContent = '待打轴';

      li.append(ln, lt, lx, lm);
      frag.append(li);
    });

    els.lines.replaceChildren(frag);
    paintActive(calcActive());
    scrollToIndex(state.selected >= 0 ? state.selected : state.cursor);
    updateExportState();
    syncLineTools();
  }

  /** 只改时间列；改偏移时避免重建整个列表、丢滚动位置 */
  function refreshTimes() {
    for (const li of els.lines.children) {
      const i = Number(li.dataset.i);
      const time = state.lines[i]?.time;
      const lt = li.querySelector('.lt');
      if (lt) lt.textContent = time == null ? '--:--.--' : fmt(time + state.offset);
    }
    // 平移也影响预览高亮：改完偏移立刻按新的对齐关系重算
    const idx = calcActive();
    if (idx !== state.active) paintActive(idx);
    updateExportState();
    syncLineTools();
  }

  /* ---------- 播放 ---------- */

  function syncPlayButton() {
    els.playBtn.textContent = els.audio.paused ? '播放' : '暂停';
  }

  function onLoaded() {
    const duration = Number.isFinite(els.audio.duration) ? els.audio.duration : 0;
    els.timeTotal.textContent = fmt(duration * 1000);
    els.seek.max = String(duration || 0);
    els.seek.disabled = !(duration > 0);
    els.timeNow.textContent = fmt((els.audio.currentTime || 0) * 1000);
  }

  function onTime() {
    const now = els.audio.currentTime || 0;
    els.timeNow.textContent = fmt(now * 1000);
    if (!state.seeking && els.audio.duration) els.seek.value = String(now);

    const idx = calcActive();
    if (idx !== state.active) {
      paintActive(idx);
      scrollToIndex(idx >= 0 ? idx : state.cursor);
    }
  }

  /* ---------- 打轴 ---------- */

  function stamp() {
    if (!state.lines.length) {
      setStatus('先载入歌词', 'err');
      return;
    }
    if (!els.audio.src) {
      setStatus('先选择一个音频文件（本地或音频库）', 'err');
      return;
    }
    const target = state.selected >= 0 ? state.selected : state.cursor;
    if (target < 0) {
      setStatus('已到最后一行；点一行或按 ↑/↓ 选中后再改，或直接导出 LRC', 'ok');
      return;
    }
    const ms = Math.round((els.audio.currentTime || 0) * 1000);
    state.lines[target].time = ms;
    // 打完立刻回到默认打轴状态，默认目标固定为本行的下一行
    const cursor = finishEdit(target);
    setStatus(
      `第 ${target + 1} 行 → ${fmt(ms + state.offset)}（原始 ${fmt(ms)}）${
        cursor >= 0 ? `；已回到默认打轴，聚焦第 ${cursor + 1} 行` : '；已到最后一行，可以导出 LRC'
      }`,
      'ok',
    );
  }

  function loadLyrics() {
    const list = els.lyricsInput.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (!list.length) {
      setStatus('先把歌词粘贴到输入框', 'err');
      return;
    }
    if (state.lines.some((line) => line.time != null) && !window.confirm('重新载入会清空已打的时间轴，继续？')) {
      return;
    }

    state.lines = list.map((text) => ({ text, time: null }));
    state.active = -1;
    state.selected = -1;
    state.cursor = 0;
    state.editing = false;
    render();
    els.lines.focus({ preventScroll: true });
    setStatus(`已载入 ${list.length} 行；点播放后按空格 / 回车逐行打轴`, 'ok');
  }

  /* ---------- 文件与导出 ---------- */

  function revokeAudioUrl() {
    if (!state.audioUrl) return;
    URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = '';
  }

  function confirmAudioChange() {
    return !(
      state.lines.some((line) => line.time != null) &&
      !window.confirm('换音频会清空已打的时间轴，继续？')
    );
  }

  function applyAudioSource(src, name, detail, blobUrl = '') {
    revokeAudioUrl();
    state.audioUrl = blobUrl;
    state.audioName = name;
    els.audio.src = src;
    els.audio.load();
    els.audioName.textContent = name;
    els.audioName.title = detail || name;
    els.playBtn.disabled = false;
    state.lines.forEach((line) => {
      line.time = null;
    });
    state.active = -1;
    state.selected = -1;
    state.cursor = state.lines.length ? 0 : -1;
    render();
  }

  function pickAudio(file) {
    if (!file || !confirmAudioChange()) return;
    const url = URL.createObjectURL(file);
    applyAudioSource(url, file.name, file.name, url);
    setStatus(`已载入「${file.name}」，点播放后按空格 / 回车打轴`, 'ok');
  }

  function libraryTitle(item) {
    const base = typeof item.base_title === 'string' ? item.base_title.trim() : '';
    const path = typeof item.rel_path === 'string' ? item.rel_path : typeof item.path === 'string' ? item.path : '';
    return base || path.split(/[\\/]/).pop() || `音频 #${item.id}`;
  }

  function chooseLibraryAudio(item) {
    if (!confirmAudioChange()) return;
    els.audioDialog.close();
    const title = libraryTitle(item);
    const detail = [item.artist, item.work_title].filter(Boolean).join(' · ');
    applyAudioSource(`/media/${item.id}`, title, detail || title, '');
    setStatus(`已从音频库载入「${title}」，点播放后按空格 / 回车打轴`, 'ok');
  }

  let librarySeq = 0;
  let libraryTimer = 0;

  function setLibraryStatus(text, kind = '') {
    els.audioDialogStatus.textContent = text;
    els.audioDialogStatus.className = `hint ad-status${kind ? ` ${kind}` : ''}`;
  }

  function renderLibrary(items, total, query) {
    els.audioDialogList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'ad-empty';
      empty.textContent = query ? '没有匹配的音频' : '音频库里还没有音频';
      els.audioDialogList.append(empty);
      setLibraryStatus('');
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'ad-row';

      const main = document.createElement('span');
      main.className = 'ad-row-main';
      const title = document.createElement('span');
      title.className = 'ad-row-title';
      title.textContent = libraryTitle(item);
      const sub = document.createElement('span');
      sub.className = 'ad-row-sub';
      sub.textContent = [item.artist || '未署艺人', item.work_title].filter(Boolean).join(' · ');
      main.append(title, sub);

      const dur = document.createElement('span');
      dur.className = 'ad-row-dur';
      dur.textContent = item.duration ? fmt(item.duration * 1000) : '';

      row.append(main, dur);
      row.title = [libraryTitle(item), item.artist, item.work_title, item.path].filter(Boolean).join('\n');
      row.addEventListener('click', () => chooseLibraryAudio(item));
      frag.append(row);
    }
    els.audioDialogList.append(frag);
    setLibraryStatus(
      total > items.length ? `显示前 ${items.length} 个，共 ${total} 个，搜索缩小范围` : `共 ${items.length} 个音频`,
    );
  }

  async function loadLibrary() {
    const mine = ++librarySeq;
    const query = els.audioSearch.value.trim();
    setLibraryStatus('正在读取音频库…');
    els.audioDialogList.replaceChildren();
    try {
      const params = new URLSearchParams({ limit: '300' });
      if (query) params.set('q', query);
      const res = await fetch(`/api/audio?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (mine !== librarySeq) return;
      renderLibrary(Array.isArray(data.items) ? data.items : [], Number(data.total) || 0, query);
    } catch (error) {
      if (mine !== librarySeq) return;
      setLibraryStatus(`读取音频库失败：${error instanceof Error ? error.message : String(error)}`, 'err');
    }
  }

  function openAudioLibrary() {
    if (els.audioDialog.open) return;
    els.audioSearch.value = '';
    els.audioDialog.showModal();
    els.audioSearch.focus();
    void loadLibrary();
  }

  function exportLrc() {
    const stamped = state.lines.filter((line) => line.time != null);
    if (!stamped.length) {
      setStatus('还没有打轴的行', 'err');
      return;
    }

    const content = stamped
      .map((line) => `${lrcTime(line.time + state.offset)}${line.text}`)
      .join('\r\n') + '\r\n';
    const base = (state.audioName || '歌词').replace(/\.[^.]+$/, '') || '歌词';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${base}.lrc`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);

    const skipped = state.lines.length - stamped.length;
    setStatus(`已导出 ${stamped.length} 行${skipped ? `，${skipped} 行未打轴未导出` : ''}`, 'ok');
  }

  function setOffset(ms) {
    state.offset = Math.round(Number(ms) || 0);
    els.offsetInput.value = String(state.offset);
    refreshTimes();
  }

  /* ---------- 事件 ---------- */

  els.pickBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    els.fileInput.value = '';
    pickAudio(file);
  });

  els.libraryBtn.addEventListener('click', openAudioLibrary);
  els.audioDialogClose.addEventListener('click', () => els.audioDialog.close());
  els.audioSearch.addEventListener('input', () => {
    window.clearTimeout(libraryTimer);
    libraryTimer = window.setTimeout(() => void loadLibrary(), 250);
  });
  els.audioSearch.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      window.clearTimeout(libraryTimer);
      void loadLibrary();
    }
  });
  els.audioDialog.addEventListener('click', (event) => {
    if (event.target === els.audioDialog) els.audioDialog.close();
  });
  els.audioDialog.addEventListener('close', () => {
    window.clearTimeout(libraryTimer);
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    if (state.lines.length && !state.editing) els.lines.focus({ preventScroll: true });
    else els.lyricsInput.focus({ preventScroll: true });
  });

  els.playBtn.addEventListener('click', () => {
    if (!els.audio.src) return;
    if (els.audio.paused) {
      els.audio.play().catch((error) => setStatus(`播放失败：${error.message}`, 'err'));
    } else {
      els.audio.pause();
    }
  });

  els.loadBtn.addEventListener('click', loadLyrics);
  els.cancelBtn.addEventListener('click', () => {
    state.editing = false;
    render();
  });
  els.reloadBtn.addEventListener('click', () => {
    els.lyricsInput.value = state.lines.map((line) => line.text).join('\n');
    state.editing = true;
    render();
    els.lyricsInput.focus();
  });
  els.resetBtn.addEventListener('click', () => {
    if (!state.lines.length) return;
    if (!window.confirm('清空所有已打的时间？歌词会保留。')) return;
    state.lines.forEach((line) => {
      line.time = null;
    });
    state.active = -1;
    state.selected = -1;
    state.cursor = state.lines.length ? 0 : -1;
    render();
    setStatus('时间轴已清空，可以重新打轴', 'ok');
  });

  els.offsetInput.addEventListener('input', () => {
    state.offset = Math.round(Number(els.offsetInput.value) || 0);
    refreshTimes();
  });
  els.offsetInput.addEventListener('change', () => {
    els.offsetInput.value = String(state.offset);
  });
  els.offsetInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.offsetInput.blur();
    }
  });
  document.querySelectorAll('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => setOffset(state.offset + Number(btn.dataset.step || 0)));
  });

  els.exportBtn.addEventListener('click', exportLrc);

  els.applyTimeBtn.addEventListener('click', applySelectedTime);
  els.stampSelBtn.addEventListener('click', stamp);
  els.clearSelTimeBtn.addEventListener('click', clearSelectedTime);
  els.deselectBtn.addEventListener('click', deselect);
  els.selTime.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applySelectedTime();
    }
  });
  els.selTime.addEventListener('change', applySelectedTime);

  els.audio.addEventListener('loadedmetadata', onLoaded);
  els.audio.addEventListener('durationchange', onLoaded);
  els.audio.addEventListener('timeupdate', onTime);
  els.audio.addEventListener('play', syncPlayButton);
  els.audio.addEventListener('pause', syncPlayButton);
  els.audio.addEventListener('ended', syncPlayButton);
  els.audio.addEventListener('error', () => {
    if (!els.audio.src) return;
    setStatus('音频加载失败：换一个文件，或确认格式被浏览器支持', 'err');
    els.playBtn.disabled = true;
  });

  els.seek.addEventListener('pointerdown', () => {
    state.seeking = true;
  });
  els.seek.addEventListener('input', () => {
    if (!els.audio.duration) return;
    els.audio.currentTime = Number(els.seek.value) || 0;
    els.timeNow.textContent = fmt((els.audio.currentTime || 0) * 1000);
    const idx = calcActive();
    if (idx !== state.active) paintActive(idx);
  });
  els.seek.addEventListener('change', () => {
    state.seeking = false;
    els.seek.blur();
  });
  window.addEventListener('pointerup', () => {
    if (!state.seeking) return;
    state.seeking = false;
    els.seek.blur();
  });

  /** 鼠标点完任何按钮后把焦点还给页面，空格 / 回车才会落到「打轴」而不是按钮。 */
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (target) window.setTimeout(() => target.blur(), 0);
  });

  function isTypingTarget(target) {
    return target instanceof Element && Boolean(
      target.closest('input, textarea, select, [contenteditable="true"]'),
    );
  }

  function isInteractive(target) {
    return target instanceof Element && Boolean(
      target.closest('input, textarea, select, button, a, [contenteditable="true"]'),
    );
  }

  window.addEventListener('keydown', (event) => {
    if (els.audioDialog.open) return;
    if (event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTypingTarget(event.target)) return;

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (state.editing) return;
      event.preventDefault();
      moveSelection(event.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (event.key === 'Escape') {
      if (state.selected >= 0) {
        event.preventDefault();
        deselect();
      }
      return;
    }
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (isInteractive(event.target)) return;
    if (state.editing) return;
    event.preventDefault();
    stamp();
  });

  window.addEventListener('beforeunload', revokeAudioUrl);

  /* ---------- 宿主主题 ---------- */

  function applyTheme(name) {
    document.documentElement.dataset.theme = name === 'light' ? 'light' : 'dark';
  }

  function applyTokens(tokens) {
    if (!tokens || typeof tokens !== 'object') return;
    for (const name of THEME_TOKENS) {
      const value = tokens[name];
      if (typeof value === 'string' && value) {
        document.documentElement.style.setProperty(`--${name}`, value);
      } else {
        // 缺省 token 要回落到本页 data-theme 的兜底值，不能留着上一个主题的颜色
        document.documentElement.style.removeProperty(`--${name}`);
      }
    }
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    // 新协议：{ __tunehub: true, v: 1, type: 'context' | 'theme', payload: { theme, tokens } }
    if ((data.type === 'context' || data.type === 'theme') && data.payload) {
      if (data.payload.theme) applyTheme(data.payload.theme);
      applyTokens(data.payload.tokens);
      return;
    }
    // 旧协议：{ type: 'tunehub:theme', theme } / { type: 'tunehub:context', payload }
    if (data.type === 'tunehub:theme') {
      applyTheme(data.theme);
      if (data.payload) applyTokens(data.payload.tokens);
    } else if (data.type === 'tunehub:context' && data.payload) {
      if (data.payload.theme) applyTheme(data.payload.theme);
      applyTokens(data.payload.tokens);
    }
  });

  // 和宿主握手，请求一次 context（主题 token）；独立打开时 parent 就是自己，消息会被上面的监听忽略。
  try {
    window.parent.postMessage({ __tunehub: true, v: 1, type: 'ready' }, location.origin);
  } catch {
    /* ignore */
  }

  render();
})();
