/**
 * 前端接口层入口（公共 barrel）。
 *
 * 具体实现按领域拆到 ./api/ 下；这里只做转发，保持历史上
 * `import { api, type X } from '../api'` / `'../../api'` 的路径与用法不变。
 */
export * from './api/types';
export { api } from './api/index';
