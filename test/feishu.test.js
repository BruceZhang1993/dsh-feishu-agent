import assert from 'node:assert/strict';
import test from 'node:test';

import { extractResources, extractText, quotedTextFromMessage } from '../lib/feishu/index.js';
import { LarkCliError } from '../lib/lark/cli.js';
import { FeishuCliClient } from '../lib/lark/client.js';
import { fakeRunner } from './helpers/fake-cli.js';

/**
 * Build a client over a scripted CLI.
 * @param {object} [routes] - route table for the fake runner.
 * @returns {{ client: FeishuCliClient, calls: object[] }} the client and its call log.
 */
function makeClient(routes = {}) {
  const { runner, calls } = fakeRunner({ routes });
  const client = new FeishuCliClient({ runner, executable: '/fake/bin/lark-cli' });
  return { client, calls };
}

/** One consumed message event, in the shape `lark-cli event consume` emits. */
function consumedMessage(overrides = {}) {
  return {
    type: 'im.message.receive_v1',
    message_id: 'om_1',
    chat_id: 'oc_g',
    chat_type: 'group',
    message_type: 'text',
    content: '帮我查一下',
    create_time: '1700000000000',
    sender_id: 'ou_a',
    sender_type: 'user',
    ...overrides,
  };
}

test('a consumed message that @-mentions the bot is recognized as addressed to it', () => {
  const { client } = makeClient();
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  client.handleMessageEvent(consumedMessage({
    content: '@_user_1 帮我查一下',
    mentions: [{ id: 'ou_bot', key: '@_user_1', name: '机器人' }],
  }));
  assert.equal(received.length, 1);
  assert.equal(received[0].mentionedBot, true);
  assert.equal(received[0].chatType, 'group');
  assert.equal(received[0].senderOpenId, 'ou_a');
});

test("the bot's own messages are ignored", () => {
  const { client } = makeClient();
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  client.handleMessageEvent(consumedMessage({ sender_id: 'ou_bot' }));
  // A bot-authored event is filtered by sender type as well, since an app id
  // and an open_id never match.
  client.handleMessageEvent(consumedMessage({ sender_type: 'bot' }));
  assert.equal(received.length, 0);
});

test('a group message that only @-mentions a colleague is not addressed to the bot', () => {
  const { client } = makeClient();
  client.botOpenId = 'ou_bot';
  const received = [];
  client.on('message', (event) => received.push(event));
  client.handleMessageEvent(consumedMessage({
    content: '@张三 这个咋整',
    mentions: [{ id: 'ou_zhangsan', key: '@_user_1', name: '张三' }],
  }));
  assert.equal(received.length, 1, 'the event is still delivered');
  assert.equal(received[0].mentionedBot, false, 'but it does not count as an @ of the bot');
});

test('without a resolved identity nothing counts as an @ of the bot', () => {
  const { client } = makeClient();
  const received = [];
  client.on('message', (event) => received.push(event));
  client.handleMessageEvent(consumedMessage({
    mentions: [{ id: 'ou_bot', key: '@_user_1', name: '机器人' }],
    content: '@_user_1 你好',
  }));
  assert.equal(received[0].mentionedBot, false);
});

test('the bot identity is resolved from bot/v3/info', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/bot/v3/info': { bot: { open_id: 'ou_bot', app_name: 'Test Bot' } },
  });
  const identity = await client.resolveIdentity();
  assert.deepEqual(identity, { openId: 'ou_bot', name: 'Test Bot' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/open-apis/bot/v3/info');
  assert.equal(calls[0].method, 'GET');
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
  const { client, calls } = makeClient({ 'POST /open-apis/cardkit/v1/cards': { card_id: 'card_1' } });
  const cardId = await client.createCardEntity({ schema: '2.0', body: { elements: [] } });
  assert.equal(cardId, 'card_1');
  await client.sendMessage('oc_1', { cardId });
  const create = calls.find((call) => call.path === '/open-apis/cardkit/v1/cards');
  assert.equal(create.options.data.type, 'card_json');
  assert.deepEqual(JSON.parse(create.options.data.data), { schema: '2.0', body: { elements: [] } });
  const send = calls.find((call) => call.path === '/open-apis/im/v1/messages');
  assert.equal(send.options.data.msg_type, 'interactive');
  assert.deepEqual(JSON.parse(send.options.data.content), { type: 'card', data: { card_id: 'card_1' } });
  assert.deepEqual(send.options.params, { receive_id_type: 'chat_id' });
});

test('a reply in a topic sets reply_in_thread; a plain reply does not', async () => {
  const { client, calls } = makeClient({ 'POST /open-apis/im/v1/messages/': { message_id: 'om_reply' } });
  await client.sendMessage('oc_1', { text: 'hi', replyTo: 'om_1', replyInThread: true });
  await client.sendMessage('oc_1', { text: 'hi', replyTo: 'om_2', replyInThread: false });
  const replies = calls.filter((call) => call.path === '/open-apis/im/v1/messages/om_1/reply' || call.path === '/open-apis/im/v1/messages/om_2/reply');
  assert.equal(replies.length, 2);
  assert.equal(replies[0].options.data.reply_in_thread, true);
  assert.equal(replies[1].options.data.reply_in_thread, false);
});

