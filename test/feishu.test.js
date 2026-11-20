import assert from 'node:assert/strict';
import test from 'node:test';

import { FeishuClient, extractResources, extractText, quotedTextFromMessage } from '../lib/feishu/index.js';
import { feishuErrorDetails } from '../lib/permissions.js';

/** A fake SDK recording every call the bridge makes. */
function fakeSdk() {
  const calls = [];
  const record = (name) => async (payload) => {
    calls.push({ name, payload });
    if (name === 'cardkit.v1.card.create') return { code: 0, data: { card_id: 'card_1' } };
    if (name === 'im.message.create') return { code: 0, data: { message_id: 'om_out' } };
    if (name === 'im.message.reply') return { code: 0, data: { message_id: 'om_reply', thread_id: 'omt_1' } };
    if (name === 'im.chat.get') return { code: 0, data: { chat_mode: 'topic' } };
    if (name === 'request') {
      return { code: 0, bot: { open_id: 'ou_bot', app_name: 'Test Bot' } };
    }
    if (name === 'application.v6.scope.list') {
      return {
        code: 0,
        msg: 'success',
        data: {
          scopes: [
            { scope_name: 'im:message', grant_status: 1, scope_type: 'tenant' },
            { scope_name: 'im:resource', grant_status: 0, scope_type: 'user' },
          ],
        },
      };
    }
    if (name === 'application.v6.scope.apply') return { code: 0, msg: 'success', data: {} };
    if (name === 'im.messageReaction.create') {
      return { code: 0, data: { reaction_id: `rx_${String(payload?.data?.reaction_type?.emoji_type ?? '')}`, operator: { operator_type: 'app' } } };
    }
    if (name === 'im.messageReaction.delete') return { code: 0, data: {} };
    return { code: 0, data: {} };
  };
  class Client {
    constructor(options) {
      this.options = options;
      this.request = record('request');
      this.im = {
        message: {
          create: record('im.message.create'),
          reply: record('im.message.reply'),
          patch: record('im.message.patch'),
        },
        messageReaction: {
          create: record('im.messageReaction.create'),
          delete: record('im.messageReaction.delete'),
        },
        image: { get: record('im.image.get') },
        file: { get: record('im.file.get') },
        chat: { get: record('im.chat.get') },
      };
      this.application = {
        v6: {
          scope: {
            list: record('application.v6.scope.list'),
            apply: record('application.v6.scope.apply'),
          },
        },
      };
      this.cardkit = {
        v1: {
          card: {
            create: record('cardkit.v1.card.create'),
            update: record('cardkit.v1.card.update'),
            settings: record('cardkit.v1.card.settings'),
            batchUpdate: record('cardkit.v1.card.batchUpdate'),
          },
          cardElement: {
            content: record('cardkit.v1.cardElement.content'),
            patch: record('cardkit.v1.cardElement.patch'),
          },
        },
      };
    }
  }
  class EventDispatcher {
    constructor() {
      this.handles = {};
    }
    register(handles) {
      Object.assign(this.handles, handles);
    }
  }
  class WSClient {
    constructor(options) {
      this.options = options;
    }
    start() {
      this.options.onReady?.();
      return Promise.resolve();
    }
    close() {}
  }
  return { calls, sdk: { Client, EventDispatcher, WSClient, LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 } } };
}

test('a message that opens an @-mention is recognized as addressed to the bot', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  await client.handleMessageEvent({
    sender: { sender_type: 'user', sender_id: { open_id: 'ou_a' } },
    message: {
      message_id: 'om_1',
      chat_id: 'oc_g',
      chat_type: 'group',
      message_type: 'text',
      content: JSON.stringify({ text: '@_user_1 帮我查一下' }),
      mentions: [{ key: '@_user_1', id: { open_id: 'ou_bot' }, name: '机器人' }],
    },
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].mentionedBot, true);
  assert.equal(received[0].chatType, 'group');
  assert.equal(received[0].text, '帮我查一下');
});

