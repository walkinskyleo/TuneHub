import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// server/src/core -> server/src -> server -> workspace root
export const WORKSPACE_ROOT = resolve(__dirname, '..', '..', '..');

export interface ArtistMapping {
  /** 目录名前缀（可含数字前缀，匹配时会被归一化剥掉） */
  prefix: string;
  /** 艺术家显示名 */
  name: string;
}

export interface ClassificationConfig {
  /** 艺术家映射：目录名 → 艺术家名（用户可自定义） */
  artists: ArtistMapping[];
  /** 状态关键词：状态名 → 命中关键词列表 */
  statusKeywords: Record<string, string[]>;
  /** 平台目录名（归一化匹配，可含数字前缀） */
  platforms: string[];
  /** 额外的结构目录（追加到内置集合） */
  structuralDirs: string[];
}

export interface StartupConfig {
  /** 启动时发现变更就自动跑增量扫描 */
  autoScan: boolean;
  /** 启动时要跳过的任务 id */
  disabledTasks: string[];
}

export interface AppConfig {
  port: number;
  dbPath: string;
  roots: string[];
  classification: ClassificationConfig;
  startup: StartupConfig;
}

const DEFAULT_CLASSIFICATION: ClassificationConfig = {
  artists: [
    { prefix: 'leo啾啾', name: 'leo啾啾' },
    { prefix: 'nova咔咔', name: 'nova咔咔' },
    { prefix: '沧桑男', name: '沧桑男' },
  ],
  statusKeywords: {
    已发布: ['已发布'],
    创作中: ['创作中'],
    暂时丢弃: ['丢弃'],
    储藏: ['储藏'],
  },
  platforms: ['汽水', '网易云音乐', '网易云', '番茄音乐', '番茄', '全平台', '纯音乐', '抖音'],
  structuralDirs: [],
};

const DEFAULT_STARTUP: StartupConfig = {
  autoScan: true,
  disabledTasks: [],
};

const DEFAULT_CONFIG: AppConfig = {
  port: 8787,
  dbPath: '.data/musicianmanager.db',
  roots: ['E:\\抖音创作\\1.音乐', 'E:\\抖音创作\\3.音乐笔记'],
  classification: DEFAULT_CLASSIFICATION,
  startup: DEFAULT_STARTUP,
};

const CONFIG_PATH = resolve(WORKSPACE_ROOT, 'config.json');

function withDefaults(parsed: Partial<AppConfig> | null): AppConfig {
  const base = { ...DEFAULT_CONFIG, ...(parsed ?? {}) };
  base.classification = {
    ...DEFAULT_CLASSIFICATION,
    ...(parsed?.classification ?? {}),
  };
  base.startup = { ...DEFAULT_STARTUP, ...(parsed?.startup ?? {}) };
  return base;
}

export function loadConfig(): AppConfig {
  if (!existsSync(CONFIG_PATH)) {
    const cfg = withDefaults(null);
    saveConfig(cfg);
    return cfg;
  }
  try {
    const parsed = JSON.parse(readFileSync(CONFIG_PATH, 'utf-8')) as Partial<AppConfig>;
    return withDefaults(parsed);
  } catch {
    return withDefaults(null);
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
