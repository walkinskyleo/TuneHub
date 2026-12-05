
/**
 * 标签字典的默认模板。
 *
 * P0 起字典是独立的三级：分类 → 分组 → 标签。
 * 内置分类只有「作品」「文件」；自定义分类由用户创建。
 * 这些默认值只在首次启动/恢复默认时补齐，不覆盖用户改名与自定义内容。
 */
export type TagTone = 'default' | 'accent' | 'info' | 'success' | 'warn' | 'danger';

export interface TagGroupTemplate {
  key: string;
  name: string;
  tone: TagTone;
  tags: string[];
}

export const TAGS_SEED_META = 'tags_seeded';
export const TAGS_SEED_VERSION = 2;

/** 作品分类下的默认分组。 */
export const DEFAULT_WORK_GROUPS: TagGroupTemplate[] = [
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
    name: '情绪',
    tone: 'default',
    tags: ['遗憾', '思念', '孤独', '释怀', '心碎', '温柔', '清冷', '悲壮', '安静', '热烈', '怅然', '乡愁', '破碎感'],
  },
];

/** 文件分类下的默认分组：只建分组，不预置标签。 */
export const DEFAULT_FILE_GROUPS: TagGroupTemplate[] = [
  { key: 'timbre', name: '音色', tone: 'info', tags: [] },
  { key: 'usage', name: '用途', tone: 'success', tags: [] },
  { key: 'status', name: '文件状态', tone: 'warn', tags: [] },
];

export function isTagTone(v: unknown): v is TagTone {
  return v === 'default' || v === 'accent' || v === 'info' || v === 'success' || v === 'warn' || v === 'danger';
}
