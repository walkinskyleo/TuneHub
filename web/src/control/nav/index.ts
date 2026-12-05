import { router } from '../../router';
import { closeSearch, openSearch } from '../../stores/nav';

export { closeSearch, openSearch };

export function back(): void {
  router.back();
}

export function forward(): void {
  router.forward();
}

/** 跳到某个路由（带 query 也行，传完整路径字符串） */
export function go(path: string): void {
  void router.push(path);
}
