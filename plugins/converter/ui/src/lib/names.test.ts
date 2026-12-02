import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeBaseName } from './names';

test('去掉扩展名和末尾的孤立点', () => {
  assert.equal(safeBaseName('demo1..mp3'), 'demo1');
  assert.equal(safeBaseName('song.wav'), 'song');
  assert.equal(safeBaseName('  take 01 .flac '), 'take 01');
});

test('替换路径与非法字符', () => {
  assert.equal(safeBaseName('a/b:c*?.wav'), 'a_b_c__');
  assert.equal(safeBaseName('live@2026 #1.m4a'), 'live@2026 #1');
});

test('空名与超长名', () => {
  assert.equal(safeBaseName(''), 'audio');
  assert.equal(safeBaseName('...mp3'), 'audio');
  assert.equal(safeBaseName('x'.repeat(300) + '.mp3').length, 120);
});
