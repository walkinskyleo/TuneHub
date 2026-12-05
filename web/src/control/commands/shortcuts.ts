import { commands } from './index';
import { bindingOfEvent, isFunctionKey } from './keys';

/** 焦点在输入框/文本域里：组合键不抢，功能键仍放行 */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * 全局快捷键：只认注册表里带 keybinding 的命令，是 F11 / Ctrl+B 这类键的唯一处理者。
 * 返回解绑函数，交给调用方在卸载时执行。
 */
export function installGlobalShortcuts(): () => void {
  function onKeydown(e: KeyboardEvent) {
    if (e.repeat) return;
    const binding = bindingOfEvent(e);
    const cmd = commands.find((c) => c.keybinding === binding);
    if (!cmd) return;
    if (cmd.enabled && !cmd.enabled()) return;
    if (isTyping(e.target) && !isFunctionKey(binding)) return;
    e.preventDefault();
    cmd.run();
  }

  window.addEventListener('keydown', onKeydown);
  return () => window.removeEventListener('keydown', onKeydown);
}
