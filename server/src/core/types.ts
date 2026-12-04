export type AssetRole =
  | 'audio'
  | 'lyric'
  | 'note'
  | 'cover'
  | 'auth'
  | 'document'
  | 'project'
  | 'video'
  | 'image'
  | 'archive'
  | 'other';

/**
 * 作品状态是**自由文本**，系统不维护枚举。
 *
 * 为什么不是联合类型：状态是用户自己文件夹的分类方式（「已发布」「demo」「待混音」……），
 * 系统凭空规定一组值只会逼着扫描器把目录名 `as` 成状态。现在任意字符串都合法，空值表示「未填」。
 */
export type WorkStatus = string;


/** 文件夹层级标记：root=资料库，category=分类，song=歌曲，sub=资产组，asset=资产库，unmarked=未标记 */
export type FolderLevel = 'root' | 'category' | 'song' | 'sub' | 'asset' | 'unmarked';

export interface FolderMark {
  path: string;
  level: FolderLevel;
  label: string | null;
  parentPath: string | null;
  ord: number;
}

export interface AudioMeta {
  duration?: number;
  sampleRate?: number;
  bitDepth?: number;
  bitrate?: number;
  codec?: string;
  channels?: number;
}

export interface ScannedFile {
  path: string; // 绝对路径
  rel: string; // 相对扫描根目录的路径（/ 分隔）
  ext: string; // 小写扩展名（含点）
  size: number;
  mtime: number; // ms
  role: AssetRole;
  stem: boolean;
  master: boolean;
  versionTag: string | null;
  baseTitle: string; // 文件名归一化后的基础歌名
}

export interface IngestFile extends ScannedFile {
  meta?: AudioMeta | null;
  textContent?: string | null;
}

export interface IngestWork {
  artist: string | null;
  title: string;
  /** null = 未填（扫描不再猜状态） */
  status: WorkStatus | null;
  workKey: string;
  /** 作品对应的「歌曲」目录（新文件夹模型用） */
  folderPath?: string;
  files: IngestFile[];
}
