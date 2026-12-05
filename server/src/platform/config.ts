import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
// server/src/core -> server/src -> server -> workspace root
export const WORKSPACE_ROOT = resolve(__dirname, '..', '..', '..');

/**
 * 运行时代码目录（WORKSPACE_ROOT）和用户数据目录分开：
 * - 开发/源码运行：数据仍在仓库根目录；
 * - 绿色便携版：桌面壳把 TUNEHUB_HOME 指向 exe 旁的 TuneHubData，
 *   这样整包移动/升级时数据不会跟着 resources/app 走丢。
 */
const portableHome = process.env.TUNEHUB_HOME?.trim();
export const DATA_ROOT = portableHome ? resolve(portableHome) : WORKSPACE_ROOT;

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
 * 不在这里的：资料库（真相源是 folders 表的 root 标记）、作品的艺人/状态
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

/** 绿色模式把数据库直接放在 TuneHubData 根目录，不再套一层隐藏的 .data。 */
const DEFAULT_DB_PATH = portableHome ? 'tunehub.db' : '.data/tunehub.db';

const DEFAULT_CONFIG: AppConfig = {
  port: 8787,
  dbPath: DEFAULT_DB_PATH,
  startup: DEFAULT_STARTUP,
};

/** 改名前（MusicianManager / 曲匣）用过的库文件名，升级时整体搬到新名字下。 */
const LEGACY_DB_PATH = '.data/musicianmanager.db';
const LEGACY_DB_FILE = resolve(DATA_ROOT, LEGACY_DB_PATH);
/** WAL 模式下库文件带 -wal / -shm 两个伙伴，搬家时三个要一起走。
 *  顺序是「先搬日志、最后搬主库」：中途断电也只会剩下「主库还是旧名、日志已到新名」，
 *  下次启动能接着搬完；反过来先搬主库，新库找不到旧 WAL，会静默丢掉还没落盘的索引。 */
const DB_SUFFIXES = ['-wal', '-shm', ''];

const CONFIG_PATH = resolve(DATA_ROOT, 'config.json');

/** 只认已知键：旧版本遗留的 roots / classification 在写回时自然消失。 */
function normalize(parsed: Partial<AppConfig> | null): AppConfig {
  const port = Number(parsed?.port);
  const raw = typeof parsed?.dbPath === 'string' ? parsed.dbPath.trim().replace(/\\/g, '/') : '';
  // 旧默认值直接升级成新文件名，否则搬家逻辑还得在两处各放一份
  const dbPath = raw === LEGACY_DB_PATH ? DEFAULT_DB_PATH : raw;
  return {
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_CONFIG.port,
    dbPath: dbPath || DEFAULT_CONFIG.dbPath,
    startup: { ...DEFAULT_STARTUP, ...(parsed?.startup ?? {}) },
  };
}

export function loadConfig(): AppConfig {
  if (!existsSync(CONFIG_PATH)) {
    const cfg = normalize(null);
    try {
      saveConfig(cfg);
    } catch (e) {
      // 只读目录/临时权限问题不应该让整个服务起不来；数据库写入会另行报错。
      console.warn('[config] 默认配置写入失败（不影响本次启动）:', e);
    }
    return cfg;
  }
  try {
    const raw = readFileSync(CONFIG_PATH, 'utf-8');
    const cfg = normalize(JSON.parse(raw) as Partial<AppConfig>);
    // 内容与规整结果不一致就写回：过期键（roots/classification）在这一步被丢掉。
    // 写回失败只提示，不影响本次使用已有配置（例如绿色版目录只读/被杀软锁定）。
    if (JSON.stringify(cfg, null, 2) !== raw) {
      try {
        saveConfig(cfg);
      } catch (e) {
        console.warn('[config] 配置写回失败（继续使用现有配置）:', e);
      }
    }
    return cfg;
  } catch {
    // 文件损坏时不要覆盖用户的东西，只在内存里用默认值
    return normalize(null);
  }
}

export function saveConfig(cfg: AppConfig): void {
  mkdirSync(dirname(CONFIG_PATH), { recursive: true });
  // 先写临时文件再原子替换：断电/杀进程时不会留下半截 JSON 把下次启动搞坏
  const tmp = `${CONFIG_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf-8');
  renameSync(tmp, CONFIG_PATH);
}

export function resolveDbPath(dbPath: string): string {
  const p = resolve(DATA_ROOT, dbPath);
  mkdirSync(dirname(p), { recursive: true });
  migrateLegacyDbFile(p);
  return p;
}

/**
 * 把改名前的库文件搬到目标路径（只搬一次，目标已存在就不动）。
 *
 * 用户手改的作品字段存在 works.overrides 里，库文件一丢就得重新标注；
 * 而 -wal 里可能还压着没落盘的数据，所以三个文件必须作为一组 rename。
 */
function migrateLegacyDbFile(target: string): void {
  if (target === LEGACY_DB_FILE || existsSync(target) || !existsSync(LEGACY_DB_FILE)) return;
  for (const suffix of DB_SUFFIXES) {
    if (existsSync(LEGACY_DB_FILE + suffix)) renameSync(LEGACY_DB_FILE + suffix, target + suffix);
  }
  console.log(`[config] 数据库已改名：${LEGACY_DB_PATH} → ${relative(DATA_ROOT, target)}`);
}
