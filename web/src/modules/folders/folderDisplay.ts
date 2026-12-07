import type { FolderLevel } from '../../api';

/** 目录层级 → 中文短标签（列表、层级图例、标记菜单共用） */
const LEVEL_LABEL: Record<string, string> = {
  root: '资料库',
  work: '作品',
  category: '分类',
  unmarked: '未标记',
};

export function levelShort(level?: FolderLevel | null): string {
  return LEVEL_LABEL[level ?? 'unmarked'] ?? '未标记';
}

/** 空层级按未标记处理；行徽标与行菜单统一走这里。 */
export function uiLevel(level?: FolderLevel | null): FolderLevel | null {
  return !level || level === 'unmarked' ? null : level;
}

/** 只保留路径最后一段，用于面包屑和资料库根目录名 */
export function shortPath(p: string): string {
  const parts = (p || '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}
