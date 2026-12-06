import { audioApi } from './audio';
import { assetsApi } from './assets';
import { foldersApi } from './folders';
import { mediaApi } from './media';
import { organizeApi } from './organize';
import { pluginsApi } from './plugins';
import { searchApi } from './search';
import { systemApi } from './system';
import { tagsApi } from './tags';
import { worksApi } from './works';

/**
 * 后端接口总表：各领域片段在这里合成一个对象，调用方仍按 `api.xxx` 使用。
 * 方法名在各片段间不重复；组合顺序不影响调用。
 */
export const api = {
  ...worksApi,
  ...assetsApi,
  ...tagsApi,
  ...audioApi,
  ...foldersApi,
  ...systemApi,
  ...pluginsApi,
  ...searchApi,
  ...mediaApi,
  ...organizeApi,
};
