import type { FolderLevel } from '../../core/types.js';
import type { TagCategory } from '../../db/types.js';

/** 文件夹域的唯一层级清单；UI 和服务端都以这里为准。 */
export const FOLDER_LEVELS: FolderLevel[] = ['root', 'work', 'category', 'unmarked'];

export function isBoundaryLevel(level: FolderLevel | null | undefined): boolean {
  return level === 'work' || level === 'category';
}

export interface MarkOption {
  level: 'work' | 'category';
  categoryId: number | null;
  label: string;
  description: string;
}

/** 可标注清单：作品分类 + 所有自定义分类；文件分类不出现。 */
export function markOptions(categories: TagCategory[]): MarkOption[] {
  const options: MarkOption[] = [];
  const work = categories.find((c) => c.kind === 'work');
  if (work) {
    options.push({ level: 'work', categoryId: work.id, label: '作品', description: '默认分类' });
  }
  for (const c of categories) {
    if (c.kind !== 'category') continue;
    options.push({ level: 'category', categoryId: c.id, label: c.name, description: '自定义分类' });
  }
  return options;
}

export function isMarkableCategory(category: TagCategory | undefined): category is TagCategory {
  return !!category && category.kind === 'category';
}
