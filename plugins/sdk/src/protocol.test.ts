import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PLUGIN_PROTOCOL_VERSION,
  THEME_TOKEN_NAMES,
  createEnvelope,
  isHostContext,
  parseEnvelope,
  pickTokens,
} from './protocol';

test('createEnvelope 写入版本与标记', () => {
  const envelope = createEnvelope('ready');
  assert.equal(envelope.__tunehub, true);
  assert.equal(envelope.v, PLUGIN_PROTOCOL_VERSION);
  assert.equal(envelope.type, 'ready');
  assert.equal(envelope.payload, undefined);
});

test('parseEnvelope 拒绝缺字段、错版本、未知类型', () => {
  assert.equal(parseEnvelope(null), null);
  assert.equal(parseEnvelope({}), null);
  assert.equal(parseEnvelope({ __tunehub: true, v: 2, type: 'ready' }), null);
  assert.equal(parseEnvelope({ __tunehub: true, v: 1, type: 'unknown' }), null);
  assert.ok(parseEnvelope({ __tunehub: true, v: 1, type: 'theme', payload: {} }));
});

test('isHostContext 校验主题、token 与插件身份', () => {
  const base = { theme: 'dark', tokens: { bg: '#000' }, plugin: { id: 'demo', version: '1.0.0' } };
  assert.equal(isHostContext(base), true);
  assert.equal(isHostContext({ ...base, theme: 'blue' }), false);
  assert.equal(isHostContext({ ...base, tokens: null }), false);
  assert.equal(isHostContext({ ...base, plugin: { id: 'demo' } }), false);
});

test('pickTokens 只保留白名单里的非空字符串', () => {
  const tokens = pickTokens({
    bg: '#111',
    text: '  #eee  ',
    accent: '',
    'z-modal': '70',
    '--bg': '#000',
    spacing: 12,
  });
  assert.deepEqual(tokens, { bg: '#111', text: '#eee' });
});

test('token 名单没有重复项', () => {
  assert.equal(new Set(THEME_TOKEN_NAMES).size, THEME_TOKEN_NAMES.length);
});