test("the bot's own messages are ignored", async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  await client.handleMessageEvent({
    sender: { sender_type: 'app', sender_id: { open_id: 'ou_bot' } },
    message: { message_id: 'om_1', chat_id: 'oc', chat_type: 'p2p', message_type: 'text', content: '{"text":"hi"}' },
  });
  await client.handleMessageEvent({
    sender: { sender_type: 'user', sender_id: { open_id: 'ou_bot' } },
    message: { message_id: 'om_2', chat_id: 'oc', chat_type: 'p2p', message_type: 'text', content: '{"text":"hi"}' },
  });
  assert.equal(received.length, 0);
});

test('a group message that only @-mentions a colleague is not addressed to the bot', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  // Identity comes from bot/v3/info, never from the mention list.
  await client.resolveBotIdentity();
  assert.equal(client.botOpenId, 'ou_bot');
  const received = [];
  client.on('message', (event) => received.push(event));
  await client.handleMessageEvent({
    sender: { sender_type: 'user', sender_id: { open_id: 'ou_a' } },
    message: {
      message_id: 'om_1',
      chat_id: 'oc_g',
      chat_type: 'group',
      message_type: 'text',
      content: JSON.stringify({ text: '@_user_1 这个咋整' }),
      mentions: [{ key: '@_user_1', id: { open_id: 'ou_colleague' }, name: '张三' }],
    },
  });
  assert.equal(received.length, 1, 'the event is still delivered');
  assert.equal(received[0].mentionedBot, false, 'but it does not count as an @ of the bot');
  // A mention of a real user must survive text extraction.
  assert.equal(received[0].text, '@张三 这个咋整');
});

test('the bot identity is resolved from bot/v3/info before the first event', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  assert.equal(client.botOpenId, 'ou_bot');
  assert.equal(client.botName, 'Test Bot');
  assert.equal(calls.filter((call) => call.name === 'request').length, 1);
  assert.equal(calls.find((call) => call.name === 'request').payload.url, '/open-apis/bot/v3/info');
});

test('without a resolved identity nothing counts as an @ of the bot', async () => {
  const sdk = {
    Client: class {
      constructor() {}
      request = async () => {
        throw new Error('network down');
      };
    },
    EventDispatcher: class {
      register() {}
    },
    WSClient: class {
      constructor(options) {
        this.options = options;
      }
      start() {
        this.options.onReady?.();
        return Promise.resolve();
      }
      close() {}
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  const received = [];
  client.on('message', (event) => received.push(event));
  await client.handleMessageEvent({
    sender: { sender_type: 'user', sender_id: { open_id: 'ou_a' } },
    message: {
      message_id: 'om_1',
      chat_id: 'oc_g',
      chat_type: 'group',
      message_type: 'text',
      content: JSON.stringify({ text: '@_user_1 你好' }),
      mentions: [{ key: '@_user_1', id: { open_id: 'ou_someone' }, name: '某人' }],
    },
  });
  assert.equal(received[0].mentionedBot, false);
});

test('a rich-text post message is flattened to plain text', () => {
  const text = extractText({
    messageType: 'post',
    mentions: [],
    content: JSON.stringify({
      zh_cn: {
        content: [
          [{ tag: 'text', text: '看看这个：' }, { tag: 'a', text: '文档', href: 'https://x' }],
          [{ tag: 'text', text: '第二行' }],
        ],
      },
    }),
  });
  assert.equal(text, '看看这个：文档 (https://x)\n第二行');
});

test('an image message carries its resource key', () => {
  const resources = extractResources({ message_type: 'image', content: JSON.stringify({ image_key: 'img_1' }) });
  assert.deepEqual(resources, [{ type: 'image', fileKey: 'img_1' }]);
});

test('a file message carries its name', () => {
  const resources = extractResources({
    message_type: 'file',
    content: JSON.stringify({ file_key: 'file_1', file_name: 'server.log' }),
  });
  assert.deepEqual(resources, [{ type: 'file', fileKey: 'file_1', fileName: 'server.log' }]);
});

test('images embedded in a post message are found', () => {
  const resources = extractResources({
    message_type: 'post',
    content: JSON.stringify({ zh_cn: { content: [[{ tag: 'text', text: 'x' }, { tag: 'img', image_key: 'img_9' }]] } }),
  });
  assert.deepEqual(resources, [{ type: 'image', fileKey: 'img_9' }]);
});

test('a plain text message carries no resources', () => {
  assert.deepEqual(extractResources({ message_type: 'text', content: '{"text":"hi"}' }), []);
});

test('sending a card entity uses the documented msg_type and content shape', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  const cardId = await client.createCardEntity({ schema: '2.0', body: { elements: [] } });
  assert.equal(cardId, 'card_1');
  await client.sendMessage('oc_1', { cardId });
  const send = calls.find((call) => call.name === 'im.message.create');
  assert.equal(send.payload.data.msg_type, 'interactive');
  assert.deepEqual(JSON.parse(send.payload.data.content), { type: 'card', data: { card_id: 'card_1' } });
  assert.equal(send.payload.params.receive_id_type, 'chat_id');
});

test('a reply in a topic sets reply_in_thread; a plain reply does not', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  await client.sendMessage('oc_1', { text: 'hi', replyTo: 'om_1', replyInThread: true });
  await client.sendMessage('oc_1', { text: 'hi', replyTo: 'om_2', replyInThread: false });
  const replies = calls.filter((call) => call.name === 'im.message.reply');
  assert.equal(replies[0].payload.data.reply_in_thread, true);
  assert.equal(replies[1].payload.data.reply_in_thread, false);
  assert.equal(replies[0].payload.path.message_id, 'om_1');
});

