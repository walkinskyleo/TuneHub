import { spawn } from 'node:child_process';
import { basename, dirname } from 'node:path';
/**
 * 把文件/目录交给系统：默认程序打开、在资源管理器里定位、打开目录。
 *
 * 要点：
 * 1. 播放器 / 资源管理器是独立进程，不能拖住 Fastify —— 一律 detached + 忽略 stdio；
 * 2. Windows 上路径参数走环境变量或 verbatim 命令行 —— 路径里的空格、中文、& 号
 *    不能被 Node 自动加引号改坏；
 * 3. 「打开」用 PowerShell 的 Start-Process（跟双击一样走 ShellExecute），
 *    失败（系统没给这个扩展名配默认程序）能拿到错误文本，不像 cmd 的 start 静默成功；
 * 4. 资源管理器被后台拉起时不会抢焦点，所以开完窗口再把它提到前台。
 */

interface SpawnOpts {
  /** 整条参数按原文交给 cmd.exe，不让 Node 加引号 */
  verbatim?: boolean;
  env?: NodeJS.ProcessEnv;
}

function detach(cmd: string, args: string[], opts: SpawnOpts = {}) {
  // 注意：不要用 detached —— 本机下 detached 的 PowerShell 子进程根本不会跑起来
  // （脚本一行都没执行、也没有任何输出）。这里靠 stdio ignore + unref 让父进程不被拖住，
  // 子进程依然是独立进程，Node 退出后照常存活。
  const child = spawn(cmd, args, {
    stdio: 'ignore',
    windowsHide: true,
    windowsVerbatimArguments: opts.verbatim ?? false,
    env: opts.env ?? process.env,
  });
  // 程序本身起不来只会触发 error 事件
  child.on('error', () => {});
  child.unref();
}

/** 进程被 Windows 拒绝初始化（低完整性/受限令牌下启动 explorer.exe 的典型结果） */
const STATUS_DLL_INIT_FAILED = 3221225794;
const LOW_INTEGRITY_HINT =
  '应用当前以受限权限运行（常见于从 VS Code 的扩展/受限终端启动），Windows 不允许它调起资源管理器；请从普通终端重新启动 TuneHub 后再试。';

/**
 * 启动 explorer.exe 并等一小会儿拿退出码。
 * 返回 null 表示进程还活着（窗口已打开）；0/1 都是「已把窗口交给系统」的正常退出。
 *
 * verbatim：参数原样拼进命令行，不让 Node 自动加引号 / 转义。
 * `/select,"路径"` 这种形式必须这样传——explorer 不按标准解析参数，
 * 被 Node 再包一层引号后，表现就是「有时打开文件本身、有时什么都不做」。
 */
function explorerOpen(args: string[], timeoutMs = 1500, verbatim = false): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn('explorer.exe', args, {
      stdio: 'ignore',
      windowsHide: false,
      windowsVerbatimArguments: verbatim,
    });
    let done = false;
    const finish = (code: number | null) => {
      if (done) return;
      done = true;
      resolve(code);
    };
    child.on('error', () => finish(-1));
    child.on('close', (code) => finish(code ?? -1));
    setTimeout(() => finish(null), timeoutMs);
    child.unref();
  });
}

function explorerFailed(code: number | null) {
  return code === -1 || code === STATUS_DLL_INIT_FAILED;
}

/** PowerShell 的 -EncodedCommand 用 UTF-16LE base64，中文脚本不用转义 */
function encoded(script: string) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function psArgs(script: string) {
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded(script)];
}

/** 等 PowerShell 跑完；失败时抛出脚本自己写在 stderr 的原因 */
function runPowerShell(script: string, env: Record<string, string>): Promise<{ code: number; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', psArgs(script), {
      windowsHide: true,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => (out += d));
    child.stderr?.on('data', (d: string) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      // 退出码 3 是脚本约定的「系统弹了选择框」，不算失败
      if (code === 0 || code === 3) return resolve({ code: code ?? 0, out: out.trim() });
      reject(new Error(err.trim().split(/\r?\n/).filter(Boolean).pop() || `启动失败（退出码 ${code}）`));
    });
  });
}

