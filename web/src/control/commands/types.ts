export type CommandGroup = '界面' | '播放' | '文件' | '导航';

/** 命令能带的最小上下文：文件类命令靠它定位目标 */
export interface CommandPayload {
  path?: string;
  assetId?: number;
  isDir?: boolean;
  ext?: string | null;
}

/**
 * 一条命令 = 标题 + 分组 + 可选快捷键/判可用/判勾选 + 执行体。
 * 顶栏菜单、快捷键、以后的命令面板都从这份元数据派生，别在 UI 里另写一套。
 */
export interface AppCommand {
  id: string;
  /** 菜单里显示的短名字 */
  title: string;
  group: CommandGroup;
  /** 额外搜索关键词（命令面板用） */
  keywords?: string;
  /** 规范化快捷键：'mod+b' / 'f11'；mod = Ctrl（Windows/Linux）或 ⌘（macOS） */
  keybinding?: string;
  /** 菜单项是否可点；不填即始终可用 */
  enabled?: () => boolean;
  /** 有勾选语义的命令（分区显隐） */
  checked?: () => boolean;
  /** 置灰时的说明文案 */
  hint?: string;
  run: (payload?: CommandPayload) => void;
}
