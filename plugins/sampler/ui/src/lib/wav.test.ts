import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeWav16 } from './wav';

async function bytesOf(blob: Blob): Promise<DataView> {
  return new DataView(await blob.arrayBuffer());
}

test('encodeWav16 写出标准 44 字节头', async () => {
  const blob = encodeWav16({
    sampleRate: 44100,
    length: 2,
    numberOfChannels: 1,
    getChannelData: () => Float32Array.from([0, 0.5]),
  });
  const view = await bytesOf(blob);
  const text = (offset: number, length: number) =>
    String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(offset + i)));

  assert.equal(blob.type, 'audio/wav');
  assert.equal(view.byteLength, 48);
  assert.equal(text(0, 4), 'RIFF');
  assert.equal(view.getUint32(4, true), 40);
  assert.equal(text(8, 4), 'WAVE');
  assert.equal(text(12, 4), 'fmt ');
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint32(28, true), 88200);
  assert.equal(view.getUint16(32, true), 2);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(text(36, 4), 'data');
  assert.equal(view.getUint32(40, true), 4);
});

test('encodeWav16 量化并饱和到 16-bit', async () => {
  const view = await bytesOf(
    encodeWav16({
      sampleRate: 8,
      length: 4,
      numberOfChannels: 1,
      getChannelData: () => Float32Array.from([0.5, -0.5, 1.2, -1.2]),
    }),
  );
  assert.equal(view.getInt16(44, true), 0x4000);
  assert.equal(view.getInt16(46, true), -0x4000);
  assert.equal(view.getInt16(48, true), 0x7fff);
  assert.equal(view.getInt16(50, true), -0x8000);
});

test('encodeWav16 立体声按帧交织', async () => {
  const view = await bytesOf(
    encodeWav16({
      sampleRate: 8,
      length: 2,
      numberOfChannels: 2,
      getChannelData: (channel) => Float32Array.from(channel === 0 ? [0.25, 0.5] : [-0.25, -0.5]),
    }),
  );
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(28, true), 32);
  assert.equal(view.getUint32(40, true), 8);
  assert.equal(view.getInt16(44, true), 0x2000);
  assert.equal(view.getInt16(46, true), -0x2000);
  assert.equal(view.getInt16(48, true), 0x4000);
  assert.equal(view.getInt16(50, true), -0x4000);
});
