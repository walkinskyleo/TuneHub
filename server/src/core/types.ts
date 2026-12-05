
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
 * P0 起作品不再有状态列；页面用标签表达状态。这个类型只保留给旧调用点过渡。
 */
export type WorkStatus = string;


/** 文件夹层级标记：root=资料库，work=作品，container=自定义容器，sub=资产组，unmarked=未标记 */
export type FolderLevel = 'root' | 'work' | 'container' | 'sub' | 'unmarked';

export interface FolderMark {
  path: string;
  level: FolderLevel;
  label: string | null;
  parentPath: string | null;
  ord: number;
  /** 自定义容器所属的标签分类；作品/资料库/资产组为 null */
  classificationId: number | null;
  /** 忽略索引：其子树不进入扫描；不是分类 */
  ignored: boolean;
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
