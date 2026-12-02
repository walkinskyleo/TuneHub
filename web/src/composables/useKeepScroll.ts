import { nextTick, onActivated, onDeactivated, onUnmounted, watchEffect } from 'vue';

/**
 * 配合路由级 KeepAlive 使用：页面被移入缓存时记住滚动位置，重新插入时还原。
 *
 * 不能只在 onDeactivated 里读 scrollTop：KeepAlive 会先把 DOM 移到离屏容器，
 * 此时浏览器可能已经把滚动位置截成 0。所以在滚动时就持续记录，卸载时再兜底读一次。
 */
export function useKeepScroll(getEl: () => HTMLElement | null | undefined) {
  let top = 0;
  let bound: HTMLElement | null = null;

  function onScroll() {
    const el = getEl();
    if (el) top = el.scrollTop;
  }

  // getEl 通常会读响应式 ref；视口元素晚出现（例如首页空态 → 有数据）时能重新绑定
  watchEffect(() => {
    const el = getEl();
    if (!el || el === bound) return;
    if (bound) bound.removeEventListener('scroll', onScroll);
    bound = el;
    bound.addEventListener('scroll', onScroll, { passive: true });
  });

  onDeactivated(() => {
    const el = getEl();
    // 只有确实还读得到有效位置时才覆盖，避免离屏后的 0 把记录冲掉
    if (el && el.scrollTop > 0) top = el.scrollTop;
  });

  onActivated(() => {
    void nextTick(() => {
      const el = getEl();
      if (el) el.scrollTop = top;
    });
  });

  onUnmounted(() => {
    if (bound) bound.removeEventListener('scroll', onScroll);
    bound = null;
  });
}
