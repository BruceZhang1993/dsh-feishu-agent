/**
 * Access-refusal store and the Settings routes built on it.
 *
 * The interesting part is not the JSON file but the contract around it: a
 * refusal must be remembered *once per person and place* (a chatty stranger in
 * an unlisted group must not push everyone else out of a bounded list), and the
 * one-click allow must write both lists that `allowlist` mode requires — a group
 * message is refused by the chat list as well, so allowing only the sender would
 * look like it worked and change nothing.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { AccessEventStore, ACCESS_EVENT_LIMIT, accessEventId } from '../lib/access-events.js';
import plugin from '../index.js';

/**
 * Build one store in a throwaway directory.
 * @param {object} [options] - overrides.
 * @returns {Promise<{ store: AccessEventStore, directory: string, cleanup: () => Promise<void> }>} fixture.
 */
async function makeStore(options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-access-'));
  const store = new AccessEventStore({ directory, ...options });
  return {
    store,
    directory,
    // Persisting is fire-and-forget by design (a refusal must never wait on
    // disk), so the cleanup drains the queue first: removing the directory
    // while a write is still renaming into it fails with ENOTEMPTY.
    cleanup: async () => {
      await store.flush();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test('a refusal is keyed by chat and sender, so repeats update one row', async () => {
  let clock = 1000;
  const { store, cleanup } = await makeStore({ now: () => clock });
  try {
    const first = store.record({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: 'ou_a', reason: 'not-allowlisted', text: 'hi' });
    clock = 2000;
    const second = store.record({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: 'ou_a', reason: 'not-allowlisted', text: 'again' });
    assert.equal(store.size, 1, 'one row per person and place, not per message');
    assert.equal(second.count, 2);
    assert.equal(second.at, 1000, 'the first sighting is kept');
    assert.equal(second.lastAt, 2000);
    assert.equal(second.text, 'again', 'the preview follows the newest message');
    assert.equal(accessEventId({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: 'ou_a' }), first.id);
  } finally {
    await cleanup();
  }
});

test('the same person in a different chat is a different row', async () => {
  const { store, cleanup } = await makeStore();
  try {
    store.record({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: 'ou_a' });
    store.record({ chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_a', reason: 'chat-not-allowlisted' });
    assert.equal(store.size, 2);
  } finally {
    await cleanup();
  }
});

test('the list is bounded and drops the least recently seen rows', async () => {
  let clock = 0;
  const { store, cleanup } = await makeStore({ limit: 2, now: () => clock });
  try {
    for (const name of ['a', 'b', 'c']) {
      clock += 10;
      store.record({ chatType: 'p2p', chatId: `oc_${name}`, senderOpenId: `ou_${name}` });
    }
    assert.equal(store.size, 2);
    assert.deepEqual(store.list().map((row) => row.senderOpenId), ['ou_c', 'ou_b']);
  } finally {
    await cleanup();
  }
});

test('an event without a chat or sender is not stored', async () => {
  const { store, cleanup } = await makeStore();
  try {
    assert.equal(store.record({ chatType: 'p2p', chatId: '', senderOpenId: 'ou_a' }), null);
    assert.equal(store.record({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: '' }), null);
    assert.equal(store.size, 0);
  } finally {
    await cleanup();
  }
});

test('rows survive a reload, and names filled in later are persisted', async () => {
  const { store, directory, cleanup } = await makeStore();
  try {
    const row = store.record({ chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_a', reason: 'chat-not-allowlisted' });
    store.enrich(row.id, { senderName: '张三', chatName: '研发群' });
    await store.flush();
    const reopened = new AccessEventStore({ directory });
    await reopened.load();
    const [loaded] = reopened.list();
    assert.equal(loaded.senderName, '张三');
    assert.equal(loaded.chatName, '研发群');
    assert.equal(loaded.reason, 'chat-not-allowlisted');
  } finally {
    await cleanup();
  }
});

test('a corrupt file is tolerated and the store starts empty', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-access-'));
  const warnings = [];
  try {
    await writeFile(join(directory, 'access-events.json'), '{not json', 'utf8');
    const store = new AccessEventStore({ directory, warn: (message) => warnings.push(message) });
    await store.load();
    assert.equal(store.size, 0);
    assert.equal(warnings.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('remove and clear answer what they removed', async () => {
  const { store, cleanup } = await makeStore();
  try {
    const row = store.record({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: 'ou_a' });
    assert.ok(store.remove(row.id));
    assert.equal(store.remove(row.id), undefined);
    store.record({ chatType: 'p2p', chatId: 'oc_p', senderOpenId: 'ou_a' });
    assert.equal(store.clear(), 1);
    assert.equal(store.size, 0);
  } finally {
    await cleanup();
  }
});

// ── the routes, mounted on the real plugin ──────────────────────────────────

/**
 * Mount the plugin with a Host that owns both `webServer` and `settings`.
 *
 * The settings stub records every mutate call, which is exactly what the
 * one-click allow has to go through: the allowlist is profile configuration,
 * not page state. Refusals are seeded through the store's own file so the
 * plugin loads them the way it would after a restart.
 *
 * @param {object} [options] - fixture options.
 * @param {object[]} [options.events] - refusal rows already on disk.
 * @param {object} [options.access] - access config values.
 * @param {boolean} [options.settings] - whether the Host serves a settings service.
 * @returns {Promise<{ route: object, writes: object[], directory: string, dispose: () => Promise<void> }>} fixture.
 */
async function mountPlugin({ events = [], access = {}, settings: withSettings = true } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'feishu-home-'));
  const previousHome = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  const directory = join(home, 'feishu-agent');
  await mkdir(directory, { recursive: true });
  if (events.length > 0) {
    await writeFile(join(directory, 'access-events.json'), JSON.stringify({ version: 1, events }), 'utf8');
  }
  const routes = [];
  const writes = [];
  const settings = withSettings
    ? { async mutate(ns, ops) { writes.push({ ns, ops }); } }
    : undefined;
  const values = {
    connection: { enabled: true, appId: '', appSecret: '', domain: 'feishu', logLevel: 'warn', debug: false },
    access: { mode: 'allowlist', allowUsers: [], allowChats: [], requireMentionInGroup: true, ...access },
    session: {},
    card: {},
    interaction: {},
    attachments: { enabled: true },
  };
  const wrap = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, wrap(child)]))
      : { get: () => value };
  const disposers = [];
  const ctx = {
    logger: () => ({ debug() {}, info() {}, warn() {}, error() {} }),
    get: (name) => (name === 'settings' ? settings : undefined),
    effect(factory) {
      const dispose = factory();
      const fn = typeof dispose === 'function' ? dispose : () => {};
      disposers.push(fn);
      return fn;
    },
    inject(dependencies, callback) {
      if (dependencies.includes('webServer')) {
        callback({
          ...ctx,
          webServer: {
            register(route) {
              routes.push(route);
              return () => {
                const index = routes.indexOf(route);
                if (index >= 0) routes.splice(index, 1);
              };
            },
          },
        });
      }
      // The Host publishes `settings` through a scoped child, which is how the
      // plugin captures the service its allow button writes through.
      if (dependencies.includes('settings') && settings !== undefined) {
        // The plugin subscribes to settings events on the same child; the
        // fixture only needs the mutation channel this feature writes through.
        callback({ ...ctx, settings, on: () => () => {} });
      }
    },
    provide() {},
  };
  plugin.apply(ctx, wrap(values));
  return {
    route: routes[0],
    writes,
    directory,
    dispose: async () => {
      for (const dispose of disposers.reverse()) await dispose();
      if (previousHome === undefined) delete process.env.DSH_HOME;
      else process.env.DSH_HOME = previousHome;
      await rm(home, { recursive: true, force: true });
    },
  };
}

/**
 * Call one route through a real HTTP server.
 * @param {object} handler - route handler.
 * @param {string} method - HTTP method.
 * @param {string} path - request path.
 * @returns {Promise<{ status: number, body: object }>} the answer.
 */
async function callRoute(handler, method, path) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method });
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

/**
 * Build one stored row as the inbound path would leave it.
 * @param {object} [overrides] - row fields to override.
 * @returns {object} the row.
 */
function storedRow(overrides = {}) {
  return {
    id: 'p2p:oc_p:ou_a',
    at: 1,
    lastAt: 2,
    count: 1,
    chatType: 'p2p',
    chatId: 'oc_p',
    chatName: '',
    senderOpenId: 'ou_a',
    senderName: '',
    messageId: 'om_1',
    reason: 'not-allowlisted',
    text: '你好',
    ...overrides,
  };
}

test('the events route reports the mode and the rows already on disk', async () => {
  const fixture = await mountPlugin({ events: [storedRow()] });
  try {
    const answer = await callRoute(fixture.route.handler, 'GET', '/api/feishu-agent/access/events');
    assert.equal(answer.status, 200);
    assert.equal(answer.body.ok, true);
    assert.equal(answer.body.value.mode, 'allowlist');
    assert.equal(answer.body.value.events.length, 1);
    assert.equal(answer.body.value.events[0].senderOpenId, 'ou_a');
    assert.ok(String(answer.body.value.file).endsWith('access-events.json'));
  } finally {
    await fixture.dispose();
  }
});

test('allowing a private-chat refusal writes only the user list', async () => {
  const fixture = await mountPlugin({ events: [storedRow()] });
  try {
    const answer = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow?id=p2p%3Aoc_p%3Aou_a');
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(fixture.writes.length, 1);
    const [write] = fixture.writes;
    assert.equal(write.ns, 'feishu-agent');
    assert.deepEqual(write.ops, [{ op: 'set', path: ['access', 'allowUsers'], value: ['feishu:ou_a'] }]);
    assert.deepEqual(answer.body.value.events, []);
    assert.equal(answer.body.value.allowed.chatId, '', 'a direct chat has no chat to allow');
    assert.equal(answer.body.value.allowed.alreadyPresent, false);
  } finally {
    await fixture.dispose();
  }
});

test('allowing a group refusal writes both lists and clears the row', async () => {
  const row = storedRow({ id: 'group:oc_g:ou_a', chatType: 'group', chatId: 'oc_g', reason: 'chat-not-allowlisted' });
  const fixture = await mountPlugin({ events: [row] });
  try {
    const answer = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow?id=group%3Aoc_g%3Aou_a');
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const paths = fixture.writes[0].ops.map((op) => op.path.join('.')).sort();
    assert.deepEqual(paths, ['access.allowChats', 'access.allowUsers']);
    assert.deepEqual(fixture.writes[0].ops.find((op) => op.path[1] === 'allowUsers').value, ['feishu:ou_a']);
    assert.deepEqual(fixture.writes[0].ops.find((op) => op.path[1] === 'allowChats').value, ['feishu:chat:oc_g']);
    assert.deepEqual(answer.body.value.events, []);
    assert.equal(answer.body.value.allowed.chatId, 'oc_g');
  } finally {
    await fixture.dispose();
  }
});

test('a sender already listed is not written twice, only the missing chat is', async () => {
  const row = storedRow({ id: 'group:oc_g:ou_a', chatType: 'group', chatId: 'oc_g', reason: 'chat-not-allowlisted' });
  const fixture = await mountPlugin({ events: [row], access: { allowUsers: ['ou_a'] } });
  try {
    const answer = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow?id=group%3Aoc_g%3Aou_a');
    assert.equal(answer.status, 200);
    assert.deepEqual(fixture.writes[0].ops, [{ op: 'set', path: ['access', 'allowChats'], value: ['feishu:chat:oc_g'] }]);
    assert.equal(answer.body.value.allowed.alreadyPresent, false);
  } finally {
    await fixture.dispose();
  }
});

test('a prefixed entry counts as already allowed', async () => {
  const row = storedRow({ id: 'group:oc_g:ou_a', chatType: 'group', chatId: 'oc_g', reason: 'chat-not-allowlisted' });
  const fixture = await mountPlugin({
    events: [row],
    access: { allowUsers: ['feishu:ou_a'], allowChats: ['feishu:chat:oc_g'] },
  });
  try {
    const answer = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow?id=group%3Aoc_g%3Aou_a');
    assert.equal(answer.status, 200);
    assert.equal(fixture.writes.length, 0, 'nothing to write, so nothing is written');
    assert.equal(answer.body.value.allowed.alreadyPresent, true);
    assert.deepEqual(answer.body.value.events, [], 'the row is still cleared');
  } finally {
    await fixture.dispose();
  }
});

test('a Host without a settings service refuses instead of pretending', async () => {
  const fixture = await mountPlugin({ events: [storedRow()], settings: false });
  try {
    const answer = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow?id=p2p%3Aoc_p%3Aou_a');
    assert.equal(answer.status, 503);
    assert.equal(answer.body.error.code, 'settings-unavailable');
  } finally {
    await fixture.dispose();
  }
});

test('missing and unknown ids are typed errors', async () => {
  const fixture = await mountPlugin();
  try {
    const missing = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow');
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'missing-id');
    const unknown = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/allow?id=nope');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, 'event-not-found');
  } finally {
    await fixture.dispose();
  }
});

test('dismiss clears one row and clear empties the list', async () => {
  const rows = [storedRow(), storedRow({ id: 'group:oc_g:ou_b', chatType: 'group', chatId: 'oc_g', senderOpenId: 'ou_b' })];
  const fixture = await mountPlugin({ events: rows });
  try {
    const dismissed = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/dismiss?id=p2p%3Aoc_p%3Aou_a');
    assert.equal(dismissed.status, 200);
    assert.deepEqual(dismissed.body.value.events.map((row) => row.senderOpenId), ['ou_b']);
    const cleared = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/clear');
    assert.equal(cleared.status, 200);
    assert.deepEqual(cleared.body.value.events, []);
  } finally {
    await fixture.dispose();
  }
});

test('dismiss is idempotent for a row another tab already removed', async () => {
  const fixture = await mountPlugin({ events: [storedRow()] });
  try {
    await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/dismiss?id=p2p%3Aoc_p%3Aou_a');
    const again = await callRoute(fixture.route.handler, 'POST', '/api/feishu-agent/access/dismiss?id=p2p%3Aoc_p%3Aou_a');
    assert.equal(again.status, 200);
    assert.deepEqual(again.body.value.events, []);
  } finally {
    await fixture.dispose();
  }
});

test('the store defaults to the documented limit', () => {
  const store = new AccessEventStore({ directory: '/tmp/unused-feishu-limit' });
  assert.equal(store.limit, ACCESS_EVENT_LIMIT);
});
