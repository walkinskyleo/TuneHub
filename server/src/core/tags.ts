/**
 * 标签体系的默认模板。
 *
 * 这些数据只在全新库第一次启动时播种；之后标签分组/标签都是普通数据，
 * 用户改名、移动、删除都不会自动复活。`template_key` 只用于“恢复默认”时
 * 识别默认项，不暴露给前端。
 */
export type TagTone = 'default' | 'accent' | 'info' | 'success' | 'warn' | 'danger';

export interface TagCategoryTemplate {
  key: string;
  name: string;
  tone: TagTone;
  sort: number;
  tags: string[];
}

export interface TagTemplate {
  key: string;
  categoryKey: string;
  name: string;
}

/** meta 里保存的默认模板快照；用户点了“恢复默认”时优先用它。 */
export const TAGS_BACKUP_META = 'tags_default_backup';
export const TAGS_SEED_META = 'tags_seeded';
export const TAGS_SEED_VERSION = 1;

const CATEGORY_TEMPLATES: { key: string; name: string; tone: TagTone; tags: string[] }[] = [
  {
    key: 'basic',
    name: '基础信息',
    tone: 'default',
    tags: ['原创', '翻唱', '改编', '填词', '纯音乐', '伴奏', '干声', '草稿', 'AI生成', '二创', '扒谱'],
  },
  {
    key: 'music',
    name: '音乐属性',
    tone: 'accent',
    tags: [
      '流行',
      '抒情',
      '古风',
      '国风',
      '民谣',
      '电子',
      '摇滚',
      '布鲁斯',
      '氛围感',
      '暗黑',
      '治愈',
      '燃向',
      '复古',
      'ACG',
      '4/4拍',
      '3/4拍',
      '立体声',
      '单声道',
    ],
  },
  {
    key: 'production',
    name: '制作状态',
    tone: 'info',
    tags: [
      '草稿',
      '框架',
      '待修音',
      '待混音',
      '待母带',
      '混音中',
      '母带完成',
      '终版',
      '废弃',
      '备用版本',
      '多轨工程',
      '单轨成品',
      '歌词完成',
      '封面完成',
      '视频PV完成',
    ],
  },
  {
    key: 'release',
    name: '发行渠道',
    tone: 'success',
    tags: ['未发行', '汽水音乐', '抖音', '网易云音乐', 'QQ音乐', '视频号', 'B站'],
  },
  {
    key: 'source',
    name: '素材来源',
    tone: 'warn',
    tags: ['DAW工程', '哼唱转MIDI', 'AI生成', '自制采样', '外购采样', '免费采样'],
  },
  {
    key: 'business',
    name: '业务属性',
    tone: 'danger',
    tags: ['自用', '非商用', '商用', '授权BGM', '独家', '混剪素材', '完整版', '副歌切片', '短视频钩子版'],
  },
  {
    key: 'emotion',
    name: '自定义情绪关键词',
    tone: 'default',
    tags: ['遗憾', '思念', '孤独', '释怀', '心碎', '温柔', '清冷', '悲壮', '安静', '热烈', '怅然', '乡愁', '破碎感'],
  },
];

export const DEFAULT_TAG_CATEGORIES: TagCategoryTemplate[] = CATEGORY_TEMPLATES.map((c, i) => ({
  key: c.key,
  name: c.name,
  tone: c.tone,
  sort: i,
  tags: c.tags,
}));

export const DEFAULT_TAGS: TagTemplate[] = CATEGORY_TEMPLATES.flatMap((c) =>
  c.tags.map((name) => ({ key: `${c.key}:${name}`, categoryKey: c.key, name })),
);

export const TAGS_BACKUP = {
  version: TAGS_SEED_VERSION,
  categories: DEFAULT_TAG_CATEGORIES.map((c) => ({
    key: c.key,
    name: c.name,
    tone: c.tone,
    sort: c.sort,
    tags: c.tags.map((name) => ({ key: `${c.key}:${name}`, name })),
  })),
};

export type TagsBackup = typeof TAGS_BACKUP;

export function isTagTone(v: unknown): v is TagTone {
  return v === 'default' || v === 'accent' || v === 'info' || v === 'success' || v === 'warn' || v === 'danger';
}