test('card entity updates carry a strictly increasing sequence', async () => {
  const { client, calls } = makeClient({
    'POST /open-apis/cardkit/v1/cards': { card_id: 'card_1' },
    'PUT /open-apis/cardkit/v1/cards/': {},
  });
  const cardId = await client.createCardEntity({ schema: '2.0', body: { elements: [] } });
  await client.updateCardEntity(cardId, { schema: '2.0', body: { elements: [] } });
  await client.updateCardEntity(cardId, { schema: '2.0', body: { elements: [] } });
  const updates = calls.filter((call) => call.method === 'PUT');
  assert.equal(updates.length, 2);
  assert.ok(updates[0].options.data.sequence < updates[1].options.data.sequence);
  assert.deepEqual(JSON.parse(updates[0].options.data.card.data), { schema: '2.0', body: { elements: [] } });
  assert.equal(updates[0].options.data.card.type, 'card_json');
});

test('a card action callback is normalized from the CLI event shape', () => {
  const { client } = makeClient();
  const received = [];
  client.on('cardAction', (event) => received.push(event));
  client.handleCardActionEvent({
    action_tag: 'button',
    action_value: JSON.stringify({ action: 'approve', id: 'deadbeef' }),
    chat_id: 'oc_1',
    message_id: 'om_card',
    operator_id: 'ou_a',
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].chatId, 'oc_1');
  assert.equal(received[0].action, 'approve');
  assert.equal(received[0].id, 'deadbeef');
  assert.equal(received[0].operatorOpenId, 'ou_a');
});

test('a card action with an unreadable payload becomes a no-action event', () => {
  const { client } = makeClient();
  const received = [];
  client.on('cardAction', (event) => received.push(event));
  client.handleCardActionEvent({ action_value: 'not json', chat_id: 'oc_1', message_id: 'om_card' });
  assert.equal(received[0].action, '');
  assert.equal(received[0].id, '');
});

test('a reply reports the topic it landed in', async () => {
  const { client } = makeClient({ 'POST /open-apis/im/v1/messages/': { message_id: 'om_reply', thread_id: 'omt_1' } });
  const sent = await client.sendMessage('oc_1', { text: 'hi', replyTo: 'om_1', replyInThread: true });
  assert.equal(sent.messageId, 'om_reply');
  assert.equal(sent.threadId, 'omt_1');
});

test('the chat mode is read once and cached', async () => {
  const { client, calls } = makeClient({ 'GET /open-apis/im/v1/chats/': { chat_mode: 'topic', name: '话题群' } });
  assert.equal(await client.getChatMode('oc_1'), 'topic');
  assert.equal(await client.getChatMode('oc_1'), 'topic');
  assert.equal(calls.filter((call) => call.kind === 'api').length, 1);
});

test('an unreadable chat mode degrades to empty instead of throwing', async () => {
  const { client } = makeClient({ 'GET /open-apis/im/v1/chats/': new Error('permission denied: im:chat:readonly') });
  assert.equal(await client.getChatMode('oc_denied'), '');
});

test('the tenant scope list is read through the CLI', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/application/v6/scopes': {
      scopes: [
        { scope_name: 'im:message', grant_status: 1, scope_type: 'tenant' },
        { scope_name: 'im:resource', grant_status: 0, scope_type: 'user' },
      ],
    },
  });
  const scopes = await client.listScopes();
  assert.deepEqual(scopes, [
    { name: 'im:message', grantStatus: 1, scopeType: 'tenant' },
    { name: 'im:resource', grantStatus: 0, scopeType: 'user' },
  ]);
  assert.equal(calls.length, 1);
});

test('requesting authorization reports the accepted code', async () => {
  const { client, calls } = makeClient({ 'POST /open-apis/application/v6/scopes/apply': {} });
  assert.deepEqual(await client.applyScopes(), { code: 0 });
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
});

test('a failed scope call keeps the CLI failure details', async () => {
  const { client } = makeClient({
    'GET /open-apis/application/v6/scopes': new Error('access denied: missing application:application:self_manage'),
  });
  await assert.rejects(() => client.listScopes(), /access denied/);
});

test('the connection lifecycle records when it subscribed and stopped', async () => {
  const { client } = makeClient({});
  assert.deepEqual(
    { connected: client.status.connected, connectedAt: client.status.connectedAt, disconnectedAt: client.status.disconnectedAt },
    { connected: false, connectedAt: null, disconnectedAt: null },
  );
  client.status = { ...client.status, connected: true, connectedAt: 1 };
  await client.dispose();
  assert.equal(client.status.connected, false);
  assert.equal(client.status.detail, 'disposed');
});

test('downloading a resource enforces the scope failure as a thrown error', async () => {
  const { client } = makeClient({
    'GET /open-apis/im/v1/messages/': new Error('permission denied: im:resource'),
  });
  await assert.rejects(() => client.downloadResource('om_1', 'img_1', 'image'), /im:resource/);
});