test('card entity updates carry a strictly increasing sequence', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  const cardId = await client.createCardEntity({ schema: '2.0', body: { elements: [] } });
  await client.updateCardEntity(cardId, { schema: '2.0', body: { elements: [] } });
  await client.updateCardEntity(cardId, { schema: '2.0', body: { elements: [] } });
  const updates = calls.filter((call) => call.name === 'cardkit.v1.card.update');
  assert.equal(updates.length, 2);
  assert.ok(updates[0].payload.data.sequence < updates[1].payload.data.sequence);
  assert.deepEqual(JSON.parse(updates[0].payload.data.card.data), { schema: '2.0', body: { elements: [] } });
  assert.equal(updates[0].payload.data.card.type, 'card_json');
});

test('a card action callback is normalized from the context-nested shape', () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  const received = [];
  client.on('cardAction', (event) => received.push(event));
  client.handleCardActionEvent({
    context: { open_chat_id: 'oc_1', open_message_id: 'om_card' },
    operator: { open_id: 'ou_a', name: 'Alice' },
    action: { value: { action: 'approve', id: 'deadbeef' }, tag: 'button' },
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].chatId, 'oc_1');
  assert.equal(received[0].action, 'approve');
  assert.equal(received[0].id, 'deadbeef');
  assert.equal(received[0].operatorOpenId, 'ou_a');
});

test('the connect lifecycle publishes ready state and rejects a fatal start failure', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  assert.equal(client.status.connected, false);
  await client.connect();
  assert.equal(client.status.connected, true);
  await client.dispose();
  assert.equal(client.status.connected, false);
});

test('requires credentials before touching the network', async () => {
  const failing = {
    Client: class {
      constructor() {}
    },
    EventDispatcher: class {
      register() {}
    },
    WSClient: class {
      constructor(options) {
        this.options = options;
      }
      start() {
        this.options.onError?.(new Error('invalid app_secret'));
        return Promise.resolve();
      }
      close() {}
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk: failing });
  await assert.rejects(() => client.connect(), /invalid app_secret/);
  assert.equal(client.status.connected, false);
});

