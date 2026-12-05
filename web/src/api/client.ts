import { trackedFetch } from '../composables/netActivity';

/** 本模块所有请求都走计数版 fetch，供顶部进度条统计 */
export const fetch = trackedFetch;

export async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    // 服务端的错误体形如 { error: '路径不在已配置的资料库内' }，比 "HTTP 400" 有用得多
    let msg = `HTTP ${res.status}: ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      msg = body.error || body.message || msg;
    } catch {
      /* 非 JSON 错误体，保留 HTTP 状态 */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}