test('a resource download asks for the documented endpoint and reads the bytes back', async () => {
  const { client, calls } = makeClient({ 'GET /open-apis/im/v1/messages/': { ok: true } });
  // The fake writes nothing, so the read is expected to fail on a missing file;
  // what matters is the request the CLI is asked to make.
  await assert.rejects(() => client.downloadResource('om_1', 'img_1', 'image'));
  const call = calls.find((entry) => entry.kind === 'api');
  assert.equal(call.path, '/open-apis/im/v1/messages/om_1/resources/img_1');
  assert.deepEqual(call.options.params, { type: 'image' });
  assert.equal(call.options.output, './resource.bin');
});

test('the reaction APIs return and use the reaction id', async () => {
  const { client, calls } = makeClient({
    'POST /open-apis/im/v1/messages/': { reaction_id: 'rx_typing' },
    'DELETE /open-apis/im/v1/messages/': {},
  });
  const id = await client.addReaction('om_1', 'Typing');
  assert.equal(id, 'rx_typing');
  await client.removeReaction('om_1', id);
  const del = calls.find((call) => call.method === 'DELETE');
  assert.equal(del.path, '/open-apis/im/v1/messages/om_1/reactions/rx_typing');
});

test('a reaction add without an id is a failure, not a silent no-op', async () => {
  const { client } = makeClient({ 'POST /open-apis/im/v1/messages/': {} });
  await assert.rejects(() => client.addReaction('om_1', 'Typing'), /no reaction_id/);
});

test('a quoted message is read in raw-card mode with its sender name', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/im/v1/messages/': {
      items: [{
        message_id: 'om_parent',
        msg_type: 'text',
        deleted: false,
        sender: { id: 'ou_a', sender_type: 'user', sender_name: '张三' },
        body: { content: JSON.stringify({ text: '被引用的原文' }) },
      }],
    },
  });
  const message = await client.getMessage('om_parent');
  const call = calls[0];
  assert.equal(call.path, '/open-apis/im/v1/messages/om_parent');
  // Cards are only readable in raw mode; the parameter is ignored for text.
  assert.equal(call.options.params.card_msg_content_type, 'raw_card_content');
  assert.equal(call.options.params.with_sender_name, true);
  assert.equal(message.messageId, 'om_parent');
  assert.equal(message.senderOpenId, 'ou_a');
  assert.equal(message.messageType, 'text');
  assert.equal(message.text, '被引用的原文');
  assert.equal(message.deleted, false);
});

test('getMessage reports a recalled message as recalled instead of throwing', async () => {
  const { client } = makeClient({ 'GET /open-apis/im/v1/messages/': { items: [] } });
  const message = await client.getMessage('om_gone');
  assert.equal(message.deleted, true);
  assert.equal(message.text, '');
});

test('a read message carries its sender name, so a quote can name who wrote it', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/im/v1/messages/': {
      items: [{
        message_id: 'om_p',
        msg_type: 'text',
        deleted: false,
        sender: { id: 'ou_a', sender_type: 'user' },
        body: { content: JSON.stringify({ text: '被引用的原文' }) },
      }],
    },
    'contact +get-user': { user: { name: '张三' } },
  });
  const message = await client.getMessage('om_p');
  assert.equal(message.senderName, '张三');
  assert.equal(calls.filter((call) => call.kind === 'run').length, 1);
});

test('a failed name lookup costs the quote nothing but the label', async () => {
  const { client } = makeClient({
    'GET /open-apis/im/v1/messages/': {
      items: [{
        message_id: 'om_p',
        msg_type: 'text',
        deleted: false,
        sender: { id: 'ou_a', sender_type: 'user' },
        body: { content: JSON.stringify({ text: '被引用的原文' }) },
      }],
    },
    'contact +get-user': new Error('no contact scope'),
  });
  const message = await client.getMessage('om_p');
  assert.equal(message.senderName, '');
  assert.equal(message.text, '被引用的原文');
});

test('a chat roster is read once and shared by every name lookup', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/im/v1/chats/': { items: [{ member_id: 'ou_a', name: '张三' }], has_more: false },
  });
  assert.equal(await client.getChatMemberName('oc_1', 'ou_a'), '张三');
  assert.equal(await client.getChatMemberName('oc_1', 'ou_b'), '');
  assert.equal(calls.filter((call) => call.kind === 'api').length, 1);
});

test('a roster scope denial is remembered instead of being retried per chat', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/im/v1/chats/': new LarkCliError('access denied: im:chat.members:read', {
      subtype: 'missing_scope',
      missingScopes: ['im:chat.members:read'],
    }),
  });
  await client.loadChatMemberNames('oc_1');
  await client.loadChatMemberNames('oc_2');
  assert.equal(calls.filter((call) => call.kind === 'api').length, 1);
});

test('a transient roster failure is retried for the next chat', async () => {
  const { client, calls } = makeClient({
    'GET /open-apis/im/v1/chats/': new LarkCliError('the CLI timed out', { subtype: 'network' }),
  });
  await client.loadChatMemberNames('oc_1');
  await client.loadChatMemberNames('oc_2');
  // A timeout says nothing about the scope, so the next chat still gets a try.
  assert.equal(calls.filter((call) => call.kind === 'api').length, 2);
});
