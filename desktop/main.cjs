const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const { appendFileSync, existsSync, mkdirSync, readFileSync } = require('node:fs');
const { writeFile } = require('node:fs/promises');
const { dirname, extname, join, resolve } = require('node:path');

/**
 * 曲径 TuneHub 桌面外壳（CommonJS：Electron 主进程里 import 'electron' 的内置模块
 * 在 ESM 下解析不稳，require 最稳）。
 *
 * 1. 窗口无边框（frame:false），标题栏上的最小化 / 最大化 / 关闭由页面自己画
 *    （web/src/components/WindowControls.vue），真实动作走这里的 IPC；
 * 2. 页面还是原来那套 Web 界面：
 *    - `--dev`：自己拉起 vite（HMR）+ tsx watch 后端，加载 http://localhost:5173，
 *      改前端/后端代码都不用重启窗口；
 *    - 其它情况：自己拉起 server（tsx 直接跑源码，和 pnpm start 完全一致），
 *      加载 http://127.0.0.1:8787 的 web/dist；
 * 3. server 用的是系统 Node（better-sqlite3 是给系统 Node 编译的原生模块，
 *    Electron 自带的 Node ABI 不一样，不能拿它跑）。
 */

const root = dirname(__dirname);
const DEV = process.argv.includes('--dev');
const BASE_URL = 'http://127.0.0.1:8787';
const DEV_URL = 'http://localhost:5173';

// 绿色便携版：所有可变数据都放在 exe 旁的 TuneHubData，整包可移动；
// 开发模式仍沿用仓库的 .data/electron，和服务器的 .data 保持一处。
// TUNEHUB_HOME 允许高级用户把数据目录指到别的盘。
const PACKAGED = app.isPackaged;
const DATA_HOME = PACKAGED
  ? resolve(process.env.TUNEHUB_HOME?.trim() || join(dirname(process.execPath), 'TuneHubData'))
  : join(root, '.data');

const USER_DATA = join(DATA_HOME, 'electron');
const LOG_FILE = join(DATA_HOME, 'desktop.log');
/** 子进程统一把临时目录放到项目数据目录，避开 Windows 全局 %TEMP% 被沙箱/残留锁住时 tsx 无法建目录。 */
const CHILD_TMP = join(DATA_HOME, 'tmp');

