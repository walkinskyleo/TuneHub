import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampSettings, codecFor, formatById, formatHasBitrate } from './formats';

test('formatById 回退到 MP3', () => {
  assert.equal(formatById('mp3').ext, 'mp3');
  // @ts-expect-error 故意传入不存在的 id
  assert.equal(formatById('nope').id, 'mp3');
});

test('clampSettings 修正不支持的码率/采样率/声道', () => {
  const settings = clampSettings({
    format: 'ogg',
    bitrateKbps: 320,
    sampleRate: 44100,
    channels: 3 as 0 | 1 | 2,
    wavDepth: 16,
  });
  assert.equal(settings.format, 'ogg');
  assert.equal(settings.bitrateKbps, 64);
  assert.equal(settings.sampleRate, 48000);
  assert.equal(settings.channels, 0);
});

test('clampSettings 保留合法参数', () => {
  const settings = clampSettings({ format: 'mp3', bitrateKbps: 320, sampleRate: 0, channels: 2, wavDepth: 16 });
  assert.deepEqual(settings, { format: 'mp3', bitrateKbps: 320, sampleRate: 0, channels: 2, wavDepth: 16 });
});

test('WAV 位深映射到 PCM 编码', () => {
  const wav = formatById('wav');
  assert.equal(codecFor(wav, 16), 'pcm-s16');
  assert.equal(codecFor(wav, 24), 'pcm-s24');
  assert.equal(codecFor(formatById('flac'), 24), 'flac');
});

test('无损格式没有码率选项', () => {
  assert.equal(formatHasBitrate(formatById('mp3')), true);
  assert.equal(formatHasBitrate(formatById('m4a')), true);
  assert.equal(formatHasBitrate(formatById('flac')), false);
  assert.equal(formatHasBitrate(formatById('wav')), false);
});
