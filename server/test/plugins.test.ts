import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import { registerPlugins } from '../src/plugins/host.js';

function writePlugin(root: string, id: string, manifest: Record<string, unknown>, files: Record<string, string> = {}) {
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest), 'utf-8');
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content, 'utf-8');
  }
}

test('发现插件、挂载路由和 UI，并支持即时启停', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'tunehub-plugins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const pluginsDir = join(root, 'plugins');
  const dataRoot = join(root, 'data');
  writePlugin(
    pluginsDir,
    'demo',
    {
      id: 'demo',
      name: '演示插件',
      version: '1.2.3',
      description: '测试用',
      icon: 'ph:test-tube',
      nav: { label: '演示' },
      server: 'server.mjs',
      ui: 'ui',
    },
    {
      'server.mjs': `export function register(app, ctx) {
        app.get('/ping', async () => ({ id: ctx.id, ok: true }));
      }`,
      'ui/index.html': '<!doctype html><title>demo</title>',
    },
  );

  const app = Fastify();
  const registry = await registerPlugins(app, { pluginsDir, dataRoot });
  t.after(() => app.close());

  const list = await app.inject({ url: '/api/plugins' });
  assert.equal(list.statusCode, 200);
  const body = list.json() as { items: Array<Record<string, unknown>> };
  assert.equal(body.items.length, 1);
  assert.deepEqual(
    { id: body.items[0]?.id, name: body.items[0]?.name, enabled: body.items[0]?.enabled, nav: body.items[0]?.navLabel },
    { id: 'demo', name: '演示插件', enabled: true, nav: '演示' },
  );
  assert.ok(body.items[0]?.uiUrl);
  assert.ok(body.items[0]?.dataDir);

  const ping = await app.inject({ url: '/api/plugins/demo/ping' });
  assert.equal(ping.statusCode, 200);
  assert.deepEqual(ping.json(), { id: 'demo', ok: true });

  const ui = await app.inject({ url: '/plugin-ui/demo/' });
  assert.equal(ui.statusCode, 200);
  assert.match(ui.body, /<title>demo<\/title>/);

  const disable = await app.inject({
    method: 'PATCH',
    url: '/api/plugins/demo',
    payload: { enabled: false },
  });
  assert.equal(disable.statusCode, 200);
  assert.equal((disable.json() as { item: { enabled: boolean } }).item.enabled, false);
  assert.equal(registry.isEnabled('demo'), false);

  assert.equal((await app.inject({ url: '/api/plugins/demo/ping' })).statusCode, 404);
  assert.equal((await app.inject({ url: '/plugin-ui/demo/' })).statusCode, 404);

  const enable = await app.inject({
    method: 'PATCH',
    url: '/api/plugins/demo',
    payload: { enabled: true },
  });
  assert.equal(enable.statusCode, 200);
  assert.equal((await app.inject({ url: '/api/plugins/demo/ping' })).statusCode, 200);
  assert.equal((await app.inject({ url: '/plugin-ui/demo/' })).statusCode, 200);
});

test('坏清单、目录名不一致与越界路径都不会拖垮加载', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'tunehub-plugins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const pluginsDir = join(root, 'plugins');
  const dataRoot = join(root, 'data');
  mkdirSync(pluginsDir, { recursive: true });
  writeFileSync(join(pluginsDir, 'broken.json'), 'not a dir', 'utf-8');
  mkdirSync(join(pluginsDir, 'bad-json'));
  writeFileSync(join(pluginsDir, 'bad-json', 'plugin.json'), '{ nope', 'utf-8');
  writePlugin(pluginsDir, 'wrong-id', { id: 'other', name: 'x' });
  writePlugin(pluginsDir, 'escape', { id: 'escape', name: 'x', ui: '../outside' });

  const app = Fastify();
  const registry = await registerPlugins(app, { pluginsDir, dataRoot });
  t.after(() => app.close());

  // 坏 JSON 与目录名不一致直接跳过；越界 UI 保留条目但标记错误，方便设置页提示。
  assert.deepEqual(
    registry.list().map((item) => ({ id: item.id, error: item.error, uiUrl: item.uiUrl })),
    [{ id: 'escape', error: 'ui 路径越界', uiUrl: null }],
  );
  assert.equal((await app.inject({ url: '/api/plugins' })).json<{ items: unknown[] }>().items.length, 1);
});
