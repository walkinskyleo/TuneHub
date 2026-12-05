import { ref } from 'vue';

/** 搜索面板开关：顶栏、命令层、快捷键共用这一份 */
export const searchOpen = ref(false);

export function setSearchOpen(open: boolean) {
  searchOpen.value = open;
}

export function openSearch() {
  searchOpen.value = true;
}

export function closeSearch() {
  searchOpen.value = false;
}
