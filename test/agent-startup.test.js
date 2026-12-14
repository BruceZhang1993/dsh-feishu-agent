import assert from 'node:assert/strict';
import test from 'node:test';

import { ConversationManager } from '../lib/session/manager.js';

/**
 * Minimal config refs for the manager's agent-startup path: the same
 * `.get()` shape Schemastery produces, without a settings service.
 */
function ref(value) {
  return { get: () => value };
}

/**
 * Build the config surface `ensureAgent` reads.
 * @param {{ context?: boolean }} [options] - turn Feishu context on when a test needs it.
 * @returns {object} config-shaped refs.
 */
function makeConfig({ context = false } = {}) {
  return {
    session: {
      workspace: ref('/tmp/feishu-agent-test'),
      provider: ref('model-pool'),
      model: ref('deepseek-v4.1-flash'),
      reasoningEffort: ref('low'),
      agentPreset: ref('ticket-agent'),
      prompt: ref(''),
      promptOverride: ref(false),
      context: {
        enabled: ref(context),
        guidance: ref(''),
        quotedMaxChars: ref(1200),
        forwardMaxChars: ref(6000),
      },
    },
    card: {},
    reaction: {},
  };
}

/**
 * Construct a manager with captured logs and a fake binding.
 * @param {object} ctx - plugin context.
 * @param {{ config?: object, binding?: object }} [options] - overrides.
 * @returns {{ manager: ConversationManager, logs: Array, warns: string[] }} fixture.
 */
function makeManager(ctx, { config = makeConfig(), binding } = {}) {
  const logs = [];
  const warns = [];
  const store = {
    get: () => binding,
    update() {},
    delete() {},
    list: () => (binding ? [binding] : []),
  };
  const manager = new ConversationManager({
    ctx,
    config,
    registry: store,
    storeDir: '/tmp',
    log: (level, message) => logs.push([level, message]),
    warn: (message) => warns.push(message),
    replyConvention: () => '',
  });
  return { manager, logs, warns };
}

/** A live agent stand-in with just the identity the manager touches. */
function makeAgent(id, name = id) {
  return {
    id,
    name,
    status: 'idle',
    session: { id },
    ctx: { get: () => undefined },
  };
}

const BINDING = {
  key: 'thread:omt_test',
  sessionId: 'session-aptest',
  kind: 'thread',
  chatId: 'oc_test',
  threadId: 'omt_test',
  workspace: '/tmp/feishu-agent-test',
  provider: 'model-pool',
  model: 'deepseek-v4.1-flash',
  reasoningEffort: 'low',
  agentPreset: 'ticket-agent',
};

/** Build a context whose agents service is scripted per test. */
function agentsContext({ get, resume, create } = {}) {
  return {
    agents: {
      get: get ?? (() => undefined),
      resume: resume ?? (async () => { throw new Error('resume was not expected'); }),
      create: create ?? (async () => { throw new Error('create was not expected'); }),
    },
    get: () => undefined,
    on: () => () => {},
  };
}

test('keeps the reply convention passed at construction', () => {
  const { manager } = makeManager(agentsContext());
  assert.equal(typeof manager.replyConvention, 'function');
  assert.equal(manager.replyConvention(), '');
});

test('adopts the live agent another consumer published instead of resuming', async () => {
  const live = makeAgent(BINDING.sessionId);
  let resumeCalls = 0;
  const ctx = agentsContext({
    get: (id) => (id === BINDING.sessionId ? live : undefined),
    resume: async () => {
      resumeCalls += 1;
      throw new Error('should not resume a live session');
    },
  });
  const { manager, logs } = makeManager(ctx);

  const result = await manager.ensureAgent(BINDING, '你好');

  assert.equal(result.entry.agent, live);
  assert.equal(result.entry.borrowed, true);
  assert.equal(result.entry.handle, null);
  assert.equal(resumeCalls, 0);
  assert.equal(manager.isLive(BINDING.key), true);
  assert.match(logs.map(([, line]) => line).join('\n'), /adopted the live agent/);
});

test('reports an owned session as a conflict, never as a model-configuration error', async () => {
  const owned = new Error(`session "${BINDING.sessionId}" is already owned by an active write handle`);
  owned.name = 'SessionAlreadyOwnedError';
  let createCalls = 0;
  const ctx = agentsContext({
    resume: async () => { throw owned; },
    create: async () => {
      createCalls += 1;
      throw new Error('create must not be attempted for an owned session');
    },
  });
  const { manager } = makeManager(ctx);
  // The wait budget is about a peer releasing the session; the conflict itself
  // is tested without that delay.
  manager.waitForLiveAgent = async () => null;

  const result = await manager.ensureAgent(BINDING, '再查一次');

  assert.ok(result.error);
  assert.match(result.error.message, /占用/);
  assert.match(result.error.message, /\/new/);
  assert.doesNotMatch(result.error.message, /模型配置/);
  assert.equal(createCalls, 0);
  assert.match(result.error.detail, /already owned/);
});

