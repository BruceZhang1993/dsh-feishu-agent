import assert from 'node:assert/strict';
import test from 'node:test';

import { CardController } from '../lib/card/renderer.js';

test('finish writes the last state before sealing, even mid-throttle', async () => {
  const writes = [];
  const controller = new CardController({
    write: async (card) => {
      writes.push(card);
    },
    // A long interval proves the final write does not wait for the window.
    intervalMs: () => 60_000,
  });
  controller.schedule({ n: 1 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  const beforeFinish = writes.length;
  await controller.finish({ n: 2, final: true });
  assert.equal(writes.at(-1).final, true, 'the finishing card must be written');
  assert.ok(writes.length > beforeFinish);
  // Sealed: nothing else may be written afterwards.
  controller.schedule({ n: 3 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(writes.at(-1).final, true);
});

test('finish on an idle controller writes exactly once', async () => {
  const writes = [];
  const controller = new CardController({
    write: async (card) => writes.push(card),
    intervalMs: () => 5,
  });
  await controller.finish({ done: true });
  assert.deepEqual(writes, [{ done: true }]);
});

test('finish with no pending state and no argument writes nothing', async () => {
  const writes = [];
  const controller = new CardController({
    write: async (card) => writes.push(card),
    intervalMs: () => 5,
  });
  await controller.finish();
  assert.equal(writes.length, 0);
});

test('a failing final write is reported, not thrown at the caller', async () => {
  const errors = [];
  const controller = new CardController({
    write: async () => {
      throw new Error('card entity expired');
    },
    onError: (error) => errors.push(error.message),
    intervalMs: () => 5,
  });
  await controller.finish({ done: true });
  assert.deepEqual(errors, ['card entity expired']);
});
