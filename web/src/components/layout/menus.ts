import type { DropdownMenuItem } from '../../types/menu';
import { formatKeybinding, getCommand, go, runCommand } from '../../control';
import { COMMAND_ORDER } from '../../layout/regions';

export interface AppMenu {
  key: string;
  label: string;
  items: DropdownMenuItem[];
}

const SEP: DropdownMenuItem = { type: 'separator' };

/** 一条命令 → 一个菜单项；勾选、快捷键、可用性全部来自命令元数据 */
function commandItem(id: string): DropdownMenuItem {
  const cmd = getCommand(id);
  if (!cmd) return { label: id, description: '命令不存在', disabled: true };
  const usable = cmd.enabled ? cmd.enabled() : true;
  return {
    label: cmd.title,
    shortcut: cmd.keybinding ? formatKeybinding(cmd.keybinding) : undefined,
    checked: cmd.checked ? cmd.checked() : undefined,
    disabled: !usable,
    description: !usable ? cmd.hint : undefined,
    onSelect: () => runCommand(id),
  };
}

/** 只有路由、没有命令的项（设置子页 / 关于等） */
function routeItem(label: string, path: string): DropdownMenuItem {
  return { label, onSelect: () => go(path) };
}

/** 占位项：置灰并写清去处；不挂 onSelect，避免点了没反应 */
function placeholder(label: string, hint = '待接入'): DropdownMenuItem {
  return { label, description: hint, disabled: true };
}

/**
 * 菜单栏全量定义。菜单顺序 = 顶栏显示顺序。
 * 真动作优先走命令层 / 路由；没接的功能一律用 placeholder 占位。
 */
export function buildMenus(): AppMenu[] {
  return [
    {
      key: 'file',
      label: '文件',
      items: [
        placeholder('添加资料库…', '文件夹 → 本地'),
        placeholder('扫描资料库', '文件夹 → 扫描'),
        placeholder('打开数据目录', '绿色版 TuneHubData/'),
        SEP,
        commandItem('nav.settings'),
        commandItem('app.exit'),
      ],
    },
    {
      key: 'edit',
      label: '编辑',
      items: [
        placeholder('撤销'),
        placeholder('重做'),
        SEP,
        placeholder('全选', '作品库编辑模式'),
        placeholder('清除选择', '作品库编辑模式'),
        SEP,
        commandItem('nav.search'),
        SEP,
        placeholder('批量编辑标签…', '作品库 → 编辑'),
        placeholder('批量设置艺人…', '作品库 → 编辑'),
      ],
    },
    {
      key: 'view',
      label: '查看',
      items: [
        // 分区开关由注册表生成：顺序 = COMMAND_ORDER，文案/快捷键都来自命令元数据
        ...COMMAND_ORDER.map((key) => commandItem(`layout.${key}`)),
        commandItem('player.bar'),
        SEP,
        commandItem('layout.drawer'),
        SEP,
        commandItem('layout.zen'),
        commandItem('layout.fullscreen'),
        SEP,
        commandItem('theme.drawer'),
      ],
    },
    {
      key: 'play',
      label: '播放',
      items: [
        commandItem('player.prev'),
        commandItem('player.toggle'),
        commandItem('player.next'),
        SEP,
        commandItem('player.mode'),
        commandItem('player.clear'),
        placeholder('播放列表…', '底栏播放列表浮层'),
      ],
    },
    {
      key: 'goto',
      label: '转到',
      items: [
        commandItem('nav.home'),
        commandItem('nav.works'),
        commandItem('nav.audio'),
        commandItem('nav.text'),
        routeItem('全部资产', '/assets'),
        commandItem('nav.folders'),
        SEP,
        commandItem('nav.search'),
        commandItem('nav.back'),
        commandItem('nav.forward'),
      ],
    },
    {
      key: 'run',
      label: '运行',
      items: [
        commandItem('nav.tasks'),
        SEP,
        placeholder('重新扫描资料库', '文件夹 → 扫描'),
        placeholder('全量重建索引', '文件夹 → 扫描'),
        placeholder('清理缩略图缓存'),
      ],
    },
    {
      key: 'tools',
      label: '工具',
      items: [
        routeItem('插件管理', '/settings/plugins'),
        routeItem('扫描规则', '/settings/scan'),
        routeItem('文件类型', '/settings/filetypes'),
        SEP,
        placeholder('打开数据目录', '绿色版 TuneHubData/'),
        placeholder('打开日志'),
        placeholder('开发者工具', '仅桌面版'),
      ],
    },
    {
      key: 'help',
      label: '帮助',
      items: [
        placeholder('使用手册', 'docs/入门操作手册'),
        placeholder('键盘快捷键'),
        SEP,
        routeItem('关于曲径 TuneHub', '/settings/about'),
        placeholder('检查更新', '绿色版手动更新'),
      ],
    },
  ];
}
