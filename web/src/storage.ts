import { useDebounceFn, type StorageLike } from '@vueuse/core';

/**
 * 本地偏好统一键名。
 *
 * 改名（MusicianManager → 曲匣 TuneBox → 曲径 TuneHub）时，键前缀也跟着换成
 * `tunehub.`；旧键只在这个文件里出现，读到就搬到新键并删掉。这样升级后
 * 音量、主题、上次选的目录都还在，代码里却只剩一套名字。
 */
export const PREF = {
  theme: 'tunehub.theme',
  skin: 'tunehub.skin',
  layout: 'tunehub.layout',
  accentId: 'tunehub.accent.id',
  accentHex: 'tunehub.accent.hex',
  bgId: 'tunehub.bg.id',
  bgHex: 'tunehub.bg.hex',
  libraryView: 'tunehub.library.view',
  layoutVisible: 'tunehub.layout.visible',
  layoutSizes: 'tunehub.layout.sizes',
  playerMode: 'tunehub.player.mode',
  playerVolume: 'tunehub.player.volume',
  playerMuted: 'tunehub.player.muted',
  playerQueue: 'tunehub.player.queue',
  playerIndex: 'tunehub.player.index',
  playerBarHidden: 'tunehub.player.bar.hidden',
  pickerLast: 'tunehub.picker.last',
} as const;

/** 键名 → 改名前用过的名字（新键已存在时不覆盖，只清理旧键） */
const LEGACY: Record<string, string> = {
  [PREF.theme]: 'mm-theme',
  [PREF.accentId]: 'mm-accent',
  [PREF.accentHex]: 'mm-accent-hex',
  [PREF.libraryView]: 'mm-lib-view',
  [PREF.playerMode]: 'tunebox.player.mode',
  [PREF.playerVolume]: 'tunebox.player.volume',
  [PREF.playerMuted]: 'tunebox.player.muted',
  [PREF.pickerLast]: 'tunebox.picker.last',
};

/**
 * 读一个偏好键；新键没有值时，把旧键的值搬过来再读。
 * localStorage 在隐私模式/配额满时会抛异常，调用方要的是「读不到就用默认值」，所以这里吞掉。
 */
export function readPref(key: string): string | null {
  try {
    const current = localStorage.getItem(key);
    if (current !== null) {
      const legacy = LEGACY[key];
      if (legacy) localStorage.removeItem(legacy);
      return current;
    }
    const legacy = LEGACY[key];
    if (!legacy) return null;
    const old = localStorage.getItem(legacy);
    if (old === null) return null;
    localStorage.setItem(key, old);
    localStorage.removeItem(legacy);
    return old;
  } catch {
    return null;
  }
}

/** 写偏好；失败（存储不可用）时静默跳过，不影响界面操作 */
export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/**
 * 给 VueUse 的 useStorage 用：getItem 顺带搬旧键，其余照常。
 * 传这个而不是 window.localStorage，播放器的音量/顺序也能从旧键迁过来。
 */
export const prefStorage = {
  getItem: readPref,
  setItem: writePref,
  removeItem(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/**
 * 给 useStorage 用的防抖写入层：界面状态立刻变，localStorage 合并到 100ms 后写一次。
 * 同一实例的多个键共用一个待写队列，避免拖动时每帧都写盘。
 */
export function createDebouncedPrefStorage(delay = 100): StorageLike {
  const pending = new Map<string, string>();
  const flush = useDebounceFn(() => {
    for (const [key, value] of pending) prefStorage.setItem(key, value);
    pending.clear();
  }, delay);

  return {
    getItem: prefStorage.getItem,
    setItem(key: string, value: string) {
      pending.set(key, value);
      flush();
    },
    removeItem(key: string) {
      pending.delete(key);
      prefStorage.removeItem(key);
    },
  };
}
