import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLBACK_TOKENS, initialTheme } from './theme';
import { THEME_TOKEN_NAMES } from './protocol';

test('浅色/深色兜底 token 覆盖全部白名单', () => {
  for (const name of THEME_TOKEN_NAMES) {
    assert.ok(FALLBACK_TOKENS.dark[name], `dark 缺少 ${name}`);
    assert.ok(FALLBACK_TOKENS.light[name], `light 缺少 ${name}`);
  }
});

test('没有 window 时 initialTheme 回退深色', () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(initialTheme(), 'dark');
});
