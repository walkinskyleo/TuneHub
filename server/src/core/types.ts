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

export type WorkStatus = '已发布' | '创作中' | '暂时丢弃' | '储藏' | '未分类';

/** 文件夹层级标记：root=资料库，category=分类，song=歌曲，sub=素材，unmarked=未标记 */
export type FolderLevel = 'root' | 'category' | 'song' | 'sub' | 'unmarked';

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
  status: WorkStatus;
  workKey: string;
  /** 作品对应的「歌曲」目录（新文件夹模型用） */
  folderPath?: string;
  files: IngestFile[];
}
