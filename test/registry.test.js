import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { SessionRegistry, checkAccess, conversationKeyFor } from '../lib/session/registry.js';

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

test('allowlist mode admits a listed group regardless of sender', () => {
  const access = { mode: 'allowlist', allowUsers: [], allowChats: ['feishu:chat:oc_g'] };
  assert.equal(checkAccess(access, { chatType: 'group', senderOpenId: 'ou_any', chatId: 'oc_g' }).allowed, true);
  assert.equal(checkAccess(access, { chatType: 'group', senderOpenId: 'ou_any', chatId: 'oc_other' }).allowed, false);
});

test('bindings survive a reload, so a restart resumes the same session', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  try {
    const first = new SessionRegistry({ directory });
    await first.load();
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

    const second = new SessionRegistry({ directory });
    await second.load();
    const restored = second.get('p2p:ou_a');
    assert.equal(restored.sessionId, 'session-1');
    assert.equal(restored.model, 'deepseek-v4.1-flash');
    assert.equal(restored.reasoningEffort, 'high');
    assert.equal(restored.agentPreset, 'ptc');
    assert.equal(restored.turnCount, 3);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a corrupt store degrades to empty instead of crashing the bridge', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  try {
    const warnings = [];
    const registry = new SessionRegistry({ directory, warn: (message) => warnings.push(message) });
    const { writeFile, mkdir } = await import('node:fs/promises');
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'sessions.json'), '{not json', 'utf8');
    await registry.load();
    assert.equal(registry.size, 0);
    assert.equal(warnings.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('the idle sweep releases only conversations past the limit', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  try {
    const registry = new SessionRegistry({ directory });
    await registry.load();
    const now = 10_000_000;
    registry.set({ key: 'old', sessionId: 's1', lastActiveAt: now - 3 * 60 * 60 * 1000 });
    registry.set({ key: 'new', sessionId: 's2', lastActiveAt: now - 60_000 });
    const dropped = registry.sweep(120, now);
    assert.deepEqual(dropped.map((binding) => binding.key), ['old']);
    assert.equal(registry.get('new').sessionId, 's2');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('an idle timeout of zero disables the sweep', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  try {
    const registry = new SessionRegistry({ directory });
    await registry.load();
    registry.set({ key: 'old', sessionId: 's1', lastActiveAt: 0 });
    assert.deepEqual(registry.sweep(0, Number.MAX_SAFE_INTEGER), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('evicting the oldest frees exactly one slot and keeps the newest', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  try {
    const registry = new SessionRegistry({ directory });
    await registry.load();
    registry.set({ key: 'a', sessionId: 's1', lastActiveAt: 100 });
    registry.set({ key: 'b', sessionId: 's2', lastActiveAt: 300 });
    registry.set({ key: 'c', sessionId: 's3', lastActiveAt: 200 });
    const evicted = registry.evictOldest('c');
    assert.equal(evicted.key, 'a');
    assert.equal(registry.size, 2);
    assert.ok(registry.get('b'));
    assert.ok(registry.get('c'));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('the store file is written atomically enough to always parse', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-'));
  try {
    const registry = new SessionRegistry({ directory });
    await registry.load();
    for (let index = 0; index < 20; index += 1) {
      registry.set({ key: `k${index}`, sessionId: `s${index}` });
    }
    await registry.flush();
    const raw = await readFile(join(directory, 'sessions.json'), 'utf8');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.bindings.length, 20);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
