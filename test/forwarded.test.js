/**
 * Merged-forward messages.
 *
 * Feishu does not put a forwarded chat record in the message body: the body is
 * the literal string "Merged and Forwarded Message" and the record itself only
 * comes back from a message read, flattened into one list of descendants. Read
 * naively, a forward looks like an empty message — which is what produced
 * "这条消息里没有可处理的文字" for a user who had just handed the bot a whole
 * conversation. These tests pin the expansion: the rendered log, its ordering,
 * its placeholders, its budget, and the two paths that consume it (a forwarded
 * message itself, and a message that quotes one).
 */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { FeishuClient, extractText, forwardedTextFromItems, quotedTextFromMessage } from '../lib/feishu/index.js';
import { ConversationManager } from '../lib/session/manager.js';
import { SessionRegistry } from '../lib/session/registry.js';

/** Config-shaped object backed by plain values. */
function fakeConfig(values) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { get: () => value }]));
}

/**
 * Build one item of a forwarded record, in the shape the read API returns.
 *
 * @param {object} input - item facts.
 * @returns {object} the item.
 */
function forwardedItem({ id = '', upper = '', type = 'text', text = '', sender = 'ou_a', app = false, time = 0, content }) {
  return {
    message_id: id,
    upper_message_id: upper,
    msg_type: type,
    create_time: String(time),
    sender: { id: sender, sender_type: app ? 'app' : 'user' },
    body: { content: content ?? JSON.stringify({ text }) },
  };
}

/** The root of a merged forward, as the read API returns it first. */
function forwardRoot(id = 'om_fwd') {
  return forwardedItem({ id, type: 'merge_forward', content: 'Merged and Forwarded Message', sender: 'ou_owner' });
}

test('a forwarded record renders as a dated conversation, not the placeholder', () => {
  const items = [
    forwardRoot(),
    forwardedItem({ id: 'om_1', upper: 'om_fwd', text: '第一条：先看账单', sender: 'ou_a', time: 1793773025000 }),
    forwardedItem({ id: 'om_2', upper: 'om_fwd', type: 'image', sender: 'ou_b', time: 1793773100000, content: JSON.stringify({ image_key: 'img_1' }) }),
    forwardedItem({ id: 'om_3', upper: 'om_fwd', type: 'post', sender: 'cli_bot', app: true, time: 1793773200000, content: JSON.stringify({ content: [[{ tag: 'text', text: '已接手' }]] }) }),
  ];
  const text = forwardedTextFromItems(items, { names: new Map([['ou_a', '张三']]) });
  assert.match(text, /^（用户转发的飞书聊天记录，共 3 条）$/m);
  // The timestamp is local time, so the assertion pins the shape, not the zone.
  assert.match(text, /^\[\d\d-\d\d \d\d:\d\d\] 张三：第一条：先看账单$/m);
  assert.match(text, /\[图片\]/, 'an image keeps its place in the log');
  assert.match(text, /机器人：已接手/, 'a bot sender is not mistaken for a person');
  assert.doesNotMatch(text, /Merged and Forwarded Message/);
});

test('children are ordered by create_time, whatever order the read lists them in', () => {
  const items = [
    forwardRoot(),
    // The read API has no documented ordering; this one is newest-first.
    forwardedItem({ id: 'om_late', upper: 'om_fwd', text: '后说的话', time: 1793773999000 }),
    forwardedItem({ id: 'om_early', upper: 'om_fwd', text: '先说的话', time: 1793773000000 }),
  ];
  const text = forwardedTextFromItems(items);
  assert.ok(text.indexOf('先说的话') < text.indexOf('后说的话'), 'the log reads in the order it happened');
});

test('a sender with no readable name is labelled by its open_id, never guessed', () => {
  const text = forwardedTextFromItems(
    [forwardRoot(), forwardedItem({ id: 'om_1', upper: 'om_fwd', text: '原文', sender: 'ou_unknown', time: 1793773025000 })],
  );
  assert.match(text, /ou_unknown：原文/);
});

test('a record with nothing readable renders as nothing, so the caller can say so', () => {
  assert.equal(forwardedTextFromItems([]), '');
  assert.equal(forwardedTextFromItems([forwardRoot()]), '', 'a forward with no children has no content');
  const recalled = [forwardRoot(), forwardedItem({ id: 'om_x', upper: 'om_fwd', type: 'system', text: '', content: JSON.stringify({}) })];
  assert.equal(forwardedTextFromItems(recalled), '');
});

test('a long record is truncated with a notice instead of eating the turn', () => {
  const items = [forwardRoot()];
  for (let index = 0; index < 20; index += 1) {
    items.push(forwardedItem({ id: 'om_' + index, upper: 'om_fwd', text: 'x'.repeat(100), time: 1793773000000 + index * 1000 }));
  }
  const text = forwardedTextFromItems(items, { maxChars: 400 });
  assert.ok(text.length < 900, 'the budget is respected (length ' + text.length + ')');
  assert.match(text, /已截断/);
  assert.match(text, /共 20 条/);
});

test('a forward nested inside a forward keeps its place in the log', () => {
  const items = [
    forwardRoot(),
    forwardedItem({ id: 'om_say', upper: 'om_fwd', text: '看下面这段', time: 1793773000000 }),
    forwardedItem({ id: 'om_nested', upper: 'om_fwd', type: 'merge_forward', content: 'Merged and Forwarded Message', time: 1793773100000 }),
    forwardedItem({ id: 'om_inner', upper: 'om_nested', text: '里面的原话', time: 1793773200000 }),
  ];
  const text = forwardedTextFromItems(items);
  assert.match(text, /\[转发的聊天记录\]/);
  assert.ok(text.indexOf('看下面这段') < text.indexOf('[转发的聊天记录]'));
  assert.ok(text.indexOf('[转发的聊天记录]') < text.indexOf('里面的原话'));
});