test('downloading a resource enforces the scope failure as a thrown error', async () => {
  const sdk = {
    Client: class {
      constructor() {
        this.im = {
          image: {
            get: async () => {
              throw new Error('permission denied: im:resource');
            },
          },
        };
      }
    },
    EventDispatcher: class {
      register() {}
    },
    WSClient: class {
      constructor(options) {
        this.options = options;
      }
      start() {
        this.options.onReady?.();
        return Promise.resolve();
      }
      close() {}
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  await assert.rejects(() => client.downloadResource('img_1', 'image'), /im:resource/);
});


test('a reply reports the topic it landed in', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  const sent = await client.sendMessage('oc_1', { text: 'hi', replyTo: 'om_1', replyInThread: true });
  assert.equal(sent.messageId, 'om_reply');
  assert.equal(sent.threadId, 'omt_1');
});

test('the chat mode is read once and cached', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  assert.equal(await client.getChatMode('oc_1'), 'topic');
  assert.equal(await client.getChatMode('oc_1'), 'topic');
  assert.equal(calls.filter((call) => call.name === 'im.chat.get').length, 1);
});

test('an unreadable chat mode degrades to empty instead of throwing', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.connect();
  client.client.im.chat.get = async () => {
    throw new Error('permission denied: im:chat:readonly');
  };
  assert.equal(await client.getChatMode('oc_denied'), '');
});

test('the SDK client is created lazily without opening the long connection', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  assert.equal(client.client, null);
  const api = await client.ensureClient();
  assert.equal(client.client, api);
  assert.equal(api.options.appId, 'a');
  assert.equal(client.wsClient, null);
  assert.equal(client.status.connected, false);
  // Repeated calls reuse the client instead of rebuilding it.
  assert.equal(await client.ensureClient(), api);
});

test('connect reuses the lazily created SDK client', async () => {
  const { sdk } = fakeSdk();
  let constructed = 0;
  const BaseClient = sdk.Client;
  sdk.Client = class extends BaseClient {
    constructor(options) {
      super(options);
      constructed += 1;
    }
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  const api = await client.ensureClient();
  await client.connect();
  assert.equal(constructed, 1);
  assert.equal(client.client, api);
  assert.equal(client.status.connected, true);
});

test('the tenant scope list is read without a long connection', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  const scopes = await client.listScopes();
  assert.deepEqual(scopes, [
    { name: 'im:message', grantStatus: 1, scopeType: 'tenant' },
    { name: 'im:resource', grantStatus: 0, scopeType: 'user' },
  ]);
  assert.equal(client.wsClient, null);
  assert.equal(calls.filter((call) => call.name === 'application.v6.scope.list').length, 1);
});

test('requesting authorization reports the accepted code', async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  assert.deepEqual(await client.applyScopes(), { code: 0 });
  assert.equal(calls.filter((call) => call.name === 'application.v6.scope.apply').length, 1);
});

