import assert from 'node:assert/strict';
import test from 'node:test';
import { clampRange, peakLevel, trimBuffer, type PcmSource } from './trim';

function source(samples: number[][], sampleRate = 10): PcmSource {
  return {
    sampleRate,
    length: samples[0]?.length ?? 0,
    numberOfChannels: samples.length,
    getChannelData: (channel) => Float32Array.from(samples[channel] ?? []),
  };
}

test('clampRange 归一化并限制在时长内', () => {
  assert.deepEqual(clampRange(2, 5, 10), { start: 2, end: 5 });
  assert.deepEqual(clampRange(5, 2, 10), { start: 2, end: 5 });
  assert.deepEqual(clampRange(-3, 30, 10), { start: 0, end: 10 });
  assert.deepEqual(clampRange(Number.NaN, 4, 10), { start: 0, end: 4 });
  assert.deepEqual(clampRange(2, 4, Number.NaN), { start: 0, end: 0 });
});

test('trimBuffer 按采样复制选中区间', () => {
  const audio = source([
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
  ]);
  const cut = trimBuffer(audio, { start: 0.2, end: 0.6 });
  assert.equal(cut.length, 4);
  assert.equal(cut.numberOfChannels, 2);
  assert.deepEqual([...cut.getChannelData(0)], [2, 3, 4, 5]);
  assert.deepEqual([...cut.getChannelData(1)], [12, 13, 14, 15]);
});

test('trimBuffer 越界与空区间安全', () => {
  const audio = source([[1, 2, 3, 4]]);
  const cut = trimBuffer(audio, { start: -5, end: 99 });
  assert.equal(cut.length, 4);
  assert.deepEqual([...cut.getChannelData(0)], [1, 2, 3, 4]);

  const empty = trimBuffer(audio, { start: 0.3, end: 0.3 });
  assert.equal(empty.length, 0);
  assert.deepEqual([...empty.getChannelData(0)], []);
});

test('trimBuffer 只保留前两个声道', () => {
  const audio = source([[1], [2], [3]]);
  const cut = trimBuffer(audio, { start: 0, end: 0.1 });
  assert.equal(cut.numberOfChannels, 2);
});

test('peakLevel 读取区间峰值', () => {
  const audio = source([
    [0, 0, 0.5, -0.25, 0],
    [0, 0, 0, 0, 0],
  ]);
  assert.equal(peakLevel(audio), 0.5);
  assert.equal(peakLevel(audio, { start: 0, end: 0.2 }), 0);
  assert.equal(peakLevel(audio, { start: 0.2, end: 0.3 }), 0.5);
});
