import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconCopy from '~icons/ph/copy';
import IconFolderOpen from '~icons/ph/folder-open';
import { api } from '../../api';
import { pushToast } from '../../stores/toast';
import type { DropdownMenuItem } from '../../components/ui/UiDropdownMenu/types';

/** 统一的错误文案：接口错误、Error、字符串都收成一句人话 */
export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 文件所在目录；Windows 盘符根保留反斜杠 */
export function parentDir(path: string): string {
  const trimmed = (path || '').replace(/[\\/]+$/, '');
  const i = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  if (i <= 0) return trimmed;
  const parent = trimmed.slice(0, i);
  return /^[a-zA-Z]:$/.test(parent) ? parent + '\\' : parent;
}

export interface FileTarget {
  path: string;
  /** 有资产 id 时能精确选中那条资产 */
  assetId?: number;
  isDir?: boolean;
}

/**
 * 在资源管理器里定位：后端对文件用 /select 选中，对目录直接打开。
 * 所有「打开本地文件夹」都走这里，别再各页面自己 fetch。
 */
export async function reveal(target: FileTarget): Promise<void> {
  try {
    if (target.assetId != null) await api.revealAsset(target.assetId);
    else await api.revealFolder(target.path);
    pushToast('已在资源管理器中定位', 'success');
  } catch (e) {
    pushToast(`定位失败：${errorText(e)}`, 'error');
  }
}

/** 复制路径；剪贴板不可用（非安全上下文 / 被拒）时退回可手动复制的输入框 */
export async function copyPath(path: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(path);
    pushToast('路径已复制', 'success');
  } catch {
    window.prompt('复制路径', path);
  }
}

/** 用系统默认程序打开；系统只能弹「打开方式」时如实说明，别谎报已打开 */
export async function openWithDefaultApp(assetId: number, ext?: string | null): Promise<void> {
  try {
    const res = await api.openAsset(assetId);
    if (res.picker) {
      pushToast(`系统没有为 ${ext || '这个文件'} 设置默认程序，已弹出「打开方式」`, 'info');
      return;
    }
    pushToast('已用系统默认程序打开', 'success');
  } catch (e) {
    pushToast(`打不开这个文件：${errorText(e)}`, 'error');
  }
}

/** 文件 / 目录行的操作菜单；命令层的 file.* 也用同一套实现 */
export function fileMenuItems(target: FileTarget): DropdownMenuItem[] {
  const items: DropdownMenuItem[] = [
    {
      label: '打开本地文件夹',
      icon: IconFolderOpen,
      description: target.isDir ? undefined : '文件所在目录',
      onSelect: () => void reveal(target),
    },
    { label: '复制路径', icon: IconCopy, onSelect: () => void copyPath(target.path) },
  ];
  if (target.assetId != null) {
    items.push({
      label: '用默认程序打开',
      icon: IconArrowSquareOut,
      onSelect: () => void openWithDefaultApp(target.assetId as number),
    });
  }
  return items;
}
