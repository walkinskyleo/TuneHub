import { CATALOG } from './catalog';
import type { AppCommand, CommandGroup, CommandPayload } from './types';

/** 全量命令（只读清单；命令面板/菜单都从这里过滤） */
export const commands: AppCommand[] = CATALOG;

export function getCommand(id: string): AppCommand | undefined {
  return commands.find((c) => c.id === id);
}

/** 跑一条命令；返回是否真的跑了（不存在或当前不可用都是 false） */
export function runCommand(id: string, payload?: CommandPayload): boolean {
  const cmd = getCommand(id);
  if (!cmd) return false;
  if (cmd.enabled && !cmd.enabled()) return false;
  cmd.run(payload);
  return true;
}

export type { AppCommand, CommandGroup, CommandPayload } from './types';
export { formatKeybinding } from './keys';
