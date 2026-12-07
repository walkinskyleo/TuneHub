/** 图片预览组件的一项：src 必填，其余用于展示 */
export interface ImagePreviewItem {
  src: string;
  alt?: string;
  /** 底部条左侧的标题（通常是文件名） */
  caption?: string;
  /** 底部条右侧的补充信息（大小 / 格式等） */
  sub?: string;
}

/** 预览底部条上的页面自有动作（例如作品详情里的「设为封面」） */
export interface OverlayAction {
  label: string;
  disabled?: boolean;
  run: () => void;
}

/** 预览项：基础图元 + 可选动作 */
export interface OverlayImage extends ImagePreviewItem {
  actions?: OverlayAction[];
}

export interface VideoView {
  src: string;
  title: string;
  subtitle?: string;
  /** 有 assetId 才能「用系统默认程序打开」 */
  assetId?: number;
}

/** 文本查看器里的一份正文：只读预览，不改变当前页面 */
export interface TextView {
  id: number;
  title: string;
  subtitle?: string;
  path?: string | null;
  content: string | null;
}
