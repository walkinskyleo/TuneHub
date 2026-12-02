import { computed, ref } from 'vue';

/**
 * 全站请求活动计数：api.ts 里所有 fetch 都经过 trackedFetch。
 * 顶部细进度条（UiNetProgress）只读 netBusy，不关心是哪个页面发的请求。
 */
const pending = ref(0);

export const netBusy = computed(() => pending.value > 0);

/** 带计数的 fetch：成功、失败、取消都会在 finally 里减回去，进度条不会卡住。 */
export function trackedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  pending.value += 1;
  let request: Promise<Response>;
  try {
    request = globalThis.fetch(input, init);
  } catch (e) {
    // fetch 极少同步抛错（例如非法 URL），也要把计数还回去
    pending.value = Math.max(0, pending.value - 1);
    throw e;
  }
  return request.finally(() => {
    pending.value = Math.max(0, pending.value - 1);
  });
}
