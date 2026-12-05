
/**
 * 索引子系统的公开面：外界只用这几个入口，不直接碰 queue / reconcile / extract。
 *
 * - startIndexEngine：启动（唯一写者）；
 * - getIndexEngine / getEngineStatus / isIndexing：查询进度与冲突；
 * - 各类 scope 的入队走 engine 实例方法。
 */
export { startIndexEngine, getIndexEngine, getEngineStatus, isIndexing } from './engine.js';
export type { EngineStatus } from './engine.js';
export type { IndexProgress, IndexQueueStatus, IndexScope } from './queue.js';
