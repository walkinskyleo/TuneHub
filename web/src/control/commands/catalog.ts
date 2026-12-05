import { usePlayerStore } from '../../stores/player';
import { desktop, isDesktop } from '../../desktop';
import { copyPath, openWithDefaultApp, reveal } from '../files';
import { isRegionOn, toggleFullscreen, toggleRegion, toggleTheme, toggleZen } from '../layout';
import { back, forward, go, openSearch } from '../nav';
import type { AppCommand } from './types';

/** Pinia 只能在应用装好之后取 */
function player() {
  return usePlayerStore();
}

/**
 * 全量命令表。顶栏菜单、快捷键、以后的命令面板都从这份元数据派生；
 * 页面里的按钮仍可以直接调 actions，不必绕一圈。
 */
export const CATALOG: AppCommand[] = [
  /* ---------- 界面 ---------- */
  {
    id: 'layout.left',
    title: '主侧边栏',
    group: '界面',
    keywords: 'sidebar 侧栏 左栏',
    keybinding: 'mod+b',
    checked: () => isRegionOn('left'),
    run: () => toggleRegion('left'),
  },
  {
    id: 'layout.right',
    title: '辅助侧边栏',
    group: '界面',
    keywords: 'sidebar 右栏 inspector 详情',
    checked: () => isRegionOn('right'),
    run: () => toggleRegion('right'),
  },
  {
    id: 'layout.panel',
    title: '面板',
    group: '界面',
    keywords: 'panel 底部',
    checked: () => isRegionOn('panel'),
    run: () => toggleRegion('panel'),
  },
  {
    id: 'layout.toolbar',
    title: '工具栏',
    group: '界面',
    keywords: 'toolbar 工具条 工具 导航条',
    checked: () => isRegionOn('toolbar'),
    run: () => toggleRegion('toolbar'),
  },
  {
    id: 'layout.bottom',
    title: '状态栏',
    group: '界面',
    keywords: '播放器 底栏',
    checked: () => true,
    enabled: () => false,
    hint: '播放器常驻',
    run: () => {},
  },
  {
    id: 'layout.zen',
    title: '禅模式',
    group: '界面',
    keywords: 'zen 专注',
    keybinding: 'mod+shift+z',
    run: () => toggleZen(),
  },
  { id: 'layout.fullscreen', title: '全屏', group: '界面', keybinding: 'f11', run: () => toggleFullscreen() },
  {
    id: 'theme.toggle',
    title: '切换主题',
    group: '界面',
    keywords: 'dark light 深色 浅色',
    run: () => toggleTheme(),
  },

  /* ---------- 播放 ---------- */
  {
    id: 'player.toggle',
    title: '播放 / 暂停',
    group: '播放',
    enabled: () => Boolean(player().current),
    hint: '播放列表为空',
    run: () => {
      const p = player();
      if (p.playing) p.requestPause();
      else if (p.current) p.playAt(p.index);
    },
  },
  {
    id: 'player.next',
    title: '下一首',
    group: '播放',
    enabled: () => player().queue.length > 0,
    hint: '播放列表为空',
    run: () => player().next(),
  },
  {
    id: 'player.prev',
    title: '上一首',
    group: '播放',
    enabled: () => player().queue.length > 0,
    hint: '播放列表为空',
    run: () => player().prev(),
  },
  {
    id: 'player.mode',
    title: '切换播放顺序',
    group: '播放',
    keywords: '循环 随机 单曲',
    run: () => player().cycleMode(),
  },
  {
    id: 'player.clear',
    title: '清空播放列表',
    group: '播放',
    enabled: () => player().queue.length > 0,
    hint: '播放列表为空',
    run: () => player().clearQueue(),
  },

  /* ---------- 文件 ---------- */
  {
    id: 'file.reveal',
    title: '打开本地文件夹',
    group: '文件',
    keywords: 'reveal explorer 定位',
    run: (payload) => {
      if (!payload?.path && payload?.assetId == null) return;
      void reveal({ path: payload?.path ?? '', assetId: payload.assetId, isDir: payload.isDir });
    },
  },
  {
    id: 'file.copyPath',
    title: '复制路径',
    group: '文件',
    keywords: 'copy clipboard',
    run: (payload) => {
      if (payload?.path) void copyPath(payload.path);
    },
  },
  {
    id: 'file.openDefault',
    title: '用默认程序打开',
    group: '文件',
    keywords: 'open external 系统',
    run: (payload) => {
      if (payload?.assetId != null) void openWithDefaultApp(payload.assetId, payload.ext);
    },
  },
  {
    id: 'app.exit',
    title: '退出',
    group: '文件',
    enabled: () => isDesktop,
    hint: '仅桌面版可用',
    run: () => desktop?.close(),
  },

  /* ---------- 导航 ---------- */
  { id: 'nav.back', title: '返回', group: '导航', run: () => back() },
  { id: 'nav.forward', title: '前进', group: '导航', run: () => forward() },
  { id: 'nav.search', title: '搜索', group: '导航', keywords: 'search 查', run: () => openSearch() },
  { id: 'nav.works', title: '作品库', group: '导航', run: () => go('/') },
  { id: 'nav.audio', title: '音频库', group: '导航', run: () => go('/audio') },
  { id: 'nav.text', title: '文本库', group: '导航', run: () => go('/text') },
  { id: 'nav.folders', title: '文件夹', group: '导航', run: () => go('/folders') },
  { id: 'nav.tasks', title: '任务', group: '导航', run: () => go('/tasks') },
  { id: 'nav.settings', title: '设置', group: '导航', run: () => go('/settings') },
];
