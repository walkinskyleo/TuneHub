/**
 * 曲径 TuneHub 桌面外壳的启动器（`pnpm desktop` / `pnpm desktop:dev` 都走这里）。
 *
 * 直接用 `electron desktop/main.cjs` 有两个坑，都是「在别的 Electron 应用里起窗口」
 * 这个场景带来的，跟项目代码无关：
 *
 * 1. 父进程会带 `ELECTRON_RUN_AS_NODE=1`（很多 Electron 宿主，比如 IDE、AI 终端，
 *    自己就是这么跑的）。子进程继承后 electron 退化成纯 Node，`require('electron')`
 *    拿到的是 npm 包的路径字符串，main.cjs 开头 `app.isPackaged` 直接 TypeError。
 *    → 这里把该变量从子进程环境里剔掉。
 * 2. 嵌套在宿主进程的沙箱 / job object 里时，Chromium 的 sandbox 初始化失败，
 *    electron.exe 在跑到 JS 之前就以 0x80000003 (STATUS_BREAKPOINT) 退出，
 *    连 `electron --version` 都不出字。拆开关只能靠命令行 `--no-sandbox`，
 *    main.cjs 里 appendSwitch 已经来不及。
 *    → 只在检测到「父进程是 Electron 应用」时才补这个开关，普通终端里起的窗口
 *      仍然保留 Chromium 沙箱。
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);

/** @type {string} */
let electronBin;
try {
  electronBin = require('electron');
} catch {
  electronBin = '';
}
if (typeof electronBin !== 'string' || !electronBin) {
  // 兜底：从 Electron 主进程里被 require 时拿到的是内置模块对象，不是路径。
  electronBin = process.execPath;
}
if (!existsSync(electronBin)) {
  console.error(`[launch] 找不到 Electron 可执行文件：${electronBin}\n[launch] 先跑一次 pnpm install。`);
  process.exit(1);
}

// 第一个参数是脚本路径时跑它（比如 desktop/build/make-icons.cjs），否则跑桌面外壳。
const userArgs = process.argv.slice(2);
let entry = join(here, 'main.cjs');
if (userArgs[0] && /\.(cjs|mjs|js)$/i.test(userArgs[0])) {
  const p = userArgs.shift();
  entry = isAbsolute(p) ? p : join(root, p);
}
const args = [entry, ...userArgs];

const env = { ...process.env };
// 判断是否「被 Electron 宿主包着」：
// - ELECTRON_RUN_AS_NODE：DSH、不少 IDE / AI 终端会带；
// - TERM_PROGRAM=vscode：VS Code 集成终端带这个，但通常**不带** ELECTRON_RUN_AS_NODE，
//   只靠上面那条会漏判，于是嵌套沙箱崩溃后静默退出（表现就是「窗口没出现、终端也没报错」）。
const nested = Boolean(env.ELECTRON_RUN_AS_NODE) || env.TERM_PROGRAM === 'vscode';
delete env.ELECTRON_RUN_AS_NODE;

/** 0x80000003 STATUS_BREAKPOINT：Chromium 沙箱在宿主 job object 里初始化失败的退出码。
 *  Node 在 Windows 上两种口径都可能报：有符号 -2147483645、无符号 2147483651。 */
const sandboxCrash = (code) => code === -2147483645 || code === 2147483651;

function launch(noSandbox) {
  const runArgs = [...args];
  if (noSandbox && !runArgs.includes('--no-sandbox')) runArgs.push('--no-sandbox');
  return spawn(electronBin, runArgs, { cwd: root, stdio: 'inherit', env });
}

function onError(err) {
  console.error(`[launch] 启动 Electron 失败：${err.message}`);
  process.exit(1);
}

let startedAt = Date.now();
let retried = nested;
let child;

function onExit(code, signal) {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  // 没预判到嵌套、或者宿主环境判断失误时：Electron 会在执行 JS 之前就以
  // 0x80000003 秒退。这里兜底重试一次 --no-sandbox，而不是静默失败。
  if (!retried && sandboxCrash(code) && Date.now() - startedAt < 60_000) {
    retried = true;
    console.warn('[launch] Electron 没能启动（嵌套沙箱 0x80000003），改用 --no-sandbox 重试一次…');
    startedAt = Date.now();
    child = launch(true);
    child.on('exit', onExit);
    child.on('error', onError);
    return;
  }
  if (code === 0 && Date.now() - startedAt < 5000) {
    console.warn('[launch] Electron 刚启动就退出了：很可能已经有一个「曲径 TuneHub」窗口在运行（单实例锁）。');
  }
  process.exit(code ?? 0);
}

if (nested) console.log('[launch] 检测到嵌套在 Electron 宿主中，本次启动补上 --no-sandbox。');
child = launch(nested);
child.on('exit', onExit);
child.on('error', onError);
