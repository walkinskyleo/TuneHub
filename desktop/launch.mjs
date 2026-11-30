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
// 父进程是「Electron 以 Node 模式运行」时，说明我们被嵌在别的 Electron 应用里。
const nested = Boolean(env.ELECTRON_RUN_AS_NODE);
delete env.ELECTRON_RUN_AS_NODE;

if (nested && !args.some((a) => a.startsWith('--no-sandbox'))) {
  args.push('--no-sandbox');
  console.log('[launch] 检测到嵌套在 Electron 宿主中，本次启动补上 --no-sandbox。');
}

const child = spawn(electronBin, args, { cwd: root, stdio: 'inherit', env });

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
child.on('error', (err) => {
  console.error(`[launch] 启动 Electron 失败：${err.message}`);
  process.exit(1);
});
