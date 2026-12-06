import { usePlayerStore } from '../../stores/player';
import { drawerOpen, drawerView } from '../../stores/drawer';
import { DRAWER_VIEWS, toggleDrawerByKey } from '../../components/drawer/views';
import { desktop, isDesktop } from '../../desktop';
import { copyPath, openWithDefaultApp, reveal } from '../files';
import { isRegionOn, toggleFullscreen, toggleRegion, toggleTheme, toggleZen } from '../layout';
import { back, forward, go, openSearch } from '../nav';
import { COMMAND_ORDER, REGION_MAP } from '../../layout/regions';
import type { AppCommand } from './types';

/** Pinia 只能在应用装好之后取 */
function player() {
  return usePlayerStore();
}

/** 分区显隐命令：id / 文案 / 快捷键 / 勾选全部来自注册表，加区域不用再来这里手写 */
const REGION_COMMANDS: AppCommand[] = COMMAND_ORDER.map((key) => ({
  id: `layout.${key}`,
  title: REGION_MAP[key].label,
  group: '界面',
  keywords: REGION_MAP[key].command?.keywords,
  keybinding: REGION_MAP[key].command?.keybinding,
  checked: () => isRegionOn(key),
  run: () => toggleRegion(key),
}));

/**
 * 全量命令表。顶栏菜单、快捷键、以后的命令面板都从这份元数据派生；
 * 页面里的按钮仍可以直接调 actions，不必绕一圈。
 */
export const CATALOG: AppCommand[] = [
  /* ---------- 界面 ---------- */
  ...REGION_COMMANDS,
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
  {
    id: 'layout.drawer',
    title: '快捷面板',
    group: '界面',
    keywords: 'drawer 抽屉 底部 快捷 最近 start',
    keybinding: 'mod+shift+d',
    checked: () => drawerOpen.value,
    run: () => toggleDrawerByKey('quick'),
  },
  {
    id: 'theme.drawer',
    title: '主题',
    group: '界面',
    keywords: 'theme 主题 皮肤 布局 主色 背景 明暗 drawer',
    checked: () => drawerOpen.value && drawerView.value?.component === DRAWER_VIEWS.theme.component,
    run: () => toggleDrawerByKey('theme'),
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
  {
    // 播放栏不是布局分区：显隐归 player store（队列为空 / 手动收起），这里只做开关
    id: 'player.bar',
    title: '播放器',
    group: '播放',
    keywords: 'player bar 播放栏 底栏 播放器',
    checked: () => player().visible,
    // 列表为空时底栏本来就自动收起，展开没有意义，和其它播放命令一样置灰
    enabled: () => player().queue.length > 0,
    hint: '播放列表为空',
    run: () => player().setBarHidden(player().visible),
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
  { id: 'nav.home', title: '主页', group: '导航', keywords: 'home 首页 overview', run: () => go('/') },
  { id: 'nav.works', title: '作品库', group: '导航', run: () => go('/works') },
  { id: 'nav.audio', title: '音频库', group: '导航', run: () => go('/audio') },
  { id: 'nav.text', title: '文本库', group: '导航', run: () => go('/text') },
  { id: 'nav.folders', title: '文件夹', group: '导航', run: () => go('/folders') },
  { id: 'nav.tasks', title: '任务', group: '导航', run: () => go('/tasks') },
  { id: 'nav.settings', title: '设置', group: '导航', run: () => go('/settings') },
];
