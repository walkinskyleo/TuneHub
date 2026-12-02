import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/**
 * 插件系统：只做「发现 + 隔离 + 托管」，不把插件业务代码写进核心。
 *
 * 约定：
 * - plugins/<id>/plugin.json 是唯一入口清单，id 必须和目录名一致；
 * - 插件可以不带服务端代码（没有 server 字段），也可以不带 UI（没有 ui 字段）；
 * - 插件失效只影响自己：清单损坏/入口加载失败都记录在 error 里，主服务照常启动；
 * - 插件数据只写 DATA_ROOT/plugin-data/<id>/，不碰主库和音频目录；
 * - 停用状态存 DATA_ROOT/plugins.json，请求时按状态门控，改完即时生效。
 */

const ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

export interface PluginInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string | null;
  navLabel: string | null;
  uiUrl: string | null;
  enabled: boolean;
  error: string | null;
  dataDir: string;
}

export interface PluginContext {
  id: string;
  dataDir: string;
  log: (message: string) => void;
}

type PluginServer = (app: FastifyInstance, ctx: PluginContext) => void | Promise<void>;

export interface PluginRegistry {
  list(): PluginInfo[];
  isEnabled(id: string): boolean;
  setEnabled(id: string, enabled: boolean): PluginInfo;
}

interface PluginManifest {
  id?: unknown;
  name?: unknown;
  version?: unknown;
  description?: unknown;
  icon?: unknown;
  nav?: unknown;
  server?: unknown;
  ui?: unknown;
}

interface LoadOptions {
  pluginsDir: string;
  dataRoot: string;
}

