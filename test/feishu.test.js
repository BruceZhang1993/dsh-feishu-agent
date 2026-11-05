import assert from 'node:assert/strict';
import test from 'node:test';

import { FeishuClient, extractResources, extractText } from '../lib/feishu/index.js';

/** A fake SDK recording every call the bridge makes. */
function fakeSdk() {
  const calls = [];
  const record = (name) => async (payload) => {
    calls.push({ name, payload });
    if (name === 'cardkit.v1.card.create') return { code: 0, data: { card_id: 'card_1' } };
    if (name === 'im.message.create') return { code: 0, data: { message_id: 'om_out' } };
    if (name === 'im.message.reply') return { code: 0, data: { message_id: 'om_reply', thread_id: 'omt_1' } };
    if (name === 'im.chat.get') return { code: 0, data: { chat_mode: 'topic' } };
    return { code: 0, data: {} };
  };
  class Client {
    constructor(options) {
      this.options = options;
      this.im = {
        message: {
          create: record('im.message.create'),
          reply: record('im.message.reply'),
          patch: record('im.message.patch'),
        },
        image: { get: record('im.image.get') },
        file: { get: record('im.file.get') },
        chat: { get: record('im.chat.get') },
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

test('a message that opens an @-mention is recognized as addressed to the bot', () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  client.handleMessageEvent({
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

test("the bot's own messages are ignored", () => {
  const { sdk } = fakeSdk();
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  client.handleMessageEvent({
    sender: { sender_type: 'app', sender_id: { open_id: 'ou_bot' } },
    message: { message_id: 'om_1', chat_id: 'oc', chat_type: 'p2p', message_type: 'text', content: '{"text":"hi"}' },
  });
  client.handleMessageEvent({
    sender: { sender_type: 'user', sender_id: { open_id: 'ou_bot' } },
    message: { message_id: 'om_2', chat_id: 'oc', chat_type: 'p2p', message_type: 'text', content: '{"text":"hi"}' },
  });
  assert.equal(received.length, 0);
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