test('a failed scope call rejects with the Feishu response body attached', async () => {
  const sdk = {
    Client: class {
      constructor() {
        this.application = {
          v6: {
            scope: {
              list: async () => ({ code: 99991672, msg: 'access denied', data: { error: { log_id: 'log_1' } } }),
              apply: async () => ({ code: 212003, msg: 'quota exceeded', data: {} }),
            },
          },
        };
      }
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await assert.rejects(() => client.listScopes(), (error) => {
    // feishuErrorDetails reads the attached envelope, so the Settings page can
    // show the Feishu code instead of a generic failure.
    const details = feishuErrorDetails(error);
    assert.equal(details.code, 99991672);
    assert.equal(details.message, 'access denied');
    assert.equal(error.data.code, 99991672);
    return true;
  });
  await assert.rejects(() => client.applyScopes(), (error) => {
    assert.equal(feishuErrorDetails(error).code, 212003);
    return true;
  });
});

test('the connection lifecycle records when it connected and disconnected', async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  assert.deepEqual(
    { connected: client.status.connected, connectedAt: client.status.connectedAt, disconnectedAt: client.status.disconnectedAt },
    { connected: false, connectedAt: null, disconnectedAt: null },
  );

  const before = Date.now();
  await client.connect();
  assert.equal(client.status.connected, true);
  assert.ok(Number.isFinite(client.status.connectedAt));
  assert.ok(client.status.connectedAt >= before);

  // Reconnects are published by the WS callbacks; drive them through the fake.
  const socket = client.wsClient.options;
  socket.onReconnecting();
  assert.equal(client.status.connected, false);
  assert.ok(Number.isFinite(client.status.disconnectedAt));
  const disconnectedAt = client.status.disconnectedAt;

  socket.onReconnected();
  assert.equal(client.status.connected, true);
  assert.ok(client.status.connectedAt >= disconnectedAt);

  await client.dispose();
  assert.equal(client.status.connected, false);
  assert.equal(client.status.connectedAt, null);
  assert.ok(client.status.disconnectedAt >= disconnectedAt);
});

test('a failed connection attempt records the disconnect time', async () => {
  const failing = {
    Client: class {
      constructor() {}
    },
    EventDispatcher: class {
      register() {}
    },
    WSClient: class {
      constructor(options) {
        this.options = options;
      }
      start() {
        this.options.onError?.(new Error('invalid app_secret'));
        return Promise.resolve();
      }
      close() {}
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk: failing });
  const before = Date.now();
  await assert.rejects(() => client.connect(), /invalid app_secret/);
  assert.equal(client.status.connected, false);
  assert.equal(client.status.connectedAt, null);
  assert.ok(Number.isFinite(client.status.disconnectedAt));
  assert.ok(client.status.disconnectedAt >= before);
});

/** An SDK whose WebSocket never becomes ready and never errors. */
function silentSdk() {
  return {
    Client: class {
      constructor() {}
    },
    EventDispatcher: class {
      register() {}
    },
    WSClient: class {
      constructor(options) {
        this.options = options;
      }
      start() {
        return Promise.resolve();
      }
      close() {}
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
}

test('disposing mid-handshake settles connect instead of hanging forever', async () => {
  // Regression: a settings-driven teardown used to dispose the client while the
  // handshake was in flight. The SDK fires neither onReady nor onError for that
  // case, so the await never settled and the bridge showed "connecting" forever.
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk: silentSdk(), connectTimeoutMs: 60_000 });
  const pending = client.connect();
  await new Promise((resolve) => setTimeout(resolve, 10));
  await client.dispose();
  await assert.rejects(pending, /disposed before the long connection became ready/);
  assert.equal(client.status.connected, false);
  assert.equal(client.status.detail, 'disposed');
});

test('a handshake that never becomes ready times out with a clear error', async () => {
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk: silentSdk(), connectTimeoutMs: 25 });
  // The watchdog timer is unref'd so it cannot keep a shutting-down Host alive;
  // in a test process that means something else must hold the loop open.
  const keepAlive = setInterval(() => {}, 1000);
  try {
    await assert.rejects(() => client.connect(), /was not ready within 25 ms/);
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(client.status.connected, false);
  // The watchdog keeps the client usable for a manual reconnect.
  assert.equal(client.disposed, false);
});

test('the handshake watchdog also bounds a stalled TCP/TLS handshake inside the SDK', async () => {
  const sdk = silentSdk();
  let handedOptions;
  sdk.WSClient = class {
    constructor(options) {
      handedOptions = options;
    }
    start() {
      return Promise.resolve();
    }
    close() {}
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk, connectTimeoutMs: 25, handshakeTimeoutMs: 12_345 });
  const keepAlive = setInterval(() => {}, 1000);
  try {
    await assert.rejects(() => client.connect(), /was not ready within/);
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(handedOptions.handshakeTimeoutMs, 12_345);
});

test('a flat rich-text body is read, not silently emptied', () => {
  // The live event and the read API both deliver this flat shape; only the
  // wrapped per-locale form used to be handled, so every real rich-text message
  // came through as an empty string.
  const text = extractText({
    messageType: 'post',
    mentions: [{ key: '@_user_1', id: { open_id: 'ou_bot' }, name: '机器人' }],
    botOpenId: 'ou_bot',
    content: JSON.stringify({
      title: '',
      content: [
        [
          { tag: 'text', text: 'UMA0000000000000000000', style: [] },
          { tag: 'at', user_id: '@_user_1', user_name: '张三', style: [] },
          { tag: 'text', text: ' 帮忙看看哪里填写的不对吗', style: [] },
        ],
      ],
      content_v2: [],
    }),
  });
  assert.match(text, /UMA0000000000000000000/);
  assert.match(text, /帮忙看看哪里填写的不对吗/);
});

