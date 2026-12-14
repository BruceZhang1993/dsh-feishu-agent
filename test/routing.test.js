import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { ConversationManager, feishuContextText } from '../lib/session/manager.js';
import { SessionRegistry } from '../lib/session/registry.js';

/** Config-shaped object backed by plain values. */
function fakeConfig(values) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { get: () => value }]));
}

/** The two values a manager reads while routing replies. */
function routingConfig() {
  return fakeConfig({
    updateIntervalMs: 900,
    showTools: true,
    showThinking: true,
    toolsExpanded: false,
    thinkingExpanded: false,
    thinkingMaxChars: 1200,
    toolMaxChars: 600,
    runningTemplate: 'blue',
    successTemplate: 'green',
    partialTemplate: 'orange',
    failedTemplate: 'red',
    stoppedTemplate: 'grey',
    showFooter: true,
    template: 'ticket',
    templateInline: '',
    workspace: '',
    idleTimeoutMin: 120,
    maxSessions: 20,
    provider: '',
    model: '',
    reasoningEffort: '',
    agentPreset: '',
    busyMode: 'steer',
    prompt: '',
    promptOverride: false,
  });
}

/**
 * A session config whose `context` group mirrors the real nested schema.
 * @returns {object} fake config section.
 */
function sessionConfig() {
  const session = routingConfig();
  session.context = fakeConfig({ enabled: true, guidance: '' });
  return session;
}

/**
 * Build a manager over a temporary registry and a fake Feishu client.
 * @param {{ chatMode?: string }} [options] - the chat mode the client reports.
 * @returns {Promise<{ manager: object, registry: object, warnings: string[], cleanup: () => Promise<void> }>}
 */
