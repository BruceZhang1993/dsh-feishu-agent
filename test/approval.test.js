import assert from 'node:assert/strict';
import test from 'node:test';

import { ApprovalBridge } from '../lib/approval/bridge.js';

/** Minimal event bus standing in for a Cordis context. */
function fakeCtx() {
  const listeners = new Map();
  const registrations = [];
  return {
    registrations,
    on(name, handler, options) {
      registrations.push({ name, options });
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(handler);
      return () => listeners.get(name)?.delete(handler);
    },
    emit(name, ...args) {
      for (const handler of listeners.get(name) ?? []) handler(...args);
    },
    has(name) {
      return (listeners.get(name)?.size ?? 0) > 0;
    },
  };
}

/** Build a bridge over one registry entry. */
function makeBridge({ interaction = {}, send } = {}) {
  const config = {
    interaction: Object.fromEntries(
      Object.entries({
        forwardApprovals: true,
        forwardQuestions: true,
        answerTimeoutSec: 1,
        ...interaction,
      }).map(([key, value]) => [key, { get: () => value }]),
    ),
  };
  const registry = {
    list: () => [{ key: 'p2p:ou_a', sessionId: 'session-1', chatId: 'oc_1' }],
  };
  const warnings = [];
  const ctx = fakeCtx();
  const bridge = new ApprovalBridge({
    ctx,
    config,
    registry,
    send: send ?? (async () => {}),
    log: () => {},
    warn: (message) => warnings.push(message),
  });
  return { bridge, ctx, warnings };
}

test('an approval for a session this plugin does not own is delegated, never claimed', async () => {
  const { bridge } = makeBridge();
  let delegated = 0;
  const outcome = await bridge.onApproval(
    { agent: { id: 'session-other' }, toolName: 'bash' },
    async () => {
      delegated += 1;
      return 'rejected';
    },
  );
  assert.equal(delegated, 1);
  assert.equal(outcome, 'rejected');
});

test('an owned approval is claimed and answered by the first button', async () => {
  const sent = [];
  const { bridge } = makeBridge({ send: async (chatId, card) => sent.push({ chatId, card }) });
  let delegated = 0;
  const pending = bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash', reason: '要写文件' }, async () => {
    delegated += 1;
    return 'rejected';
  });
  // Wait for the card to be posted and the pending slot to exist.
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, 'oc_1');
  assert.match(JSON.stringify(sent[0].card), /bash/);

  const id = [...bridge.pending.keys()][0];
  await bridge.handleCallback({ action: 'approve', id, chatId: 'oc_1' });
  assert.equal(await pending, 'allowed-once');
  assert.equal(delegated, 0);
});

test('a rejection answers rejected', async () => {
  const { bridge } = makeBridge();
  const pending = bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash' }, async () => 'unavailable');
  await new Promise((resolve) => setTimeout(resolve, 10));
  const id = [...bridge.pending.keys()][0];
  await bridge.handleCallback({ action: 'reject', id, chatId: 'oc_1' });
  assert.equal(await pending, 'rejected');
});

test('an unanswered approval times out fail-closed', async () => {
  const { bridge } = makeBridge({ interaction: { answerTimeoutSec: 0.05 } });
  const outcome = await bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash' }, async () => 'rejected');
  assert.equal(outcome, 'unavailable');
});

