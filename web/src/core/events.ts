/**
 * 宿主前端的轻量事件总线。
 *
 * 只用于“发生了什么事”的瞬时通知，不存状态：
 * - 状态仍归 Pinia / 组件自身；
 * - 需要跨模块同步的数据不要放这里；
 * - 插件 iframe 有自己的 `plugins/sdk/src/bus.ts`，两者不互通。
 */

export type EventMap = object;
export type EventHandler<T> = (payload: T) => void;

export interface EventBus<Events extends EventMap> {
  on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void;
  once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void;
  off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void;
  emit<K extends keyof Events>(event: K, payload: Events[K]): void;
  clear(event?: keyof Events): void;
}

export function createEventBus<Events extends EventMap>(): EventBus<Events> {
  const handlers = new Map<keyof Events, Set<EventHandler<never>>>();

  function on<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let set = handlers.get(event);
    if (!set) {
      set = new Set();
      handlers.set(event, set);
    }
    set.add(handler as unknown as EventHandler<never>);
    return () => off(event, handler);
  }

  function once<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): () => void {
    let disposed = false;
    const dispose = on(event, (payload) => {
      if (disposed) return;
      disposed = true;
      dispose();
      handler(payload);
    });
    return () => {
      disposed = true;
      dispose();
    };
  }

  function off<K extends keyof Events>(event: K, handler: EventHandler<Events[K]>): void {
    const set = handlers.get(event);
    if (!set) return;
    set.delete(handler as unknown as EventHandler<never>);
    if (set.size === 0) handlers.delete(event);
  }

  function emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = handlers.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      try {
        (handler as EventHandler<Events[K]>)(payload);
      } catch (error) {
        console.error(`[events] handler failed: ${String(event)}`, error);
      }
    }
  }

  function clear(event?: keyof Events): void {
    if (event === undefined) handlers.clear();
    else handlers.delete(event);
  }

  return { on, once, off, emit, clear };
}

export interface AppEvents {
  'plugin:enabled-changed': { id: string; enabled: boolean };
  /** 视频播放器打开：播放条据此暂停当前音频，避免两路声音叠在一起 */
  'video:open': Record<string, never>;
}

export const appBus = createEventBus<AppEvents>();
