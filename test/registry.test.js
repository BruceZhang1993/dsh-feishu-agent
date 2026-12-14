import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { SessionRegistry, checkAccess, conversationKeyFor } from '../lib/session/registry.js';

/**
 * Run one test body against a fresh temporary directory.
 *
 * Every registry schedules asynchronous writes, so the helper flushes each
 * registry the body created before deleting the directory; removing it earlier
 * races the writer and produces a spurious ENOTEMPTY.
 *
 * @param {(context: { directory: string, make: () => Promise<SessionRegistry> }) => Promise<void>} body - the test.
 * @returns {Promise<void>}
 */
async function withDirectory(body) {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  const created = [];
  try {
    await body({
      directory,
      async make(options = {}) {
        const registry = new SessionRegistry({ directory, ...options });
        created.push(registry);
        await registry.load();
        return registry;
      },
    });
  } finally {
    for (const registry of created) await registry.flush();
    await rm(directory, { recursive: true, force: true });
  }
}

test('a private chat is keyed by sender, so one user is one conversation', () => {
  const first = conversationKeyFor({ chatType: 'p2p', chatId: 'oc_1', senderOpenId: 'ou_a', messageId: 'om_1' });
  const second = conversationKeyFor({ chatType: 'p2p', chatId: 'oc_1', senderOpenId: 'ou_a', messageId: 'om_2' });
  assert.equal(first.key, 'p2p:ou_a');
  assert.equal(second.key, first.key);
});

test('a group topic is keyed by thread, so replies in one topic share a conversation', () => {
  const first = conversationKeyFor({
    chatType: 'group',
    chatId: 'oc_g',
    senderOpenId: 'ou_a',
    threadId: 'omt_1',
    messageId: 'om_1',
  });
  const second = conversationKeyFor({
    chatType: 'group',
    chatId: 'oc_g',
    senderOpenId: 'ou_b',
    threadId: 'omt_1',
    messageId: 'om_9',
  });
  assert.equal(first.key, 'thread:omt_1');
  assert.equal(second.key, first.key);
  assert.equal(first.kind, 'thread');
});