test('aborting the request settles it instead of leaking the waiter', async () => {
  const { bridge } = makeBridge({ interaction: { answerTimeoutSec: 30 } });
  const controller = new AbortController();
  const pending = bridge.onApproval(
    { agent: { id: 'session-1' }, toolName: 'bash', signal: controller.signal },
    async () => 'rejected',
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  controller.abort();
  assert.equal(await pending, 'unavailable');
  assert.equal(bridge.pending.size, 0);
});

test('a button press from a different chat is refused', async () => {
  const { bridge } = makeBridge({ interaction: { answerTimeoutSec: 0.05 } });
  const pending = bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash' }, async () => 'rejected');
  await new Promise((resolve) => setTimeout(resolve, 10));
  const id = [...bridge.pending.keys()][0];
  await bridge.handleCallback({ action: 'approve', id, chatId: 'oc_evil' });
  // The valid-chat rule wins, so the request stays pending until it times out.
  assert.equal(await pending, 'unavailable');
});

test('a question posts options and answers with the chosen label', async () => {
  const sent = [];
  const { bridge } = makeBridge({ send: async (chatId, card) => sent.push({ chatId, card }) });
  const pending = bridge.onQuestion(
    {
      agent: { id: 'session-1' },
      questions: [{ id: 'q1', question: '要查哪个环境？', options: [{ label: '生产' }, { label: '测试' }] }],
    },
    async () => {
      throw new Error('should not delegate');
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(sent.length, 1);
  const card = JSON.stringify(sent[0].card);
  assert.match(card, /要查哪个环境/);
  assert.match(card, /生产/);

  const key = [...bridge.pending.keys()][0];
  await bridge.handleCallback({ action: 'option', id: key, answer: '生产', chatId: 'oc_1' });
  const answer = await pending;
  assert.deepEqual(answer.answers, [{ id: 'q1', selected: ['生产'] }]);
});

test('both waterfalls are prepended so a request reaches this plugin before the Web bridge', () => {
  const { bridge, ctx } = makeBridge();
  bridge.mount();
  for (const name of ['approval/request', 'user-questions/request']) {
    const registration = ctx.registrations.find((entry) => entry.name === name);
    assert.equal(registration?.options?.prepend, true, `${name} must be prepended`);
  }
});

test('a batch registers every question before waiting, and answers may arrive out of order', async () => {
  const sent = [];
  const { bridge } = makeBridge({ send: async (chatId, card) => sent.push({ chatId, card }) });
  const pending = bridge.onQuestion(
    {
      agent: { id: 'session-1' },
      questions: [
        { id: 'q1', question: 'A?', options: [{ label: 'A1' }] },
        { id: 'q2', question: 'B?', options: [{ label: 'B1' }] },
      ],
    },
    async () => {
      throw new Error('should not delegate');
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  const keys = [...bridge.pending.keys()];
  assert.equal(keys.length, 2, 'both slots exist before the first answer');
  await bridge.handleCallback({ action: 'option', id: keys[1], answer: 'B1', chatId: 'oc_1' });
  await bridge.handleCallback({ action: 'option', id: keys[0], answer: 'A1', chatId: 'oc_1' });
  assert.deepEqual((await pending).answers, [
    { id: 'q1', selected: ['A1'] },
    { id: 'q2', selected: ['B1'] },
  ]);
});

test('a typed reply answers the oldest waiting question as free text', async () => {
  const { bridge } = makeBridge();
  const pending = bridge.onQuestion(
    { agent: { id: 'session-1' }, questions: [{ id: 'q1', question: '工单号？' }] },
    async () => {
      throw new Error('should not delegate');
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(
    bridge.answerWithText({ chatId: 'oc_evil', sessionId: 'session-1', text: '225470' }),
    false,
    'another chat cannot answer this question',
  );
  assert.equal(
    bridge.answerWithText({ chatId: 'oc_1', sessionId: 'session-other', text: '225470' }),
    false,
    'another session in the same chat cannot answer it',
  );
  assert.equal(bridge.answerWithText({ chatId: 'oc_1', sessionId: 'session-1', text: '  225470  ' }), true);
  assert.deepEqual((await pending).answers, [{ id: 'q1', selected: [], custom: '225470' }]);
});

test('disposal leaves questions unanswered instead of inventing an option label', async () => {
  const { bridge } = makeBridge({ interaction: { answerTimeoutSec: 30 } });
  bridge.mount();
  const pending = bridge.onQuestion(
    { agent: { id: 'session-1' }, questions: [{ id: 'q1', question: 'x' }] },
    async () => ({ answers: [] }),
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  bridge.dispose();
  assert.deepEqual((await pending).answers, [{ id: 'q1', selected: [] }]);
});

test('turning forwarding off delegates both waterfalls', async () => {
  const { bridge } = makeBridge({ interaction: { forwardApprovals: false, forwardQuestions: false } });
  let approvals = 0;
  let questions = 0;
  await bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash' }, async () => {
    approvals += 1;
    return 'rejected';
  });
  await bridge.onQuestion({ agent: { id: 'session-1' }, questions: [{ id: 'q', question: 'x' }] }, async () => {
    questions += 1;
    return { answers: [] };
  });
  assert.equal(approvals, 1);
  assert.equal(questions, 1);
});

test('settling a turn fails its pending approvals closed', async () => {
  const { bridge } = makeBridge({ interaction: { answerTimeoutSec: 30 } });
  const pending = bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash' }, async () => 'rejected');
  await new Promise((resolve) => setTimeout(resolve, 10));
  bridge.settleTurn('session-1');
  assert.equal(await pending, 'cancelled');
  assert.equal(bridge.pending.size, 0);
});

test('disposal fails every waiter closed and clears the map', async () => {
  const { bridge } = makeBridge({ interaction: { answerTimeoutSec: 30 } });
  bridge.mount();
  const pending = bridge.onApproval({ agent: { id: 'session-1' }, toolName: 'bash' }, async () => 'rejected');
  await new Promise((resolve) => setTimeout(resolve, 10));
  bridge.dispose();
  assert.equal(await pending, 'unavailable');
  assert.equal(bridge.pending.size, 0);
});
