import IconCopy from '~icons/ph/copy';
import IconFolderOpen from '~icons/ph/folder-open';
import type { DropdownMenuItem } from '../../components/ui/UiDropdownMenu/types';
import { copyPath, reveal } from '../files';

/** 打开某个目录（文件也走同一条：后端会打开所在目录并选中它） */
export function revealFolder(path: string): Promise<void> {
  return reveal({ path, isDir: true });
}

/** 目录行的操作菜单 */
export function folderMenuItems(path: string): DropdownMenuItem[] {
  return [
    { label: '打开本地文件夹', icon: IconFolderOpen, onSelect: () => void revealFolder(path) },
    { label: '复制路径', icon: IconCopy, onSelect: () => void copyPath(path) },
  ];
}
