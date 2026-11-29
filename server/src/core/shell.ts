import { spawn } from 'node:child_process';
import { dirname } from 'node:path';

/**
 * 把文件/目录交给系统：默认程序打开、在资源管理器里定位、打开目录。
 *
 * 两个要点：
 * 1. detached + 忽略 stdio —— explorer / 播放器是独立进程，不能拖住 Fastify；
 * 2. Windows 上整条命令 verbatim 交给 cmd.exe —— 路径里的空格、中文、& 号
 *    只有按命令行原文解析才不会被拆开（Node 自动加引号反而会把 /select, 拆坏）。
 */
function detach(cmd: string, args: string[], verbatim = false) {
  const child = spawn(cmd, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    windowsVerbatimArguments: verbatim,
  });
  // 程序本身起不来时只会触发 error 事件；打开文件失败是目标程序的事，这里不处理
  child.on('error', () => {});
  child.unref();
}

/** 用系统默认程序打开文件（等同在资源管理器里双击） */
export function openFile(file: string) {
  if (process.platform === 'win32') {
    detach('cmd.exe', ['/d', '/s', '/c', `start "" "${file}"`], true);
    return;
  }
  detach(process.platform === 'darwin' ? 'open' : 'xdg-open', [file]);
}

/** 在资源管理器 / Finder 里定位文件（选中它） */
export function revealFile(file: string) {
  if (process.platform === 'win32') {
    detach('cmd.exe', ['/d', '/s', '/c', `explorer.exe /select,"${file}"`], true);
    return;
  }
  if (process.platform === 'darwin') {
    detach('open', ['-R', file]);
    return;
  }
  detach('xdg-open', [dirname(file)]);
}

/** 打开目录本身 */
export function openFolder(dir: string) {
  if (process.platform === 'win32') {
    detach('cmd.exe', ['/d', '/s', '/c', `explorer.exe "${dir}"`], true);
    return;
  }
  detach(process.platform === 'darwin' ? 'open' : 'xdg-open', [dir]);
}