function log(...parts) {
  try {
    const text = parts
      .map((p) => (typeof p === 'string' ? p : JSON.stringify(p)))
      .join(' ');
    appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${text}\n`);
  } catch {
    // 日志只是辅助，磁盘不可写时不能再抛错
  }
}

/** 开发时 `electron desktop/main.cjs` 的 app.getVersion() 会退成 Electron 版本，界面要显示仓库版本。 */
function readAppVersion() {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    if (typeof pkg.version === 'string' && pkg.version.trim()) return pkg.version.trim();
  } catch (e) {
    log('read app version failed', e);
  }
  return app.getVersion();
}

const APP_VERSION = readAppVersion();
log('app version', { version: APP_VERSION, electron: app.getVersion() });

process.on('unhandledRejection', (reason) => log('unhandledRejection', reason));
process.on('uncaughtException', (error) => {
  if (error?.code === 'EPIPE') {
    log('ignore EPIPE', error?.message ?? error);
    return;
  }
  log('uncaughtException', error?.stack ?? error);
  try {
    dialog.showErrorBox(
      '曲径 TuneHub 启动失败',
      `主进程异常：\n${error?.message ?? error}\n\n日志：\n${LOG_FILE}`,
    );
  } catch {
    // ignore
  }
  app.exit(1);
});

if (PACKAGED) {
  try {
    mkdirSync(DATA_HOME, { recursive: true });
  } catch (e) {
    dialog.showErrorBox(
      '曲径 TuneHub 无法保存数据',
      `无法创建数据目录：\n${DATA_HOME}\n\n请把整个绿色版文件夹放到有写权限的位置（不要放 Program Files 或只读盘）。\n\n${e.message}`,
    );
    app.exit(1);
  }
  process.env.TUNEHUB_HOME = DATA_HOME;
}
// app.setPath('userData', path) 要求目录已经存在；Electron 不会替你创建。
// 绿色版首次启动时 TuneHubData/electron 还不存在，必须先建出来，否则主进程直接退出。
try {
  mkdirSync(USER_DATA, { recursive: true });
} catch (e) {
  log('mkdir userData failed', e);
  dialog.showErrorBox(
    '曲径 TuneHub 无法保存数据',
    `无法创建 Electron 缓存目录：\n${USER_DATA}\n\n${e.message}`,
  );
  app.exit(1);
}
try {
  app.setPath('userData', USER_DATA);
  log('desktop start', { packaged: PACKAGED, dataHome: DATA_HOME, execPath: process.execPath });
} catch (e) {
  log('setPath userData failed', e);
  dialog.showErrorBox(
    '曲径 TuneHub 启动失败',
    `无法设置数据目录：\n${USER_DATA}\n\n${e.message}`,
  );
  app.exit(1);
}

/** `pnpm icons` 生成的窗口图标；安装包里的 .ico 也在同一个目录（desktop/build）。 */
const ICON_PNG = join(root, 'desktop', 'build', 'icon.png');
// 任务栏 / 开始菜单按这个 id 把窗口归成一组，换个路径启动也不会冒出两个图标
if (process.platform === 'win32') app.setAppUserModelId('com.tunehub.desktop');

let win = null;
let server = null;
/** 开发模式（--dev）里由外壳拉起的 vite / tsx watch，退出时一起收掉。 */
const children = [];

/** 启动界面：独立小窗，主进程持有唯一状态，界面只负责渲染。 */
let splashWin = null;
let splashReady = false;
let splashShownAt = 0;
let splashState = null;
let mainReady = null;
let starting = false;
let quitting = false;
let splashClosing = false;

const SPLASH_MIN_MS = 900;
const SPLASH_FADE_MS = 180;
const MAIN_READY_TIMEOUT_MS = 2500;
const RETRY_CLEANUP_MS = 300;

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 绿色版从快捷方式/无控制台启动时 stdout 可能已经断开，写日志不能把主进程带崩。 */
function writeOutput(stream, text) {
  try {
    stream?.write(text);
  } catch (e) {
    if (e?.code !== 'EPIPE') log('write output failed', e?.message ?? e);
  }
}

function ignorePipeError(stream, label) {
  stream?.on?.('error', (e) => {
    if (e?.code !== 'EPIPE') log(`${label} stream error`, e?.message ?? e);
  });
}

ignorePipeError(process.stdout, 'stdout');
ignorePipeError(process.stderr, 'stderr');

/** 子进程环境：把 TMP/TEMP/TMPDIR 固定到项目内，避免 tsx 在全局临时目录遇到 EPERM。 */
function childEnv(extra = {}) {
  try {
    mkdirSync(CHILD_TMP, { recursive: true });
  } catch (error) {
    log('child temp mkdir failed', { path: CHILD_TMP, message: error?.message ?? String(error) });
  }
  return { ...process.env, TMP: CHILD_TMP, TEMP: CHILD_TMP, TMPDIR: CHILD_TMP, ...extra };
}

async function reachable(url, timeoutMs = 800) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

/** 起一个 server 子进程；已经有服务在跑（比如 pnpm dev 开着）就直接复用。 */
async function ensureServer() {
  if (await reachable(`${BASE_URL}/api/config`)) return;
  // TUNEBOX_NODE 兼容改名前的旧桌面快捷方式/环境变量；
  // 便携测试版把系统 Node 放在 runtime/node.exe，优先用它，用户机器无需装 Node。
  const bundledNode = join(root, 'runtime', 'node.exe');
  const node =
    process.env.TUNEHUB_NODE ||
    process.env.TUNEBOX_NODE ||
    (existsSync(bundledNode) ? bundledNode : 'node');
  log('spawn server', { node, root });
  server = spawn(node, ['--import', 'tsx', join(root, 'server', 'src', 'index.ts')], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: childEnv({ FORCE_COLOR: '0' }),
  });
  server.stdout?.on('data', (d) => {
    writeOutput(process.stdout, `[server] ${d}`);
    log('[server]', d.toString().trimEnd());
  });
  server.stderr?.on('data', (d) => {
    writeOutput(process.stderr, `[server] ${d}`);
    log('[server:err]', d.toString().trimEnd());
  });
  ignorePipeError(server.stdout, 'server stdout');
  ignorePipeError(server.stderr, 'server stderr');
  server.on('error', (e) => log('server spawn error', e));
  server.on('exit', (code) => {
    log('server exit', { code });
    if (code) log('[server] 退出码', code);
    server = null;
  });
  for (let i = 0; i < 100; i += 1) {
    if (await reachable(`${BASE_URL}/api/config`)) return;
    await delay(200);
  }
  throw new Error('本地服务没能在 20 秒内启动。请查看日志后重试。');
}

function stopServer() {
  if (!server?.pid) return;
  const pid = server.pid;
  server = null;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else process.kill(pid, 'SIGTERM');
}

/** 起一个 `pnpm --filter <pkg> dev` 子进程，输出按前缀转发到当前终端。 */
function spawnDev(pkg, label) {
  const child = spawn('pnpm', ['--filter', pkg, 'dev'], {
    cwd: root,
    // Windows 上 pnpm 实际是 pnpm.cmd，不经过 shell 根本起不来
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: childEnv({ FORCE_COLOR: '0' }),
  });
  const tag = `[${label}]`;
  const relay = (stream, out, capture) => {
    let rest = '';
    stream?.on('data', (chunk) => {
      const lines = (rest + chunk.toString()).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) {
        writeOutput(out, `${tag} ${line}\n`);
        if (capture && line.trim()) log(`${tag}:err`, line);
      }
    });
  };
  relay(child.stdout, process.stdout, false);
  relay(child.stderr, process.stderr, true);
  child.on('error', (e) => log(`${tag} spawn error`, e));
  child.on('exit', (code) => {
    log(`${tag} 退出码`, code);
  });
  children.push(child);
  return child;
}

/** 停掉开发模式拉起的全部子进程：taskkill /T 连 tsx、vite 的孙进程一起收。 */
function stopChildren() {
  for (const child of children.splice(0)) {
    if (!child.pid) continue;
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
}

async function waitFor(url, timeoutMs, what) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await reachable(url)) return;
    await delay(200);
  }
  throw new Error(`${what}没能在 ${Math.round(timeoutMs / 1000)} 秒内启动。请查看日志后重试。`);
}

/** 开发模式的后端：用 `pnpm --filter server dev`（tsx watch），改后端代码会自动重启。 */
async function ensureDevServer() {
  if (await reachable(`${BASE_URL}/api/config`)) return;
  spawnDev('server', 'server');
  await waitFor(`${BASE_URL}/api/config`, 30000, '本地服务');
}

/** 开发模式的前端：vite 负责 HMR，窗口直接连它。 */
async function ensureVite() {
  if (await reachable(DEV_URL)) return;
  spawnDev('tunehub-web', 'web');
  await waitFor(DEV_URL, 30000, '前端服务');
}

const STEP_LABELS = {
  env: '准备运行环境',
  server: '启动本地服务',
  web: DEV ? '启动前端服务' : '检查前端资源',
  app: '载入主界面',
};

function makeSplashState() {
  return {
    phase: 'starting',
    version: APP_VERSION,
    modeLabel: DEV ? '开发模式' : PACKAGED ? '绿色版' : '本地模式',
    steps: ['env', 'server', 'web', 'app'].map((id) => ({
      id,
      label: STEP_LABELS[id],
      status: 'pending',
      detail: '',
    })),
    error: null,
    logFile: LOG_FILE,
  };
}

function sendSplashState() {
  if (!splashWin || splashWin.isDestroyed() || !splashReady) return;
  try {
    splashWin.webContents.send('splash:state', splashState);
  } catch (e) {
    log('send splash state failed', e?.message ?? e);
  }
}

function setStep(id, status, detail = '') {
  if (!splashState) return;
  const step = splashState.steps.find((s) => s.id === id);
  if (!step) return;
  step.status = status;
  step.detail = detail;
  sendSplashState();
}

function summarizeError(error) {
  const text = error instanceof Error ? error.message : String(error ?? '未知错误');
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 240 ? `${clean.slice(0, 240)}…` : clean;
}

function failStartup(error) {
  starting = false;
  log('startup failed', error?.stack ?? error);
  if (!splashState) {
    if (!win && !quitting) app.quit();
    return;
  }
  if (!splashWin && !win) {
    if (!quitting) app.quit();
    return;
  }

  const active = splashState.steps.find((s) => s.status === 'active');
  if (active) {
    active.status = 'error';
    active.detail = '失败';
  }
  splashState.phase = 'error';
  splashState.error = {
    message: summarizeError(error),
    hint: '请查看日志了解详细原因，修复后点「重试」。',
  };
  if (splashWin && !splashWin.isDestroyed()) {
    splashWin.show();
    splashWin.focus();
  }
  sendSplashState();
}

function resetSplashState() {
  splashState = makeSplashState();
  sendSplashState();
}

async function createSplashWindow() {
  splashState = makeSplashState();
  splashReady = false;
  splashShownAt = 0;
  splashClosing = false;

  splashWin = new BrowserWindow({
    width: 480,
    height: 420,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    show: false,
    center: true,
    title: '曲径 TuneHub',
    icon: existsSync(ICON_PNG) ? ICON_PNG : undefined,
    backgroundColor: '#17181c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload-splash.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  splashWin.setMenuBarVisibility(false);

  splashWin.once('ready-to-show', () => {
    if (!splashWin || splashWin.isDestroyed()) return;
    splashWin.show();
    splashShownAt = Date.now();
    log('splash shown');
  });
  splashWin.webContents.on('did-finish-load', () => {
    splashReady = true;
    sendSplashState();
  });
  splashWin.webContents.on('render-process-gone', (_event, details) => {
    log('splash render-process-gone', details);
  });
  splashWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  splashWin.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) event.preventDefault();
  });
  splashWin.on('closed', () => {
    const phase = splashState?.phase;
    splashWin = null;
    splashReady = false;
    splashState = null;
    // 用户在启动/报错阶段关掉启动界面就退出；正常收尾阶段由 finishStartup 接管。
    if (!quitting && !splashClosing && phase !== 'finishing') app.quit();
  });

  try {
    await splashWin.loadFile(join(__dirname, 'splash.html'));
  } catch (e) {
    log('load splash failed', e?.stack ?? e);
    throw e;
  }
}

function createMainWindow() {
  if (win && !win.isDestroyed()) return win;
  const mac = process.platform === 'darwin';
  log('createMainWindow', { packaged: PACKAGED, dev: DEV, url: DEV ? DEV_URL : BASE_URL });
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 680,
    show: false,
    frame: mac,
    titleBarStyle: mac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: mac ? { x: 16, y: 22 } : undefined,
    backgroundColor: '#141416',
    title: '曲径 TuneHub',
    icon: existsSync(ICON_PNG) ? ICON_PNG : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);
  mainReady = new Promise((resolveReady) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolveReady();
    };
    win.once('ready-to-show', done);
    win.webContents.on('did-finish-load', done);
    setTimeout(done, MAIN_READY_TIMEOUT_MS);
  });
  win.webContents.on('did-finish-load', () => log('did-finish-load'));
  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    log('did-fail-load', { code, description, url });
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    log('render-process-gone', details);
  });

  // 最大化状态同步给标题栏按钮（图标要在「最大化 / 还原」之间切）
  const sendMaximized = () => win?.webContents.send('win:maximized-changed', win.isMaximized());
  win.on('maximize', sendMaximized);
  win.on('unmaximize', sendMaximized);

  // 站外链接交给系统浏览器，别在应用窗口里打开一个没有后退按钮的网页
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const ok = url.startsWith(BASE_URL) || url.startsWith(DEV_URL);
    if (!ok) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  win.on('closed', () => {
    win = null;
    mainReady = null;
  });

  if (DEV) {
    // 开发快捷键：菜单被清空后 Electron 自带的这些快捷键也没了，这里补回来
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const key = input.key.toLowerCase();
      const mod = process.platform === 'darwin' ? input.meta : input.control;
      if (key === 'f12' || (mod && input.shift && key === 'i')) {
        event.preventDefault();
        win?.webContents.toggleDevTools();
      } else if (key === 'f5' || (mod && key === 'r')) {
        event.preventDefault();
        win?.webContents.reload();
      }
    });
  }

  return win;
}

async function loadMainWindow() {
  if (!win || win.isDestroyed()) return false;
  const target = DEV ? DEV_URL : BASE_URL;
  try {
    await win.loadURL(target);
    await mainReady;
    return true;
  } catch (e) {
    log('load main window failed', e?.stack ?? e);
    return false;
  }
}

function revealMainWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  log('main window shown');
}

function destroyMainWindow() {
  mainReady = null;
  if (!win) return;
  const w = win;
  win = null;
  if (!w.isDestroyed()) w.destroy();
}

async function checkWebDist() {
  if (!existsSync(join(root, 'web', 'dist', 'index.html'))) {
    throw new Error('web/dist/index.html 不存在。请先运行 pnpm build:web。');
  }
  await delay(100);
}

async function runStep(id, detail, fn) {
  setStep(id, 'active', detail);
  try {
    await fn();
    setStep(id, 'done', '');
  } catch (e) {
    setStep(id, 'error', '失败');
    throw e;
  }
}

function waitForSplashShown(timeoutMs = 600) {
  if (!splashWin || splashWin.isDestroyed() || splashShownAt) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    splashWin.once('ready-to-show', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function finishStartup() {
  starting = false;
  if (!splashWin || !splashState) {
    revealMainWindow();
    return;
  }

  if (!splashShownAt) await waitForSplashShown();
  if (quitting) return;
  if (!splashWin || !splashState) {
    revealMainWindow();
    return;
  }

  const elapsed = splashShownAt ? Date.now() - splashShownAt : SPLASH_MIN_MS;
  if (elapsed < SPLASH_MIN_MS) await delay(SPLASH_MIN_MS - elapsed);
  if (quitting) return;
  if (!splashWin || !splashState) {
    revealMainWindow();
    return;
  }

  const current = splashWin;
  splashState.phase = 'finishing';
  splashState.error = null;
  sendSplashState();
  await delay(SPLASH_FADE_MS);

  revealMainWindow();
  splashClosing = true;
  splashWin = null;
  splashReady = false;
  splashState = null;
  if (!current.isDestroyed()) current.destroy();
}

async function startStartup() {
  if (starting) return;
  starting = true;

  try {
    await runStep('env', '正在准备数据目录和配置…', () => delay(120));
    if (quitting || !splashWin) {
      starting = false;
      return;
    }

    const serverDetail = DEV ? '正在拉起 tsx watch 后端…' : '正在启动本地服务…';
    await runStep('server', serverDetail, DEV ? ensureDevServer : ensureServer);
    if (quitting || !splashWin) {
      starting = false;
      return;
    }

    if (DEV) {
      await runStep('web', '正在启动 Vite 开发服务器…', ensureVite);
    } else {
      await runStep('web', '正在检查 web/dist 构建产物…', checkWebDist);
    }
    if (quitting || !splashWin) {
      starting = false;
      return;
    }

    await runStep('app', '正在创建主窗口并加载页面…', async () => {
      createMainWindow();
      if (!(await loadMainWindow())) {
        throw new Error('主界面没能载入。请检查前端服务是否正常，或 web/dist 是否完整。');
      }
    });

    await finishStartup();
  } catch (e) {
    failStartup(e);
  }
}

async function retryStartup() {
  if (starting) return { ok: false, message: '正在启动，请稍候。' };
  if (quitting || !splashWin) return { ok: false, message: '启动界面已关闭。' };

  starting = true;
  try {
    destroyMainWindow();
    stopServer();
    stopChildren();
    await delay(RETRY_CLEANUP_MS);
    if (quitting || !splashWin) {
      starting = false;
      return { ok: false, message: '应用正在退出。' };
    }
    resetSplashState();
    starting = false;
    void startStartup();
    return { ok: true };
  } catch (e) {
    starting = false;
    failStartup(e);
    return { ok: false, message: summarizeError(e) };
  }
}

async function openLogFile() {
  if (!existsSync(LOG_FILE)) {
    return { ok: false, message: '日志文件还没有生成。', path: LOG_FILE };
  }
  const error = await shell.openPath(LOG_FILE);
  if (!error) return { ok: true, path: LOG_FILE };
  shell.showItemInFolder(LOG_FILE);
  return { ok: false, message: error, path: LOG_FILE };
}

function isMainSender(event) {
  return Boolean(win && !win.isDestroyed() && event.sender === win.webContents);
}

function isSplashSender(event) {
  return Boolean(splashWin && !splashWin.isDestroyed() && event.sender === splashWin.webContents);
}

ipcMain.on('win:minimize', (e) => {
  if (isMainSender(e)) win.minimize();
});
ipcMain.on('win:close', (e) => {
  if (isMainSender(e)) win.close();
});
ipcMain.handle('win:toggle-maximize', (e) => {
  if (!isMainSender(e)) return false;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
  return win.isMaximized();
});
ipcMain.handle('win:is-maximized', (e) => (isMainSender(e) ? win.isMaximized() : false));

ipcMain.handle('file:save', async (e, options) => {
  if (!isMainSender(e)) return { ok: false, error: '无效的调用来源。' };
  try {
    const name = typeof options?.name === 'string' ? options.name.trim() : '';
    if (!name) return { ok: false, error: '文件名无效。' };
    const data = options?.data;
    if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) {
      return { ok: false, error: '文件内容无效。' };
    }
    const buffer = Buffer.from(data);
    if (buffer.length === 0) return { ok: false, error: '文件内容为空。' };
    if (buffer.length > 200 * 1024 * 1024) return { ok: false, error: '文件超过 200MB。' };

    const ext = extname(name).replace(/^\./, '') || 'mp3';
    const result = await dialog.showSaveDialog(win, {
      title: '导出音频',
      defaultPath: name,
      filters: [{ name: '音频', extensions: [ext] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    await writeFile(result.filePath, buffer);
    return { ok: true, path: result.filePath };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '保存失败。' };
  }
});

ipcMain.handle('splash:get-state', (e) => (isSplashSender(e) ? splashState : null));
ipcMain.handle('splash:retry', (e) => {
  if (!isSplashSender(e)) return { ok: false, message: '无效的调用来源。' };
  return retryStartup();
});
ipcMain.handle('splash:open-log', (e) => {
  if (!isSplashSender(e)) return { ok: false, message: '无效的调用来源。' };
  return openLogFile();
});
ipcMain.handle('splash:quit', (e) => {
  if (!isSplashSender(e)) return { ok: false };
  quitting = true;
  app.quit();
  return { ok: true };
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const target = win && !win.isDestroyed() && win.isVisible() ? win : splashWin;
    if (!target || target.isDestroyed()) return;
    if (target.isMinimized()) target.restore();
    target.show();
    target.focus();
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.whenReady().then(async () => {
    if (process.platform === 'darwin') {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]),
      );
    } else {
      Menu.setApplicationMenu(null);
    }

    try {
      await createSplashWindow();
    } catch (e) {
      dialog.showErrorBox(
        '曲径 TuneHub 启动失败',
        `启动界面没能载入：\n${e.message}\n\n日志：\n${LOG_FILE}`,
      );
      app.exit(1);
      return;
    }

    // 启动界面亮出来之后，才按「服务端 → 前端 → 主界面」串行推进。
    void startStartup();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length > 0) return;
    void (async () => {
      try {
        await createSplashWindow();
        void startStartup();
      } catch (e) {
        log('recreate splash failed', e?.stack ?? e);
        dialog.showErrorBox(
          '曲径 TuneHub 启动失败',
          `启动界面没能载入：\n${e.message}\n\n日志：\n${LOG_FILE}`,
        );
      }
    })();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('will-quit', () => {
    stopServer();
    stopChildren();
  });
}
