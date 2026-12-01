/** 图片预览组件的一项：src 必填，其余用于展示 */
export interface ImagePreviewItem {
  src: string;
  alt?: string;
  /** 底部条左侧的标题（通常是文件名） */
  caption?: string;
  /** 底部条右侧的补充信息（大小 / 格式等） */
  sub?: string;
}
