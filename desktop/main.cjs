const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { dirname, join } = require('node:path');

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

// 从源码跑的时候把用户数据放进仓库的 .data/electron，跟数据库一个地方；
// 打包成安装版后还是用系统标准的 userData 目录。
if (!app.isPackaged) app.setPath('userData', join(root, '.data', 'electron'));

/** `pnpm icons` 生成的窗口图标；安装包里的 .ico 也在同一个目录（desktop/build）。 */
const ICON_PNG = join(root, 'desktop', 'build', 'icon.png');
// 任务栏 / 开始菜单按这个 id 把窗口归成一组，换个路径启动也不会冒出两个图标
if (process.platform === 'win32') app.setAppUserModelId('com.tunehub.desktop');

let win = null;
let server = null;
/** 开发模式（--dev）里由外壳拉起的 vite / tsx watch，退出时一起收掉。 */
const children = [];

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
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
  // TUNEBOX_NODE 兼容改名前的旧桌面快捷方式/环境变量
  const node = process.env.TUNEHUB_NODE || process.env.TUNEBOX_NODE || 'node';
  server = spawn(node, ['--import', 'tsx', join(root, 'server', 'src', 'index.ts')], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  server.stdout?.on('data', (d) => process.stdout.write(`[server] ${d}`));
  server.stderr?.on('data', (d) => process.stderr.write(`[server] ${d}`));
  server.on('exit', (code) => {
    if (code) console.error(`[server] 退出码 ${code}`);
    server = null;
  });
  for (let i = 0; i < 100; i += 1) {
    if (await reachable(`${BASE_URL}/api/config`)) return;
    await delay(200);
  }
  throw new Error('server 没能在 20 秒内启动，看看终端里的报错。');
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
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  const tag = `[${label}]`;
  const relay = (stream, out) => {
    let rest = '';
    stream?.on('data', (chunk) => {
      const lines = (rest + chunk.toString()).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) out.write(`${tag} ${line}\n`);
    });
  };
  relay(child.stdout, process.stdout);
  relay(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.error(`${tag} 退出码 ${code}`);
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
  throw new Error(`${what} 没能在 ${Math.round(timeoutMs / 1000)} 秒内启动，看看终端里的报错。`);
}

/** 开发模式的后端：用 `pnpm --filter server dev`（tsx watch），改后端代码会自动重启。 */
async function ensureDevServer() {
  if (await reachable(`${BASE_URL}/api/config`)) return;
  spawnDev('server', 'server');
  await waitFor(`${BASE_URL}/api/config`, 30000, 'server');
}

/** 开发模式的前端：vite 负责 HMR，窗口直接连它。 */
async function ensureVite() {
  if (await reachable(DEV_URL)) return;
  spawnDev('tunehub-web', 'web');
  await waitFor(DEV_URL, 30000, 'vite');
}

function createWindow() {
  const mac = process.platform === 'darwin';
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
  win.once('ready-to-show', () => win?.show());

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

  win.loadURL(DEV ? DEV_URL : BASE_URL);
}

ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
ipcMain.handle('win:toggle-maximize', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return false;
  if (w.isMaximized()) w.unmaximize();
  else w.maximize();
  return w.isMaximized();
});
ipcMain.handle('win:is-maximized', (e) => BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(async () => {
    if (process.platform === 'darwin') {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]),
      );
    } else {
      Menu.setApplicationMenu(null);
    }
    if (DEV) {
      // 一条命令跑完开发环境：缺后端起后端（tsx watch），缺前端起前端（vite HMR）；
      // 已有服务在跑（比如 pnpm dev 开着）就复用，不重复占端口。
      try {
        await ensureDevServer();
        await ensureVite();
      } catch (e) {
        console.error(`[desktop] ${e.message}`);
      }
    } else {
      try {
        await ensureServer();
      } catch (e) {
        console.error(`[desktop] ${e.message}`);
      }
      if (!existsSync(join(root, 'web', 'dist', 'index.html'))) {
        console.warn('[desktop] web/dist 不存在，页面会是空的：先跑 pnpm build:web');
      }
    }
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('will-quit', () => {
    stopServer();
    stopChildren();
  });
}
