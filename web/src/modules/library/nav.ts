import { reactive } from 'vue';

/**
 * 首页当前的筛选结果顺序（只存 id），给作品详情算「上一个 / 下一个」用。
 *
 * 不持久化：它必须和首页屏幕上那份列表严格一致；首页每次 `load()` 成功都会覆盖它，
 * 换筛选条件后旧的顺序自然作废。
 */
export const libraryNav = reactive({ ids: [] as number[] });