test('a fresh @ in a group without a topic starts its own conversation', () => {
  const first = conversationKeyFor({ chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_a', messageId: 'om_1' });
  const second = conversationKeyFor({ chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_a', messageId: 'om_2' });
  assert.equal(first.key, 'root:oc_g:om_1');
  assert.equal(second.key, 'root:oc_g:om_2');
  assert.notEqual(first.key, second.key);
  assert.equal(first.kind, 'root');
});

test('two users in the same group do not share a topic conversation key when they are separate topics', () => {
  const first = conversationKeyFor({ chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_a', threadId: 'omt_a' });
  const second = conversationKeyFor({ chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_b', threadId: 'omt_b' });
  assert.notEqual(first.key, second.key);
});

test('open mode admits anyone', () => {
  const verdict = checkAccess({ mode: 'open' }, { chatType: 'p2p', senderOpenId: 'ou_x', chatId: 'oc_1' });
  assert.equal(verdict.allowed, true);
});

test('allowlist mode admits a listed user and refuses everyone else', () => {
  const access = { mode: 'allowlist', allowUsers: ['feishu:ou_a', 'ou_b'], allowChats: [] };
  assert.equal(checkAccess(access, { chatType: 'p2p', senderOpenId: 'ou_a', chatId: 'c' }).allowed, true);
  assert.equal(checkAccess(access, { chatType: 'p2p', senderOpenId: 'ou_b', chatId: 'c' }).allowed, true);
  const refused = checkAccess(access, { chatType: 'p2p', senderOpenId: 'ou_z', chatId: 'c' });
  assert.equal(refused.allowed, false);
  assert.equal(refused.reason, 'not-allowlisted');
});

test('allowlist mode needs both the group and the sender in a group chat', () => {
  const access = { mode: 'allowlist', allowUsers: ['ou_member'], allowChats: ['feishu:chat:oc_g'] };
  const group = (senderOpenId, chatId) => checkAccess(access, { chatType: 'group', senderOpenId, chatId });

  assert.equal(group('ou_member', 'oc_g').allowed, true, 'listed sender in a listed group');
  const stranger = group('ou_outsider', 'oc_g');
  assert.equal(stranger.allowed, false, 'a listed group does not vouch for every member');
  assert.equal(stranger.reason, 'sender-not-allowlisted');

  const unlistedChat = group('ou_member', 'oc_other');
  assert.equal(unlistedChat.allowed, false, 'a listed sender still needs the group listed');
  assert.equal(unlistedChat.reason, 'chat-not-allowlisted');

  const both = group('ou_outsider', 'oc_other');
  assert.equal(both.allowed, false);
  assert.equal(both.reason, 'chat-not-allowlisted');
});

test('an empty allowlists refuse every group message', () => {
  const access = { mode: 'allowlist', allowUsers: [], allowChats: [] };
  const verdict = checkAccess(access, { chatType: 'group', senderOpenId: 'ou_any', chatId: 'oc_g' });
  assert.equal(verdict.allowed, false);
});

test('bindings survive a reload, so a restart resumes the same session', async () => {
  await withDirectory(async ({ make }) => {
    const first = await make();
    first.set({
      key: 'p2p:ou_a',
      sessionId: 'session-1',
      kind: 'p2p',
      chatId: 'oc_1',
      ownerOpenId: 'ou_a',
      workspace: '/tmp',
      provider: 'model-pool',
      model: 'deepseek-v4.1-flash',
      reasoningEffort: 'high',
      agentPreset: 'ptc',
      lastActiveAt: 1000,
      createdAt: 1000,
      turnCount: 3,
    });
    await first.flush();

    const second = await make();
    const restored = second.get('p2p:ou_a');
    assert.equal(restored.sessionId, 'session-1');
    assert.equal(restored.model, 'deepseek-v4.1-flash');
    assert.equal(restored.reasoningEffort, 'high');
    assert.equal(restored.agentPreset, 'ptc');
    assert.equal(restored.turnCount, 3);
  });
});

test('a corrupt store degrades to empty instead of crashing the bridge', async () => {
  await withDirectory(async ({ directory }) => {
    const warnings = [];
    await writeFile(join(directory, 'sessions.json'), '{not json', 'utf8');
    const registry = new SessionRegistry({ directory, warn: (message) => warnings.push(message) });
    await registry.load();
    assert.equal(registry.size, 0);
    assert.equal(warnings.length, 1);
    await registry.flush();
  });
});

test('the idle sweep releases only conversations past the limit', async () => {
  await withDirectory(async ({ make }) => {
    const registry = await make();
    const now = 10_000_000;
    registry.set({ key: 'old', sessionId: 's1', lastActiveAt: now - 3 * 60 * 60 * 1000 });
    registry.set({ key: 'new', sessionId: 's2', lastActiveAt: now - 60_000 });
    const dropped = registry.sweep(120, now);
    assert.deepEqual(dropped.map((binding) => binding.key), ['old']);
    assert.equal(registry.get('new').sessionId, 's2');
  });
});

test('listing idle bindings leaves the conversation → session link intact', async () => {
  await withDirectory(async ({ make }) => {
    const registry = await make();
    const now = 10_000_000;
    registry.set({ key: 'old', sessionId: 's1', lastActiveAt: now - 3 * 60 * 60 * 1000 });
    const idle = registry.idleBindings(120, now);
    assert.deepEqual(idle.map((binding) => binding.key), ['old']);
    // The link survives: this is the record that the next message resumes.
    assert.equal(registry.get('old').sessionId, 's1');
  });
});

test('an idle timeout of zero disables the sweep', async () => {
  await withDirectory(async ({ make }) => {
    const registry = await make();
    registry.set({ key: 'old', sessionId: 's1', lastActiveAt: 0 });
    assert.deepEqual(registry.sweep(0, Number.MAX_SAFE_INTEGER), []);
  });
});

test('evicting the oldest frees exactly one slot and keeps the newest', async () => {
  await withDirectory(async ({ make }) => {
    const registry = await make();
    registry.set({ key: 'a', sessionId: 's1', lastActiveAt: 100 });
    registry.set({ key: 'b', sessionId: 's2', lastActiveAt: 300 });
    registry.set({ key: 'c', sessionId: 's3', lastActiveAt: 200 });
    const evicted = registry.evictOldest('c');
    assert.equal(evicted.key, 'a');
    assert.equal(registry.size, 2);
    assert.ok(registry.get('b'));
    assert.ok(registry.get('c'));
  });
});

test('the store file is written atomically enough to always parse', async () => {
  await withDirectory(async ({ directory, make }) => {
    const registry = await make();
    for (let index = 0; index < 20; index += 1) {
      registry.set({ key: `k${index}`, sessionId: `s${index}` });
    }
    await registry.flush();
    const raw = await readFile(join(directory, 'sessions.json'), 'utf8');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.bindings.length, 20);
  });
});

test('a failed write is reported and leaves the previous file readable', async () => {
  await withDirectory(async ({ directory, make }) => {
    const registry = await make();
    registry.set({ key: 'a', sessionId: 's1' });
    await registry.flush();
    const before = JSON.parse(await readFile(join(directory, 'sessions.json'), 'utf8'));

    // Making the directory read-only makes the temp-file write fail.
    const { chmod } = await import('node:fs/promises');
    await chmod(directory, 0o500);
    try {
      registry.set({ key: 'b', sessionId: 's2' });
      await registry.flush();
    } finally {
      await chmod(directory, 0o700);
    }
    const after = JSON.parse(await readFile(join(directory, 'sessions.json'), 'utf8'));
    assert.equal(after.bindings.length, before.bindings.length);
    // The in-memory map still holds the change: persistence failure is not data loss.
    assert.equal(registry.get('b').sessionId, 's2');
  });
});
