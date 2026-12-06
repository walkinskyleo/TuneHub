import { reactive } from 'vue';
import type { WorkRow } from '../../api';

/**
 * 作品页当前的筛选结果顺序（只存 id），给作品详情算「上一个 / 下一个」用。
 *
 * 不持久化：它必须和作品页屏幕上那份列表严格一致；作品页每次 `load()` 成功都会覆盖它，
 * 换筛选条件后旧的顺序自然作废。
 */
export const libraryNav = reactive({ ids: [] as number[] });

/**
 * 详情页里改过的作品：关掉详情时作品页只按这份补丁就地更新卡片，
 * 不再整表重载——重载会多打一轮接口、列表也会闪一下。
 */
const patches = new Map<number, WorkRow>();

export function markWorkPatched(work: WorkRow) {
  patches.set(work.id, work);
}

/** 取走并清空补丁（作品页回到前台时调用） */
export function takeWorkPatches(): WorkRow[] {
  const list = [...patches.values()];
  patches.clear();
  return list;
}
