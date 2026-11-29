import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// server/src/core -> server/src -> server -> workspace root
export const WORKSPACE_ROOT = resolve(__dirname, '..', '..', '..');

export interface StartupConfig {
  /** 启动时发现变更就自动跑增量扫描 */
  autoScan: boolean;
  /** 启动后在后台预热缩略图（128/384 两档），不抢交互请求 */
  prewarm: boolean;
  /** 启动时要跳过的任务 id */
  disabledTasks: string[];
}

/**
 * config.json 只放「进程级参数」——进程起来之前就要知道、数据库里装不下的东西。
 *
 * 不在这里的：资料库（真相源是 folders 表的 root 标记）、作品的艺人/状态/平台
 * （真相源是 works 表，由用户在作品页维护）。这些都是「内容」，不是「配置」。
 */
export interface AppConfig {
  port: number;
  dbPath: string;
  startup: StartupConfig;
}

const DEFAULT_STARTUP: StartupConfig = {
  autoScan: true,
  prewarm: true,
  disabledTasks: [],
};

const DEFAULT_CONFIG: AppConfig = {
  port: 8787,
  dbPath: '.data/musicianmanager.db',
  startup: DEFAULT_STARTUP,
};

const CONFIG_PATH = resolve(WORKSPACE_ROOT, 'config.json');

/** 只认已知键：旧版本遗留的 roots / classification 在写回时自然消失。 */
function normalize(parsed: Partial<AppConfig> | null): AppConfig {
  const port = Number(parsed?.port);
  const dbPath = typeof parsed?.dbPath === 'string' ? parsed.dbPath.trim() : '';
  return {
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_CONFIG.port,
    dbPath: dbPath || DEFAULT_CONFIG.dbPath,
    startup: { ...DEFAULT_STARTUP, ...(parsed?.startup ?? {}) },
  };
}

export function loadConfig(): AppConfig {
  if (!existsSync(CONFIG_PATH)) {
    const cfg = normalize(null);
    saveConfig(cfg);
    return cfg;
  }
  try {
    const raw = readFileSync(CONFIG_PATH, 'utf-8');
    const cfg = normalize(JSON.parse(raw) as Partial<AppConfig>);
    // 内容与规整结果不一致就写回：过期键（roots/classification）在这一步被丢掉。
    if (JSON.stringify(cfg, null, 2) !== raw) saveConfig(cfg);
    return cfg;
  } catch {
    // 文件损坏时不要覆盖用户的东西，只在内存里用默认值
    return normalize(null);
  }
}

export function saveConfig(cfg: AppConfig): void {
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
}

export function resolveDbPath(dbPath: string): string {
  const p = resolve(WORKSPACE_ROOT, dbPath);
  mkdirSync(dirname(p), { recursive: true });
  return p;
}
