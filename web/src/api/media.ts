/** 媒体地址：服务端按 id 提供的原图 / 缩略图 URL。 */
export const mediaApi = {
  mediaUrl(id: number | null | undefined) {
    return id == null ? '' : `/media/${id}`;
  },
  /**
   * 封面缩略图。资料库里的封面原图常常是 3000px / 几 MB，卡片只有一两百像素宽，
   * 直接塞原图会让滚动一直在解码大图（实测作品页卡顿的唯一来源）。
   * w 传「显示宽度的 2 倍」就够高清屏用了，服务端会收拢到 128/384/768 三档。
   */
  thumbUrl(id: number | null | undefined, w = 384) {
    return id == null ? '' : `/thumb/${id}?w=${w}`;
  },
};
