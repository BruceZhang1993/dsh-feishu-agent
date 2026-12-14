/**
 * Sender display names on paths that have no contact scope.
 *
 * A one-click created app carries `im:message:readonly` and `im:chat:readonly`,
 * never `contact:user.base:readonly`. The message read names its sender when
 * asked (`with_sender_name`), and the chat member list names the roster, so a
 * refusal row or a quoted message can still read like Feishu instead of a bare
 * open_id. These tests pin both sources and the fallbacks, at the CLI boundary
 * the bridge now speaks.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { LarkCliError } from '../lib/lark/cli.js';
import { FeishuCliClient } from '../lib/lark/client.js';
import { fakeRunner } from './helpers/fake-cli.js';

/**
 * Build a client over a scripted CLI.
 * @param {object} routes - route table.
 * @returns {{ client: FeishuCliClient, calls: object[] }} the client and its call log.
 */
function clientWith(routes) {
  const { runner, calls } = fakeRunner({ routes });
  const client = new FeishuCliClient({ runner, executable: '/fake/bin/lark-cli' });
  return { client, calls };
}

/** One message item as the open platform returns it. */
function messageItem(overrides = {}) {
  return {
    message_id: 'om_1',
    chat_id: 'oc_g',
    msg_type: 'text',
    deleted: false,
    sender: { id: 'ou_a', sender_type: 'user' },
    body: { content: JSON.stringify({ text: '原文' }) },
    ...overrides,
  };
}

test('the message read names its sender without the contact scope', async () => {
  const { client, calls } = clientWith({
    'GET /open-apis/im/v1/messages/': { items: [messageItem({ sender: { id: 'ou_a', sender_type: 'user', sender_name: '叶守成' } })] },
    'contact +get-user': new Error('the contact API must not be asked'),
  });
  const message = await client.getMessage('om_1');
  assert.equal(message.senderName, '叶守成');
  assert.equal(calls[0].options.params.with_sender_name, true);
  assert.equal(calls.filter((call) => call.kind === 'run').length, 0, 'the read already named the sender');
});

test('a localized sender name is used when the flat field is absent', async () => {
  const { client } = clientWith({
    'GET /open-apis/im/v1/messages/': {
      items: [messageItem({ sender: { id: 'ou_a', sender_type: 'user', sender_i18n_names: { zh_cn: '张风' } } })],
    },
    'contact +get-user': new Error('the contact API must not be asked'),
  });
  const message = await client.getMessage('om_1');
  // A payload that only carries the localized map is still labelled, rather than
  // falling back to a bare open_id.
  assert.equal(message.senderName, '张风');
});

test('getSenderName reads one message and returns the sender', async () => {
  const { client, calls } = clientWith({
    'GET /open-apis/im/v1/messages/': { items: [messageItem({ sender: { id: 'ou_a', sender_type: 'user', sender_name: '叶守成' } })] },
  });
  assert.equal(await client.getSenderName('om_1'), '叶守成');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/open-apis/im/v1/messages/om_1');
  assert.equal(calls[0].options.params.with_sender_name, true);
  assert.equal(await client.getSenderName(''), '', 'no id, no read');
});

test('getSenderName reports nothing when the read is refused', async () => {
  const { client } = clientWith({
    'GET /open-apis/im/v1/messages/': new LarkCliError('bot is not in the chat', { code: 230002 }),
  });
  // A refusal costs the label, never the caller: a refusal row still renders.
  assert.equal(await client.getSenderName('om_1'), '');
});

test('the member list names a sender on a later page, and the roster is cached', async () => {
  const pages = new Map([
    ['', { items: [{ member_id: 'ou_other', name: '李静' }], has_more: true, page_token: 'page-2' }],
    ['page-2', { items: [{ member_id: 'ou_a', name: '叶守成' }, { member_id: 'ou_b', name: '' }], has_more: false }],
  ]);
  const { client, calls } = clientWith({
    'GET /open-apis/im/v1/chats/': (_method, _path, options) => pages.get(options.params.page_token ?? ''),
  });
  assert.equal(await client.getChatMemberName('oc_g', 'ou_a'), '叶守成');
  assert.equal(calls.length, 2, 'the list is paged until the member is found');
  assert.equal(calls[1].options.params.page_token, 'page-2');
  assert.equal(await client.getChatMemberName('oc_g', 'ou_a'), '叶守成');
  assert.equal(calls.length, 2, 'a second lookup reuses the cached roster');
  assert.equal(await client.getChatMemberName('oc_g', 'ou_missing'), '', 'a miss is answered by the same roster');
  assert.equal(calls.length, 2, 'a miss does not trigger a third read');
});

test('a denied member list is asked once and then answered with an empty name', async () => {
  const { client, calls } = clientWith({
    'GET /open-apis/im/v1/chats/': new LarkCliError('no permission', { code: 99991672 }),
  });
  assert.equal(await client.getChatMemberName('oc_g', 'ou_a'), '');
  assert.equal(await client.getChatMemberName('oc_g', 'ou_b'), '');
  assert.equal(calls.length, 1, 'one denial answers for every later sender');
});

test('a member-list envelope denial is remembered too', async () => {
  const { client, calls } = clientWith({
    'GET /open-apis/im/v1/chats/': new LarkCliError('no permission', { subtype: 'app_scope_not_applied' }),
  });
  assert.equal(await client.getChatMemberName('oc_g', 'ou_a'), '');
  assert.equal(await client.getChatMemberName('oc_g', 'ou_a'), '');
  assert.equal(calls.length, 1);
});

test('a forwarded record uses the names the read already carries', async () => {
  const { client, calls } = clientWith({
    'GET /open-apis/im/v1/messages/': {
      items: [
        {
          message_id: 'om_fwd',
          msg_type: 'merge_forward',
          sender: { id: 'ou_owner', sender_type: 'user', sender_name: '王五' },
          body: { content: 'Merged and Forwarded Message' },
        },
        {
          message_id: 'om_child',
          upper_message_id: 'om_fwd',
          msg_type: 'text',
          create_time: '1793773025000',
          sender: { id: 'ou_a', sender_type: 'user', sender_name: '张三' },
          body: { content: JSON.stringify({ text: '转发里的原话' }) },
        },
      ],
    },
  });
  const message = await client.getMessage('om_fwd');
  assert.match(message.text, /张三：转发里的原话/);
  assert.equal(calls.length, 1, 'no contact lookup is needed for either sender');
});
