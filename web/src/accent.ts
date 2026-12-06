/**
 * 主色模块的兼容入口：实现已并入 `./theme/accent`，
 * 主题系统统一从 `./theme` 引入，这里只转发，避免旧的 import 失效。
 */
export * from './theme/accent';