test('adopts an agent another resume published while ours was failing', async () => {
  const live = makeAgent(BINDING.sessionId);
  const owned = new Error(`session "${BINDING.sessionId}" is already owned by an active write handle`);
  owned.name = 'SessionAlreadyOwnedError';
  let lookups = 0;
  const ctx = agentsContext({
    get: () => {
      lookups += 1;
      // The pre-check misses the race; the agent exists by the time resume
      // fails, which is exactly the window the registry is there to close.
      return lookups >= 2 ? live : undefined;
    },
    resume: async () => { throw owned; },
  });
  const { manager } = makeManager(ctx);

  const result = await manager.ensureAgent(BINDING, '帮我看下');

  assert.equal(result.entry.agent, live);
  assert.equal(result.entry.borrowed, true);
});

test('creates the session only when its durable log is missing', async () => {
  const agent = makeAgent(BINDING.sessionId);
  const handle = { agent, dispose: async () => {} };
  const missing = new Error(`session "${BINDING.sessionId}" not found`);
  missing.name = 'SessionPersistenceNotFoundError';
  let created = null;
  const ctx = agentsContext({
    resume: async () => { throw missing; },
    create: async (options) => {
      created = options;
      return handle;
    },
  });
  const { manager } = makeManager(ctx);

  const result = await manager.ensureAgent(BINDING, '第一条消息');

  assert.equal(result.entry.handle, handle);
  assert.equal(result.entry.borrowed, false);
  assert.equal(created.sessionId, BINDING.sessionId);
  assert.equal(created.meta.agentPreset, 'ticket-agent');
});

test('does not recreate the session on an unrelated resume failure', async () => {
  let createCalls = 0;
  const ctx = agentsContext({
    resume: async () => { throw new Error('model "deepseek-v4.1-flash" is not available'); },
    create: async () => {
      createCalls += 1;
      return { agent: makeAgent(BINDING.sessionId) };
    },
  });
  const { manager, warns } = makeManager(ctx);

  const result = await manager.ensureAgent(BINDING, '查一下');

  assert.ok(result.error);
  assert.match(result.error.message, /not available/);
  assert.equal(createCalls, 0);
  assert.equal(warns.length, 0, 'the caller reports the failure when it renders the card');
});

test('re-resolves a tracked agent the registry no longer publishes', async () => {
  const stale = makeAgent(BINDING.sessionId, 'stale');
  const fresh = makeAgent(BINDING.sessionId, 'fresh');
  const ctx = agentsContext({
    get: () => fresh,
    resume: async () => { throw new Error('should have adopted the live agent'); },
  });
  const { manager } = makeManager(ctx);
  manager.live.set(BINDING.key, { handle: { dispose: async () => {} }, agent: stale, contextSlot: { text: '' } });

  const result = await manager.ensureAgent(BINDING, '继续');

  assert.equal(result.entry.agent, fresh);
  assert.equal(result.entry.borrowed, true);
});

test('releasing a borrowed agent never disposes it', async () => {
  const live = makeAgent(BINDING.sessionId);
  const ctx = agentsContext({ get: () => live });
  const { manager } = makeManager(ctx);
  manager.live.set(BINDING.key, { handle: null, agent: live, contextSlot: { text: '' }, borrowed: true });

  await manager.release(BINDING.key, { dispose: true });

  assert.equal(manager.isLive(BINDING.key), false);
});

test('a re-adopted agent reads the current turn context, not its old slot', async () => {
  const contexts = [];
  const prompt = {
    context(definition) {
      contexts.push(definition);
      return () => {};
    },
    section() {
      return () => {};
    },
    getContextOrder: () => 0,
    getSectionOrder: () => 0,
  };
  const agentCtx = {
    get: (name) => (name === 'systemPrompt' ? prompt : undefined),
    effect: (factory) => {
      const dispose = factory();
      return typeof dispose === 'function' ? dispose : () => {};
    },
  };
  const agent = makeAgent(BINDING.sessionId);
  const oldSlot = { text: '', sessionId: BINDING.sessionId };
  const oldManager = makeManager(agentsContext(), { config: makeConfig({ context: true }) }).manager;
  oldManager.registerContext(agentCtx, oldSlot);
  oldManager.primeConversationContext(agent, {
    chatId: 'oc_old',
    chatType: 'group',
    threadId: 'omt_old',
    senderOpenId: 'ou_test',
  }, BINDING, { contextSlot: oldSlot });
  const provider = contexts.find((definition) => definition.name === 'feishu-conversation');
  assert.ok(provider);
  assert.match(provider.text(), /oc_old/);

  const { manager } = makeManager(agentsContext(), { config: makeConfig({ context: true }) });
  const event = {
    chatId: 'oc_test',
    chatType: 'group',
    threadId: 'omt_test',
    senderOpenId: 'ou_test',
  };
  manager.primeConversationContext(agent, event, BINDING, { contextSlot: { text: '', sessionId: BINDING.sessionId } });

  const text = provider.text();
  assert.match(text, /oc_test/);
  assert.doesNotMatch(text, /oc_old/);
});