test('a flat rich-text body keeps its title as the first line', () => {
  const text = extractText({
    messageType: 'post',
    mentions: [],
    content: JSON.stringify({ title: '分享的工单：支付失败', content: [[{ tag: 'text', text: '工单号：T20260101001' }]] }),
  });
  assert.match(text, /^分享的工单/);
  assert.match(text, /T20260101001/);
});

test('an inbound card message arrives with its text, not an empty prompt', () => {
  // A card that @-s the bot is still a question. Before this reader existed the
  // text fell through to `parsed.text`, which a card does not have, so the
  // agent got an empty message with nothing but conversation context.
  const text = extractText({
    messageType: 'interactive',
    mentions: [],
    content: JSON.stringify({
      schema: '2.0',
      header: { title: { tag: 'plain_text', content: '生产告警' } },
      body: { elements: [{ tag: 'markdown', content: '支付回调失败率 12%' }] },
    }),
  });
  assert.equal(text, '生产告警\n支付回调失败率 12%');
});

test('images embedded in a flat rich-text body are found', () => {
  const resources = extractResources({
    message_type: 'post',
    content: JSON.stringify({
      title: '',
      content: [[{ tag: 'text', text: 'x' }, { tag: 'img', image_key: 'img_flat' }]],
    }),
  });
  assert.deepEqual(resources, [{ type: 'image', fileKey: 'img_flat' }]);
});

test('a quoted rich-text message keeps its text instead of reporting an empty body', () => {
  const text = quotedTextFromMessage({
    message_id: 'om_post',
    msg_type: 'post',
    body: {
      content: JSON.stringify({
        title: '',
        content: [[{ tag: 'text', text: '订单 202601010001 退款没到账' }]],
      }),
    },
  });
  assert.match(text, /退款没到账/);
});

test('a bot mention inside a quote loses its placeholder like a live message', () => {
  const text = quotedTextFromMessage(
    {
      message_id: 'om_q',
      msg_type: 'text',
      body: { content: JSON.stringify({ text: '@_user_1 查一下这个工单' }) },
    },
    'ou_bot',
  );
  assert.equal(text, '查一下这个工单');
  assert.doesNotMatch(text, /@_user_1/);
});


test("a message can be marked and unmarked through the SDK reaction APIs", async () => {
  const { sdk, calls } = fakeSdk();
  const client = new FeishuClient({ appId: "a", appSecret: "b", sdk });
  await client.ensureClient();

  const reactionId = await client.addReaction("om_1", "Typing");
  assert.equal(reactionId, "rx_Typing");
  const created = calls.find((call) => call.name === "im.messageReaction.create");
  // Feishu takes the emoji *identifier*, never a Unicode emoji.
  assert.deepEqual(created.payload, {
    path: { message_id: "om_1" },
    data: { reaction_type: { emoji_type: "Typing" } },
  });

  await client.removeReaction("om_1", reactionId);
  const removed = calls.find((call) => call.name === "im.messageReaction.delete");
  // Only the id can delete a reaction: Feishu refuses to remove somebody
  // else's mark and offers no "delete by emoji" call.
  assert.deepEqual(removed.payload, { path: { message_id: "om_1", reaction_id: "rx_Typing" } });
});

test("a reaction add without an id is a failure, not a silent no-op", async () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: "a", appSecret: "b", sdk });
  const Original = sdk.Client;
  // Simulate Feishu answering with a body that carries no reaction id.
  sdk.Client = class extends Original {
    constructor(options) {
      super(options);
      this.im = {
        ...this.im,
        messageReaction: {
          create: async () => ({ code: 0, data: {} }),
          delete: async () => ({ code: 0, data: {} }),
        },
      };
    }
  };
  await client.ensureClient();
  await assert.rejects(() => client.addReaction("om_1", "Typing"), /no reaction_id/);
});

