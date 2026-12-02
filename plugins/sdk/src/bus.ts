/**
 * 框架无关的事件总线，API 形状沿用 Nova 的 messageCenter。
 *
 * 与 Nova 的区别：
 * - 不依赖 Vue，不需要 getCurrentInstance/onUnmounted；
 * - 订阅返回 dispose，插件自己决定何时退订；
 * - 仍是「当前 JS realm 内」的总线 —— 跨 iframe 必须走 bridge.ts 的 postMessage。
 */

export type MessageHandler<T = unknown> = (payload: T) => void;

const events = new Map<string, Set<MessageHandler>>();

export function onMessage<T = unknown>(event: string, handler: MessageHandler<T>): () => void {
  let set = events.get(event);
  if (!set) {
    set = new Set();
    events.set(event, set);
  }
  const fn = handler as MessageHandler;
  set.add(fn);
  return () => offMessage(event, fn);
}

export function onceMessage<T = unknown>(event: string, handler: MessageHandler<T>): () => void {
  let dispose: () => void = () => {};
  const wrapped: MessageHandler<T> = (payload) => {
    dispose();
    handler(payload);
  };
  dispose = onMessage(event, wrapped);
  return dispose;
}

export function offMessage<T = unknown>(event: string, handler?: MessageHandler<T>): void {
  if (handler) {
    const set = events.get(event);
    if (!set) return;
    set.delete(handler as MessageHandler);
    if (set.size === 0) events.delete(event);
    return;
  }
  events.delete(event);
}

/** 一个订阅者抛错不影响其他订阅者。 */
export function emitMessage<T = unknown>(event: string, payload?: T): void {
  const set = events.get(event);
  if (!set) return;
  for (const handler of [...set]) {
    try {
      handler(payload);
    } catch (error) {
      console.error(`[plugin-sdk] 事件 "${event}" 处理器出错:`, error);
    }
  }
}

/** 测试 / 热重载用：清空全部订阅。 */
export function clearMessageBus(): void {
  events.clear();
}