/** 只认 plugins.json 里的 disabled 列表；文件损坏就当没有停用项，不让插件系统拖垮启动。 */
function readDisabled(file: string): Set<string> {
  try {
    if (!existsSync(file)) return new Set();
    const raw = JSON.parse(readFileSync(file, 'utf-8')) as { disabled?: unknown };
    const list = Array.isArray(raw.disabled) ? raw.disabled : [];
    return new Set(list.filter((v): v is string => typeof v === 'string' && ID_RE.test(v)));
  } catch {
    return new Set();
  }
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

/** target 是否在 root 之内（含 root 本身）；用于挡住 ../ 和符号链接逃逸。 */
function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function registerPlugins(app: FastifyInstance, opts: LoadOptions): Promise<PluginRegistry> {
  const pluginsDir = resolve(opts.pluginsDir);
  const dataRoot = resolve(opts.dataRoot);
  const statePath = join(dataRoot, 'plugins.json');
  const disabled = readDisabled(statePath);
  const infos: PluginInfo[] = [];
  const byId = new Map<string, PluginInfo>();

  const isEnabled = (id: string) => !disabled.has(id);
  const list = () => infos.map((info) => ({ ...info, enabled: isEnabled(info.id) }));

  function writeState() {
    try {
      mkdirSync(dirname(statePath), { recursive: true });
      writeFileSync(statePath, JSON.stringify({ disabled: [...disabled].sort() }, null, 2), 'utf-8');
    } catch (e) {
      console.warn('[plugins] 停用状态写入失败（本次运行仍然生效）:', errorMessage(e));
    }
  }

  function setEnabled(id: string, enabled: boolean): PluginInfo {
    const info = byId.get(id);
    if (!info) throw new Error('plugin not found');
    if (enabled) disabled.delete(id);
    else disabled.add(id);
    writeState();
    return { ...info, enabled: isEnabled(id) };
  }

  // 插件列表与启停接口始终可用：即使一个插件都没装，设置页也能拿到空列表。
  app.get('/api/plugins', async () => ({ items: list() }));

  app.patch('/api/plugins/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const body = (req.body ?? {}) as { enabled?: unknown };
    if (typeof body.enabled !== 'boolean') {
      return reply.code(400).send({ error: 'enabled must be a boolean' });
    }
    try {
      return { item: setEnabled(id, body.enabled) };
    } catch {
      return reply.code(404).send({ error: 'plugin not found' });
    }
  });

  if (!existsSync(pluginsDir)) return { list, isEnabled, setEnabled };

  let rootReal: string;
  try {
    rootReal = realpathSync(pluginsDir);
  } catch {
    return { list, isEnabled, setEnabled };
  }

  const entries = readdirSync(pluginsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (!ID_RE.test(entry.name)) continue;
    const id = entry.name;
    let dir: string;
    try {
      dir = realpathSync(join(pluginsDir, id));
      if (!within(rootReal, dir)) {
        console.warn(`[plugins] 跳过 ${id}：目录不在插件目录内`);
        continue;
      }
    } catch {
      continue;
    }

    const manifestPath = join(dir, 'plugin.json');
    if (!existsSync(manifestPath)) continue;
    let manifest: PluginManifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as PluginManifest;
    } catch (e) {
      console.warn(`[plugins] 跳过 ${id}：plugin.json 不是合法 JSON（${errorMessage(e)}）`);
      continue;
    }
    if (text(manifest.id) !== id) {
      console.warn(`[plugins] 跳过 ${id}：清单 id 与目录名不一致`);
      continue;
    }

    const dataDir = join(dataRoot, 'plugin-data', id);
    try {
      mkdirSync(dataDir, { recursive: true });
    } catch (e) {
      console.warn(`[plugins] ${id} 数据目录创建失败:`, errorMessage(e));
    }

    const nav = (manifest.nav ?? {}) as { label?: unknown };
    const info: PluginInfo = {
      id,
      name: text(manifest.name, id) || id,
      version: text(manifest.version, '0.0.0') || '0.0.0',
      description: text(manifest.description),
      icon: text(manifest.icon) || null,
      navLabel: text(nav.label) || text(manifest.name, id) || id,
      uiUrl: null,
      enabled: isEnabled(id),
      error: null,
      dataDir,
    };
    infos.push(info);
    byId.set(id, info);

    const gate = async (_req: FastifyRequest, reply: FastifyReply) => {
      if (isEnabled(id)) return;
      return reply.code(404).send({ error: 'plugin disabled' });
    };

    // UI：独立静态目录，挂 /plugin-ui/<id>/；停用时不再对外提供。
    const uiRel = text(manifest.ui);
    if (uiRel) {
      const uiDir = resolve(dir, uiRel);
      if (!within(dir, uiDir)) {
        info.error = 'ui 路径越界';
      } else if (!existsSync(join(uiDir, 'index.html'))) {
        info.error = `ui 目录缺少 index.html：${uiRel}`;
      } else {
        try {
          await app.register(async (scope) => {
            scope.addHook('onRequest', gate);
            await scope.register(fastifyStatic, {
              root: uiDir,
              prefix: `/plugin-ui/${id}/`,
              decorateReply: false,
              cacheControl: false,
            });
          });
          info.uiUrl = `/plugin-ui/${id}/`;
        } catch (e) {
          info.error = `UI 托管失败：${errorMessage(e)}`;
        }
      }
    }

    // 服务端：可选，入口导出一个 register(app, ctx)（或 default），路由统一挂在 /api/plugins/<id> 下。
    const serverRel = text(manifest.server);
    if (serverRel) {
      const serverFile = resolve(dir, serverRel);
      if (!within(dir, serverFile) || !existsSync(serverFile)) {
        info.error = `服务端入口不存在：${serverRel}`;
      } else {
        try {
          const mod = (await import(pathToFileURL(serverFile).href)) as { register?: unknown; default?: unknown };
          const fn = (typeof mod.register === 'function' ? mod.register : mod.default) as PluginServer | undefined;
          if (typeof fn !== 'function') throw new Error('服务端入口必须导出 register(app, ctx)');
          await app.register(
            async (scope) => {
              scope.addHook('onRequest', gate);
              await fn(scope, { id, dataDir, log: (message) => console.log(`[plugin:${id}] ${message}`) });
            },
            { prefix: `/api/plugins/${id}` },
          );
        } catch (e) {
          info.error = `服务端加载失败：${errorMessage(e)}`;
          console.warn(`[plugins] ${id} 服务端加载失败（插件已标记为不可用）:`, errorMessage(e));
        }
      }
    }
  }

  return { list, isEnabled, setEnabled };
}
