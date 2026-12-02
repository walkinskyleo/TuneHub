const splashEl = document.getElementById('splash');
const stepsEl = document.getElementById('steps');
const versionEl = document.getElementById('version');
const modeEl = document.getElementById('mode');
const statusWrapEl = document.getElementById('status-wrap');
const statusEl = document.getElementById('status');
const progressEl = document.getElementById('progress');
const progressBarEl = document.getElementById('progress-bar');
const errorPanelEl = document.getElementById('error-panel');
const errorMessageEl = document.getElementById('error-message');
const errorHintEl = document.getElementById('error-hint');
const errorPathEl = document.getElementById('error-path');
const retryBtn = document.getElementById('retry');
const openLogBtn = document.getElementById('open-log');
const quitBtn = document.getElementById('quit');
const quitErrorBtn = document.getElementById('quit-error');

const STEP_STATE_TEXT = {
  pending: '等待',
  active: '进行中',
  done: '已完成',
  error: '失败',
};

let currentState = null;
let lastPhase = null;
let retrying = false;

function setText(el, text) {
  if (el) el.textContent = text ?? '';
}

function renderSteps(steps) {
  stepsEl.textContent = '';
  for (const step of steps) {
    const item = document.createElement('li');
    item.className = 'step';
    item.dataset.status = step.status || 'pending';

    const icon = document.createElement('span');
    icon.className = 'step-state';
    icon.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'step-label';
    label.textContent = step.label || '';

    const detail = document.createElement('span');
    detail.className = 'step-detail';
    detail.textContent = step.detail || '';

    const stateText = document.createElement('span');
    stateText.className = 'sr-only';
    stateText.textContent = STEP_STATE_TEXT[step.status] || '';

    item.append(icon, label, detail, stateText);
    stepsEl.append(item);
  }
}

function render(state) {
  if (!state) return;
  currentState = state;

  const phase = state.phase || 'starting';
  splashEl.dataset.phase = phase;
  setText(versionEl, state.version ? `v${state.version}` : '');
  setText(modeEl, state.modeLabel || '');

  const steps = Array.isArray(state.steps) ? state.steps : [];
  renderSteps(steps);

  const done = steps.filter((step) => step.status === 'done').length;
  const total = steps.length || 1;
  const percent = phase === 'finishing' ? 100 : Math.round((done / total) * 100);
  progressEl.setAttribute('aria-valuenow', String(percent));
  progressBarEl.style.width = `${percent}%`;

  if (phase === 'error') {
    statusWrapEl.hidden = true;
    errorPanelEl.hidden = false;
    setText(errorMessageEl, state.error?.message || '启动过程中出现未知错误。');
    setText(errorHintEl, state.error?.hint || '请查看日志了解详细原因，修复后点「重试」。');
    errorPathEl.hidden = true;
    setText(errorPathEl, '');
    retryBtn.disabled = false;
    if (lastPhase !== 'error') retryBtn.focus();
  } else {
    errorPanelEl.hidden = true;
    statusWrapEl.hidden = false;

    const active = steps.find((step) => step.status === 'active');
    let text = '正在启动…';
    if (phase === 'finishing') text = '准备就绪，正在打开主界面…';
    else if (active) text = active.detail || `${active.label}…`;
    else if (steps.length && steps.every((step) => step.status === 'done')) {
      text = '准备就绪，正在打开主界面…';
    }
    setText(statusEl, text);
  }

  lastPhase = phase;
}

function quit() {
  if (window.splashApi?.quit) window.splashApi.quit();
}

quitBtn.addEventListener('click', quit);
quitErrorBtn.addEventListener('click', quit);

retryBtn.addEventListener('click', async () => {
  if (!window.splashApi || retrying) return;
  retrying = true;
  retryBtn.disabled = true;
  setText(errorHintEl, '正在重启…');
  try {
    const result = await window.splashApi.retry();
    if (!result?.ok) {
      setText(errorHintEl, result?.message || '重试失败，请查看日志。');
      retryBtn.disabled = false;
    }
  } catch (error) {
    setText(errorHintEl, `重试失败：${error?.message || error}`);
    retryBtn.disabled = false;
  } finally {
    retrying = false;
  }
});

openLogBtn.addEventListener('click', async () => {
  if (!window.splashApi) return;
  openLogBtn.disabled = true;
  try {
    const result = await window.splashApi.openLog();
    if (!result?.ok) {
      errorPathEl.hidden = false;
      setText(
        errorPathEl,
        `无法自动打开日志，请手动查看：${result?.path || currentState?.logFile || ''}`,
      );
    }
  } catch {
    errorPathEl.hidden = false;
    setText(errorPathEl, `无法自动打开日志，请手动查看：${currentState?.logFile || ''}`);
  } finally {
    openLogBtn.disabled = false;
  }
});

async function init() {
  const api = window.splashApi;
  if (!api) {
    render({
      phase: 'starting',
      version: '',
      modeLabel: '',
      steps: [
        { id: 'env', label: '准备运行环境', status: 'active', detail: '请通过桌面端启动' },
        { id: 'server', label: '启动本地服务', status: 'pending', detail: '' },
        { id: 'web', label: '启动前端服务', status: 'pending', detail: '' },
        { id: 'app', label: '载入主界面', status: 'pending', detail: '' },
      ],
      error: null,
      logFile: '',
    });
    return;
  }

  api.onState(render);
  try {
    render(await api.getState());
  } catch (error) {
    setText(statusEl, `无法读取启动状态：${error?.message || error}`);
  }
}

init();