/** 普通 Unix 命令：等它退出，非 0 视为失败 */
function runSimple(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'ignore', windowsHide: true });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} 退出码 ${code}`))));
  });
}

/**
 * 打开文件。除了真正的失败，这里还区分「系统没配默认程序」：
 * 那种情况 Start-Process 不报错，只是弹出「打开方式」选择框，
 * 于是先看这个文件有没有 "Open" 动词（没有就只剩「打开方式」），
 * 事后好告诉用户系统到底做了什么，而不是一律说「已打开」。
 */
const PS_OPEN = `
$ErrorActionPreference = 'Stop'
$path = $env:TB_PATH
$hasOpen = $true
try {
  $sh = New-Object -ComObject Shell.Application
  $item = $sh.Namespace([IO.Path]::GetDirectoryName($path)).ParseName([IO.Path]::GetFileName($path))
  $verbs = @($item.Verbs() | ForEach-Object { "$($_.Name)" })
  $hasOpen = @($verbs | Where-Object { $_ -match '^(\\s*&)?Open' -or ($_ -match '^\\s*打开' -and $_ -notmatch '方式') }).Count -gt 0
} catch {
  $hasOpen = $true
}
try {
  Start-Process -FilePath $path
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
if (-not $hasOpen) {
  [Console]::Out.WriteLine('PICKER')
  exit 3
}`;

/**
 * 把新开的资源管理器窗口提到前台。explorer.exe 被隐藏进程拉起时不会抢焦点，
 * 用户看到的是「点了没反应」。这里持续盯着该目录的窗口（最多 20 秒）：
 * 同一目录可能有多个窗口，取最新的那个（HWND 最大），
 * 再用 AttachThreadInput + ALT 击键 + SetForegroundWindow 绕过前台窗口锁。
 */
const PS_FOCUS = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
$name = $env:TB_FOCUS_NAME
$want = $env:TB_FOCUS_PATH
if (-not $name -and -not $want) { exit }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TbFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
'@
function Try-Focus([IntPtr]$h) {
  if ([TbFocus]::GetForegroundWindow() -eq $h) { return $true }
  if ([TbFocus]::IsIconic($h)) { [TbFocus]::ShowWindow($h, 9) | Out-Null }
  $fgPid = 0
  $fgHwnd = [TbFocus]::GetForegroundWindow()
  $fgTid = [TbFocus]::GetWindowThreadProcessId($fgHwnd, [ref]$fgPid)
  [TbFocus]::AttachThreadInput([TbFocus]::GetCurrentThreadId(), $fgTid, $true) | Out-Null
  # 前后台锁：先按一下 ALT，系统才认为这个进程「刚有过输入」，SetForegroundWindow 才生效
  [TbFocus]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  $ok = [TbFocus]::SetForegroundWindow($h)
  [TbFocus]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [TbFocus]::AttachThreadInput([TbFocus]::GetCurrentThreadId(), $fgTid, $false) | Out-Null
  if (-not $ok -and [TbFocus]::GetForegroundWindow() -ne $h) {
    try { (New-Object -ComObject WScript.Shell).AppActivate($name) | Out-Null } catch { }
  }
  return [TbFocus]::GetForegroundWindow() -eq $h
}
$deadline = (Get-Date).AddSeconds(20)
while ((Get-Date) -lt $deadline) {
  # 优先按完整路径匹配：同名目录（比如两个「分轨」）不会互相抢焦点
  $list = @((New-Object -ComObject Shell.Application).Windows() | Where-Object {
    if ($want) {
      try { ([uri]$_.LocationURL).LocalPath.TrimEnd('\') -ieq $want.TrimEnd('\') } catch { $false }
    } else {
      $_.LocationName -eq $name
    }
  })
  if ($list.Count -gt 0) {
    $w = $list | Sort-Object { [int64]$_.HWND } | Select-Object -Last 1
    $h = [IntPtr]$w.HWND
    if (Try-Focus $h) {
      # 刚提到前台可能被新弹出的窗口顶掉，停一下再确认
      Start-Sleep -Milliseconds 500
      if ([TbFocus]::GetForegroundWindow() -eq $h) { exit }
    }
  }
  Start-Sleep -Milliseconds 200
}`;

function focusExplorer(dir: string) {
  if (process.platform !== 'win32' || !dir) return;
  const child = spawn('powershell.exe', psArgs(PS_FOCUS), {
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, TB_FOCUS_PATH: dir, TB_FOCUS_NAME: basename(dir) },
  });
  child.on('error', () => {});
  child.unref();
}

