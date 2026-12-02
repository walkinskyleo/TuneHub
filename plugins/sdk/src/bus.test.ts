import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { clearMessageBus, emitMessage, offMessage, onMessage, onceMessage } from './bus';

beforeEach(() => clearMessageBus());

test('onMessage 收到 emit 的 payload', () => {
  let received: unknown;
  const dispose = onMessage<{ value: number }>('demo', (payload) => {
    received = payload;
  });
  emitMessage('demo', { value: 42 });
  assert.deepEqual(received, { value: 42 });
  dispose();
  emitMessage('demo', { value: 1 });
  assert.deepEqual(received, { value: 42 });
});

test('onceMessage 只触发一次', () => {
  let count = 0;
  onceMessage('demo', () => {
    count += 1;
  });
  emitMessage('demo');
  emitMessage('demo');
  assert.equal(count, 1);
});

test('offMessage 不传 handler 时清空事件', () => {
  let count = 0;
  onMessage('demo', () => {
    count += 1;
  });
  onMessage('other', () => {
    count += 100;
  });
  offMessage('demo');
  emitMessage('demo');
  emitMessage('other');
  assert.equal(count, 100);
});

test('一个 handler 抛错不影响其他 handler', () => {
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => errors.push(args);
  try {
    let called = false;
    onMessage('demo', () => {
      throw new Error('boom');
    });
    onMessage('demo', () => {
      called = true;
    });
    emitMessage('demo');
    assert.equal(called, true);
    assert.equal(errors.length, 1);
  } finally {
    console.error = original;
  }
});