test('the English body Feishu substitutes is never treated as message text', () => {
  assert.equal(quotedTextFromMessage({ msg_type: 'merge_forward', body: { content: 'Merged and Forwarded Message' } }), '');
  assert.equal(extractText({ messageType: 'merge_forward', content: 'Merged and Forwarded Message' }), '');
  assert.equal(extractText({ messageType: 'merge_message', content: 'This message was recalled' }), '');
});

test('getMessage expands a merged forward from the read it already made', async () => {
  const calls = [];
  const sdk = {
    Client: class {
      constructor() {
        this.im = {
          message: {
            get: async (payload) => {
              calls.push(payload);
              return {
                code: 0,
                data: {
                  items: [
                    forwardRoot('om_fwd'),
                    forwardedItem({ id: 'om_1', upper: 'om_fwd', text: '转发里的原话', sender: 'ou_a', time: 1793773025000 }),
                  ],
                },
              };
            },
          },
        };
        this.contact = { v3: { user: { get: async () => ({ code: 0, data: { user: { name: '张三' } } }) } } };
      }
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.ensureClient();
  const message = await client.getMessage('om_fwd');
  assert.equal(calls.length, 1, 'one read serves the whole record');
  assert.equal(calls[0].params.card_msg_content_type, 'raw_card_content');
  assert.equal(message.messageType, 'merge_forward');
  assert.equal(message.deleted, false);
  assert.match(message.text, /张三：转发里的原话/);
  assert.doesNotMatch(message.text, /Merged and Forwarded Message/);
});

test('a tenant that denies contact reads is asked once, not once per sender', async () => {
  let contactCalls = 0;
  const sdk = {
    Client: class {
      constructor() {
        this.im = {
          message: {
            get: async () => ({
              code: 0,
              data: {
                items: [
                  forwardRoot('om_fwd'),
                  forwardedItem({ id: 'om_1', upper: 'om_fwd', sender: 'ou_a', text: '甲', time: 1 }),
                  forwardedItem({ id: 'om_2', upper: 'om_fwd', sender: 'ou_b', text: '乙', time: 2 }),
                  forwardedItem({ id: 'om_3', upper: 'om_fwd', sender: 'ou_c', text: '丙', time: 3 }),
                ],
              },
            }),
          },
        };
        this.contact = {
          v3: {
            user: {
              get: async () => {
                contactCalls += 1;
                const error = new Error('Request failed with status code 400');
                error.response = { data: { code: 41050, msg: 'no user authority error' } };
                throw error;
              },
            },
          },
        };
      }
    },
    LoggerLevel: { error: 0, warn: 1, info: 2, debug: 3 },
  };
  const client = new FeishuClient({ appId: 'a', appSecret: 'b', sdk });
  await client.ensureClient();
  const first = await client.getMessage('om_fwd');
  assert.equal(contactCalls, 1, 'the first denial answers for the whole tenant');
  assert.match(first.text, /ou_a：甲/);
  const second = await client.getMessage('om_fwd');
  assert.equal(contactCalls, 1, 'later forwards do not retry a denied lookup');
  assert.match(second.text, /ou_b：乙/);
});

test('a quoted merged forward reaches the agent with its own budget', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-forward-'));
  const registry = new SessionRegistry({ directory });
  await registry.load();
  // Comfortably inside the forward budget, far outside the 1000-char quote one.
  const long = '被转发的聊天记录内容。'.repeat(300);
  const calls = [];
  const manager = new ConversationManager({
    ctx: { get: () => undefined, on: () => () => {}, agents: {} },
    config: {
      session: {
        ...fakeConfig({ idleTimeoutMin: 120, maxSessions: 20, busyMode: 'steer' }),
        context: fakeConfig({ enabled: true, guidance: '', quoted: true, quotedMaxChars: 1000, forwardMaxChars: 4000 }),
      },
      card: fakeConfig({ updateIntervalMs: 900 }),
      reaction: fakeConfig({ enabled: false }),
      attachments: fakeConfig({ enabled: false, directory: '.inbox', maxBytes: 1024 }),
    },
    registry,
    storeDir: directory,
    log: () => {},
    warn: () => {},
  });
  manager.attachFeishu({
    botName: '',
    getChatInfo: async () => ({ mode: 'p2p', name: '' }),
    async getMessage(messageId, options) {
      calls.push({ messageId, options });
      return { messageId, text: long, senderName: '张三', messageType: 'merge_forward', deleted: false };
    },
  });
  const event = { messageId: 'om_reply', chatId: 'oc_p', chatType: 'p2p', threadId: '', rootId: '', parentId: 'om_fwd', senderOpenId: 'ou_a', messageType: 'text' };
  try {
    const quoted = await manager.resolveQuoted(event);
    assert.equal(calls[0].options.forwardMaxChars, 4000, 'the read is bounded by the forward budget');
    const slot = { text: '' };
    manager.primeConversationContext({}, event, { sessionId: 's1' }, { contextSlot: slot }, quoted);
    assert.match(slot.text, /被引用消息/);
    assert.ok(slot.text.length > 1000, 'a forwarded quote uses the forward budget, not the one-message one (length ' + slot.text.length + ')');
    assert.doesNotMatch(slot.text, /已截断/, 'the whole record fits the larger budget');
  } finally {
    await registry.flush();
    await rm(directory, { recursive: true, force: true });
  }
});
