import assert from 'node:assert/strict';
import test from 'node:test';

import { createInboundGate } from '../lib/inbound-gate.js';

const at = (iso) => Date.parse(iso);
const msg = (id, iso) => ({ messageId: id, createTime: at(iso) });

test('a message created before the connection floor is history, not input', () => {
  const gate = createInboundGate({ graceMs: 60_000, now: () => at('2026-11-26T13:00:00Z') });
  // The socket came up at 13:00:00; the message was sent while the bot was off.
  gate.reset(at('2026-11-26T13:00:00Z'));
  assert.equal(gate.accept(msg('om_old', '2026-11-25T17:14:10Z')), false);
  // A message sent seconds before the socket opened is ordinary latency.
  assert.equal(gate.accept(msg('om_edge', '2026-11-26T12:59:30Z')), true);
  assert.equal(gate.accept(msg('om_new', '2026-11-26T13:00:05Z')), true);
});

test('the same message id is accepted once across redeliveries', () => {
  const gate = createInboundGate({ now: () => at('2026-11-26T13:00:00Z') });
  gate.reset(at('2026-11-26T12:00:00Z'));
  assert.equal(gate.accept(msg('om_same', '2026-11-26T12:30:00Z')), true);
  assert.equal(gate.accept(msg('om_same', '2026-11-26T12:30:00Z')), false);
});

test('a fresh connection window forgets the previous dedupe set', () => {
  let clock = at('2026-11-26T12:00:00Z');
  const gate = createInboundGate({ graceMs: 0, now: () => clock });
  gate.reset(clock);
  assert.equal(gate.accept(msg('om_a', '2026-11-26T12:00:01Z')), true);
  clock = at('2026-11-26T14:00:00Z');
  gate.reset(clock);
  assert.equal(gate.floor(), clock);
  // Same id after the bot was switched back on is a new turn, not a
  // redelivery of the earlier window.
  assert.equal(gate.accept({ messageId: 'om_a', createTime: at('2026-11-26T14:00:01Z') }), true);
});

test('the remembered id set stays bounded', () => {
  const gate = createInboundGate({ limit: 2, graceMs: 0, now: () => at('2026-11-26T13:00:00Z') });
  gate.reset(at('2026-11-26T12:00:00Z'));
  assert.equal(gate.accept(msg('om_1', '2026-11-26T12:30:00Z')), true);
  assert.equal(gate.accept(msg('om_2', '2026-11-26T12:31:00Z')), true);
  assert.equal(gate.accept(msg('om_3', '2026-11-26T12:32:00Z')), true);
  // om_1 was evicted, so its redelivery is no longer suppressed — that is the
  // documented cost of a bounded window, not a correctness claim.
  assert.equal(gate.accept(msg('om_1', '2026-11-26T12:30:00Z')), true);
  assert.equal(gate.accept(msg('om_3', '2026-11-26T12:32:00Z')), false);
});

test('an event without a usable create time is not dropped as stale', () => {
  const gate = createInboundGate({ graceMs: 0, now: () => 0 });
  gate.reset(at('2026-11-26T13:00:00Z'));
  assert.equal(gate.accept({ messageId: 'om_unknown' }), true);
});