async function makeHarness({ chatMode = 'topic' } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-routing-'));
  const registry = new SessionRegistry({ directory });
  await registry.load();
  const warnings = [];
  const manager = new ConversationManager({
    ctx: { get: () => undefined, on: () => () => {}, agents: {} },
    config: {
      session: sessionConfig(),
      card: routingConfig(),
      attachments: fakeConfig({ enabled: false, directory: '.inbox', maxBytes: 1024 }),
    },
    registry,
    storeDir: directory,
    log: () => {},
    warn: (message) => warnings.push(message),
  });
  manager.attachFeishu({ getChatMode: async () => chatMode });
  return {
    manager,
    registry,
    warnings,
    cleanup: async () => {
      await registry.flush();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test('a session is attached to the workspace that owns its directory', async () => {
  const attached = [];
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-attach-'));
  const registry = new SessionRegistry({ directory });
  await registry.load();
  const manager = new ConversationManager({
    ctx: {
      get: (name) =>
        name === 'workspaceRegistry'
          ? {
              resolveByPath: async (path) => (path === '/w/demo' ? { attachSession: async (id) => attached.push(id) } : undefined),
            }
          : undefined,
      on: () => () => {},
      agents: {},
    },
    config: {
      session: sessionConfig(),
      card: routingConfig(),
      attachments: fakeConfig({ enabled: false, directory: '.inbox', maxBytes: 1024 }),
    },
    registry,
    storeDir: directory,
    log: () => {},
    warn: () => {},
  });

  await manager.attachToWorkspace('session-1', '/w/demo');
  assert.deepEqual(attached, ['session-1']);

  // A directory no workspace owns is left alone rather than throwing.
  await manager.attachToWorkspace('session-2', '/w/Other');
  assert.deepEqual(attached, ['session-1']);

  await registry.flush();
  await rm(directory, { recursive: true, force: true });
});

test('stored conversations are attached on startup', async () => {
  const attached = [];
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-attach-'));
  const registry = new SessionRegistry({ directory });
  await registry.load();
  registry.set({ key: 'p2p:ou_a', sessionId: 'session-a', workspace: '/w/demo', chatId: 'oc_1' });
  registry.set({ key: 'p2p:ou_b', sessionId: 'session-b', chatId: 'oc_2' });

  const manager = new ConversationManager({
    ctx: {
      get: (name) =>
        name === 'workspaceRegistry'
          ? { resolveByPath: async () => ({ attachSession: async (id) => attached.push(id) }) }
          : undefined,
      on: () => () => {},
      agents: {},
    },
    config: {
      session: Object.assign(fakeConfig({ workspace: '/w/demo', maxSessions: 20, idleTimeoutMin: 0 }), {
        context: fakeConfig({ enabled: true, guidance: '' }),
      }),
      card: routingConfig(),
      attachments: fakeConfig({ enabled: false, directory: '.inbox', maxBytes: 1024 }),
    },
    registry,
    storeDir: directory,
    log: () => {},
    warn: () => {},
  });

  await manager.attachStoredSessions();
  assert.deepEqual(attached.sort(), ['session-a', 'session-b']);

  await registry.flush();
  await rm(directory, { recursive: true, force: true });
});

test('a direct message is answered without a topic', async () => {
  const { manager, cleanup } = await makeHarness();
  try {
    const routing = await manager.replyRouting({ chatType: 'p2p', chatId: 'oc_1', messageId: 'om_1' });
    assert.deepEqual(routing, { replyTo: '', replyInThread: false });
  } finally {
    await cleanup();
  }
});

test('a message already inside a topic stays in it', async () => {
  const { manager, cleanup } = await makeHarness({ chatMode: 'group' });
  try {
    const routing = await manager.replyRouting({
      chatType: 'group',
      chatId: 'oc_g',
      messageId: 'om_1',
      threadId: 'omt_1',
    });
    assert.equal(routing.replyTo, 'om_1');
    assert.equal(routing.replyInThread, true);
  } finally {
    await cleanup();
  }
});

test('a fresh @ in a topic group opens a topic', async () => {
  const { manager, cleanup } = await makeHarness({ chatMode: 'topic' });
  try {
    const routing = await manager.replyRouting({ chatType: 'group', chatId: 'oc_g', messageId: 'om_1' });
    assert.equal(routing.replyInThread, true);
    assert.equal(routing.opensTopic, true);
  } finally {
    await cleanup();
  }
});

test('a fresh @ in an ordinary group quotes instead of asking for a topic', async () => {
  const { manager, cleanup } = await makeHarness({ chatMode: 'group' });
  try {
    const routing = await manager.replyRouting({ chatType: 'group', chatId: 'oc_g', messageId: 'om_1' });
    assert.equal(routing.replyTo, 'om_1');
    assert.equal(routing.replyInThread, false);
    assert.equal(routing.opensTopic, false);
  } finally {
    await cleanup();
  }
});

test('an unreadable chat mode falls back to a plain reply', async () => {
  const { manager, cleanup } = await makeHarness({ chatMode: '' });
  try {
    const routing = await manager.replyRouting({ chatType: 'group', chatId: 'oc_g', messageId: 'om_1' });
    assert.equal(routing.replyInThread, false);
  } finally {
    await cleanup();
  }
});

test('the topic a reply opens takes over the conversation', async () => {
  const { manager, registry, cleanup } = await makeHarness();
  try {
    registry.set({
      key: 'root:oc_g:om_1',
      sessionId: 'session-1',
      kind: 'root',
      chatId: 'oc_g',
      ownerOpenId: 'ou_a',
    });
    manager.adoptTopic('root:oc_g:om_1', 'omt_new');

    assert.equal(registry.get('root:oc_g:om_1'), undefined, 'the root key is gone');
    const adopted = registry.get('thread:omt_new');
    assert.ok(adopted, 'the topic key owns the session');
    assert.equal(adopted.sessionId, 'session-1');
    assert.equal(adopted.kind, 'thread');
    assert.equal(adopted.threadId, 'omt_new');
  } finally {
    await cleanup();
  }
});

test('a live agent follows its conversation to the new topic key', async () => {
  const { manager, registry, cleanup } = await makeHarness();
  try {
    registry.set({ key: 'root:oc_g:om_1', sessionId: 'session-1', chatId: 'oc_g' });
    const entry = { handle: {}, agent: { id: 'session-1' } };
    manager.live.set('root:oc_g:om_1', entry);
    manager.adoptTopic('root:oc_g:om_1', 'omt_new');
    assert.equal(manager.live.get('root:oc_g:om_1'), undefined);
    assert.equal(manager.live.get('thread:omt_new'), entry);
  } finally {
    await cleanup();
  }
});

test('a topic that already belongs to another session is not stolen', async () => {
  const { manager, registry, warnings, cleanup } = await makeHarness();
  try {
    registry.set({ key: 'thread:omt_taken', sessionId: 'session-other', chatId: 'oc_g' });
    registry.set({ key: 'root:oc_g:om_1', sessionId: 'session-1', chatId: 'oc_g' });
    manager.adoptTopic('root:oc_g:om_1', 'omt_taken');
    assert.equal(registry.get('thread:omt_taken').sessionId, 'session-other');
    assert.ok(registry.get('root:oc_g:om_1'), 'the original binding is kept');
    assert.equal(warnings.some((line) => line.includes('already belongs')), true);
  } finally {
    await cleanup();
  }
});

test('adopting twice for the same topic is a no-op', async () => {
  const { manager, registry, cleanup } = await makeHarness();
  try {
    registry.set({ key: 'root:oc_g:om_1', sessionId: 'session-1', chatId: 'oc_g' });
    manager.adoptTopic('root:oc_g:om_1', 'omt_new');
    manager.adoptTopic('root:oc_g:om_1', 'omt_new');
    assert.equal(registry.get('thread:omt_new').sessionId, 'session-1');
  } finally {
    await cleanup();
  }
});


test('the context block names the conversation without inventing facts', () => {
  const text = feishuContextText({
    event: { chatType: 'group', chatId: 'oc_g', threadId: 'omt_1', senderOpenId: 'ou_a' },
    chatName: '工单排查群',
    chatMode: 'topic',
    guidance: '单次排查限 20 分钟。',
    botName: 'Fairy',
  });
  assert.match(text, /<feishu-conversation>/);
  assert.match(text, /机器人：Fairy/);
  assert.match(text, /会话类型：群聊（话题）/);
  assert.match(text, /会话名称：工单排查群/);
  assert.match(text, /话题 ID：omt_1/);
  assert.match(text, /发送者 open_id：ou_a/);
  assert.match(text, /群聊里的回复其他成员可见/);
  assert.match(text, /单次排查限 20 分钟/);
});

test('the block says where the reply lands, so the agent knows what carries over', () => {
  const firstInTopicGroup = feishuContextText({
    event: { chatType: 'group', chatId: 'oc_t', senderOpenId: 'ou_a' },
    chatMode: 'topic',
    chatName: '工单群',
  });
  assert.match(firstInTopicGroup, /开启一个新话题/);

  const plainGroup = feishuContextText({
    event: { chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_a' },
    chatMode: 'group',
  });
  assert.match(plainGroup, /没有话题上下文/);

  const insideTopic = feishuContextText({
    event: { chatType: 'group', chatId: 'oc_t', threadId: 'omt_9', senderOpenId: 'ou_b' },
    chatMode: 'topic',
  });
  assert.match(insideTopic, /话题 ID：omt_9/);
  // Inside a topic the routing already exists, so neither paragraph applies.
  assert.doesNotMatch(insideTopic, /开启一个新话题/);
  assert.doesNotMatch(insideTopic, /没有话题上下文/);
});

test('a direct message omits the group-visibility warning and unknown fields', () => {
  const text = feishuContextText({
    event: { chatType: 'p2p', chatId: 'oc_1', senderOpenId: 'ou_a' },
  });
  assert.match(text, /会话类型：私聊/);
  assert.doesNotMatch(text, /其他成员可见/);
  assert.doesNotMatch(text, /会话名称：/);
  assert.doesNotMatch(text, /话题 ID：/);
});


test('disposing the bridge stops agents but keeps every conversation mapping', async () => {
  const { manager, registry, cleanup } = await makeHarness();
  try {
    registry.set({ key: 'p2p:ou_a', sessionId: 'session-a', chatId: 'oc_1' });
    // No live entry: disposal must not delete the binding on that basis either.
    await manager.disposeAll();
    assert.equal(registry.get('p2p:ou_a').sessionId, 'session-a');
  } finally {
    await cleanup();
  }
});


test('conversation facts go to prompt context, not into the transcript', async () => {
  const { manager, registry, cleanup } = await makeHarness();
  try {
    const registered = [];
    const entry = { contextSlot: { text: '' } };
    manager.registerContext(
      {
        get: (name) =>
          name === 'systemPrompt'
            ? {
                context: (contribution) => {
                  registered.push(contribution);
                  return () => {};
                },
                getContextOrder: () => 210,
              }
            : undefined,
        effect: (fn) => fn(),
      },
      entry.contextSlot,
    );

    assert.equal(registered.length, 1);
    assert.equal(registered[0].name, 'feishu-conversation');
    assert.equal(registered[0].text(), '', 'nothing is contributed before a turn');

    registry.set({ key: 'p2p:ou_a', sessionId: 'session-a', chatId: 'oc_1' });
    manager.chatInfoCache.set('oc_1', { mode: 'p2p', name: '' });
    manager.primeConversationContext(
      {},
      { chatType: 'p2p', chatId: 'oc_1', senderOpenId: 'ou_a' },
      { sessionId: 'session-a' },
      entry,
    );

    const text = registered[0].text();
    assert.match(text, /<feishu-conversation>/);
    assert.match(text, /会话类型：私聊/);
    // The transcript is untouched: nothing was injected as a message.
    assert.equal(manager.live.size, 0);
  } finally {
    await cleanup();
  }
});


test('the card convention is registered per agent, never deployment-wide', async () => {
  const { manager, cleanup } = await makeHarness();
  try {
    const sections = [];
    const contexts = [];
    manager.replyConvention = () => '## 飞书卡片回复约定';
    manager.config.session.prompt = { get: () => '调用工具前先确认参数。' };
    manager.registerContext(
      {
        get: (name) =>
          name === 'systemPrompt'
            ? {
                context: (contribution) => {
                  contexts.push(contribution);
                  return () => {};
                },
                section: (contribution) => {
                  sections.push(contribution);
                  return () => {};
                },
                getContextOrder: () => 210,
                getSectionOrder: () => 500,
              }
            : undefined,
        effect: (fn) => fn(),
      },
      { text: '' },
    );

    // Both sections reach only this agent's prompt.
    assert.deepEqual(
      sections.map((entry) => entry.name),
      ['feishu-agent:deployment-prompt', 'feishu-agent:reply-convention'],
    );
    const deployment = sections.find((entry) => entry.name === 'feishu-agent:deployment-prompt');
    // Live: the provider reads the setting at assembly, so editing it applies
    // to the next turn without recreating the Agent.
    assert.equal(deployment.text(), '调用工具前先确认参数。');
    assert.match(sections.find((entry) => entry.name === 'feishu-agent:reply-convention').text, /飞书卡片回复约定/);
    assert.equal(contexts.length, 1);
  } finally {
    await cleanup();
  }
});


test('the deployment prompt replaces the prompt but keeps every tool instruction', async () => {
  const { manager, cleanup } = await makeHarness();
  try {
    const sections = [];
    const listeners = [];
    let override = true;
    let prompt = '只按这份全局提示词回答。';
    manager.replyConvention = () => '## 飞书卡片回复约定';
    manager.config.session.prompt = { get: () => prompt };
    manager.config.session.promptOverride = { get: () => override };
    manager.registerContext(
      {
        get: (name) =>
          name === 'systemPrompt'
            ? {
                context: () => () => {},
                section: (definition) => {
                  sections.push(definition);
                  return () => {};
                },
                getContextOrder: () => 210,
                getSectionOrder: () => 500,
              }
            : undefined,
        effect: (fn) => fn(),
        on: (event, listener, options) => {
          listeners.push({ event, listener, options });
          return () => {};
        },
      },
      { text: '' },
    );

    const deployment = sections.find((entry) => entry.name === 'feishu-agent:deployment-prompt');
    // With an event API available, the waterfall does the replacement; the
    // complete fallback stays off so tool sections survive.
    assert.equal(deployment.complete, false);
    assert.match(deployment.text(), /只按这份全局提示词回答/);
    assert.match(deployment.text(), /飞书卡片回复约定/);

    const [listener] = listeners;
    assert.equal(listener.event, 'system-prompt/assemble');
    assert.equal(listener.options?.prepend, true, 'runs after every other section transform');
    // Every assembled section carries an `order`; the session persists these
    // objects into its system/message event, where an undefined field is not
    // JSON-serializable and aborts the turn.
    const section = (name, text, order) => ({ name, text, order, interpolate: true });
    const assembly = {
      sections: [
        section('feishu-agent:deployment-prompt', '只按这份全局提示词回答。', 501),
        section('feishu-agent:reply-convention', '## 飞书卡片回复约定', 500),
        section('tool:bash', 'check the exit code', 1),
        section('tools:ptc-only', 'only run_code is callable directly', 2),
        section('tools:sdk', 'class Tools { ... }', 3),
        section('mcp:demo', 'server instructions', 4),
        section('mcp-resource-servers', 'resource server names', 5),
        section('context:file-reference', 'at-prefixed paths', 6),
        section('ui:deliverable-file-references', 'present deliverables', 7),
        section('team:policy', 'team tool policy', 8),
        section('plan:policy', 'planning only', 9),
        section('harness:identity', 'You are an AI agent', 10),
      ],
      contexts: [{ name: 'feishu-conversation', text: 'chat facts' }],
      variables: { working_directory: '/tmp' },
    };
    const next = async () => assembly;
    const replaced = await listener.listener(assembly, {}, next);

    assert.deepEqual(
      replaced.sections.map((entry) => entry.name),
      [
        'feishu-agent:deployment-prompt',
        'tool:bash',
        'tools:ptc-only',
        'tools:sdk',
        'mcp:demo',
        'mcp-resource-servers',
        'context:file-reference',
        'ui:deliverable-file-references',
        'team:policy',
      ],
      'only the persona/other sections are replaced; every tool instruction survives',
    );
    assert.match(replaced.sections[0].text, /只按这份全局提示词回答/);
    assert.match(replaced.sections[0].text, /飞书卡片回复约定/);
    assert.deepEqual(replaced.contexts, assembly.contexts, 'runtime and Feishu contexts are untouched');
    assert.deepEqual(replaced.variables, assembly.variables);
    // The Session snapshots the assembled sections into its system/message
    // event; undefined metadata (a rebuilt { name, text } object) is not
    // JSON-serializable there and aborts the turn with
    // `session event "system/message" carries non-JSON-serializable data`.
    assert.deepEqual(
      replaced.sections.map((entry) => entry.order),
      [501, 1, 2, 3, 4, 5, 6, 7, 8],
      'section order survives the rewrite',
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(replaced.sections)),
      replaced.sections,
      'the rewritten sections survive the session JSON snapshot',
    );

    // The checkbox is read live: unchecking restores append mode for the next
    // turn without recreating the Agent.
    override = false;
    assert.equal(await listener.listener(assembly, {}, next), assembly);

    // Checking it with an empty prompt must not erase the built-in prompt.
    override = true;
    prompt = '';
    assert.equal(await listener.listener(assembly, {}, next), assembly);
  } finally {
    await cleanup();
  }
});