/** 用系统默认程序打开文件（等同在资源管理器里双击） */
export async function openFile(file: string): Promise<{ picker: boolean }> {
  if (process.platform === 'win32') {
    try {
      const { code, out } = await runPowerShell(PS_OPEN, { TB_PATH: file });
      return { picker: code === 3 || out.includes('PICKER') };
    } catch (e) {
      // 低完整性进程里 ShellExecute 会被系统拒绝，换成能看懂的提示
      const msg = e instanceof Error ? e.message : String(e);
      if (/拒绝访问|Access is denied/i.test(msg)) throw new Error(LOW_INTEGRITY_HINT);
      throw e;
    }
  }
  await runSimple(process.platform === 'darwin' ? 'open' : 'xdg-open', [file]);
  return { picker: false };
}

/** 在资源管理器 / Finder 里定位文件（选中它） */
export async function revealFile(file: string) {
  if (process.platform === 'win32') {
    // 原样交给 explorer：/select,"路径" 里的引号得我们给，别让 Node 再转义一遍
    const code = await explorerOpen([`/select,"${file}"`], 1500, true);
    if (explorerFailed(code)) throw new Error(LOW_INTEGRITY_HINT);
    focusExplorer(dirname(file));
    return;
  }
  if (process.platform === 'darwin') {
    await runSimple('open', ['-R', file]);
    return;
  }
  await runSimple('xdg-open', [dirname(file)]);
}

/** 打开目录本身 */
export async function openFolder(dir: string) {
  if (process.platform === 'win32') {
    const code = await explorerOpen([dir]);
    if (explorerFailed(code)) throw new Error(LOW_INTEGRITY_HINT);
    focusExplorer(dir);
    return;
  }
  await runSimple(process.platform === 'darwin' ? 'open' : 'xdg-open', [dir]);
}

/**
 * 把文件/目录交给系统回收站（不是直接删）。
 * Windows 用 VB 的 FileSystem，macOS 交给 Finder，Linux 用 gio trash。
 *
 * 逐个处理、逐个记失败：某个文件被占用不该让整批都失败；
 * 也避免了把几百条路径塞进一个环境变量（Windows 环境块只有 32KB）。
 */
const PS_TRASH = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName Microsoft.VisualBasic
# 先赋值再包 @()：PowerShell 5.1 的 ConvertFrom-Json 会把数组当成「一个对象」写进管道，
# 直接 @(... | ConvertFrom-Json) 会得到「只有一个元素、且这个元素是整个数组」的坑。
$raw = ConvertFrom-Json -InputObject $env:TB_TRASH_PATHS
$paths = @($raw)
$failed = New-Object System.Collections.ArrayList
foreach ($p in $paths) {
  try {
    if (Test-Path -LiteralPath $p -PathType Container) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    } else {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    }
  } catch {
    [void]$failed.Add(@{ path = $p; message = $_.Exception.Message })
  }
}
if ($failed.Count -gt 0) { ConvertTo-Json -InputObject $failed.ToArray() -Compress } else { '[]' }
`;

export interface TrashFailure {
  path: string;
  message: string;
}

/** 每次只给 PowerShell 塞这么多条，别把环境变量撑爆 */
const TRASH_CHUNK = 80;

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** 返回没能送进系统回收站的条目；全部成功就是空数组 */
export async function trashToOsRecycleBin(paths: string[]): Promise<TrashFailure[]> {
  if (!paths.length) return [];

  if (process.platform !== 'win32') {
    try {
      if (process.platform === 'darwin') {
        const items = paths.map((p) => `(POSIX file ${JSON.stringify(p)})`).join(', ');
        await runSimple('osascript', ['-e', `tell application "Finder" to delete {${items}}`]);
      } else {
        await runSimple('gio', ['trash', ...paths]);
      }
      return [];
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return paths.map((path) => ({ path, message }));
    }
  }

  const failures: TrashFailure[] = [];
  for (const group of chunk(paths, TRASH_CHUNK)) {
    const { out } = await runPowerShell(PS_TRASH, { TB_TRASH_PATHS: JSON.stringify(group) });
    const text = out.trim();
    if (!text) continue;
    try {
      for (const item of JSON.parse(text) as Array<{ path?: string; message?: string }>) {
        if (item?.path) failures.push({ path: item.path, message: item.message || '未知原因' });
      }
    } catch {
      failures.push({ path: group[0], message: `回收站调用返回异常：${text.slice(0, 200)}` });
    }
  }
  return failures;
}
