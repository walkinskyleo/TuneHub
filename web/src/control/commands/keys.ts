/** 规范化快捷键字符串（'mod+b' / 'f11'）与按键事件、展示文案之间的换算 */

const IS_MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

/** 'mod+b' → 'Ctrl+B'（macOS 上是 '⌘B'）；只用于展示 */
export function formatKeybinding(binding: string): string {
  const parts = binding.split('+').map((part) => {
    if (part === 'mod') return IS_MAC ? '⌘' : 'Ctrl';
    if (part === 'alt') return IS_MAC ? '⌥' : 'Alt';
    if (part === 'shift') return IS_MAC ? '⇧' : 'Shift';
    return part.toUpperCase();
  });
  return parts.join(IS_MAC ? '' : '+');
}

/** 把按键事件规整成 'mod+shift+p' / 'f11'，和命令里的 keybinding 对齐 */
export function bindingOfEvent(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('mod');
  if (e.altKey) parts.push('alt');
  if (e.shiftKey) parts.push('shift');
  parts.push(e.key.toLowerCase());
  return parts.join('+');
}

/** 功能键（F1-F12）在输入框里也照样生效 */
export function isFunctionKey(binding: string): boolean {
  return /^f\d{1,2}$/.test(binding);
}
