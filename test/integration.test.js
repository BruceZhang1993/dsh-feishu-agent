import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import plugin from '../index.js';

/**
 * Wrap one plain config tree so every leaf exposes the volatile `.get()`
 * interface Schemastery produces. The Host half only reads config through that
 * interface, so this is enough to mount it without a real settings service.
 *
 * @param {object} values - plain config values.
 * @returns {object} config-shaped refs.
 */
function volatileConfig(values) {
  const wrap = (value) => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, wrap(child)]));
    }
    return { get: () => value };
  };
  return wrap(values);
}

/**
 * The minimum config shape the bridge's wiring reads on mount and on `/status`.
 * No credentials: the plugin must stay offline, which is also what makes this
 * test safe to run anywhere.
 */
function unconfiguredValues() {
  return {
    connection: { appId: '', appSecret: '', domain: 'feishu', logLevel: 'warn', debug: false },
    access: { mode: 'open', allowUsers: [], allowChats: [], requireMentionInGroup: true },
    session: {},
    card: {},
    interaction: {},
    attachments: { enabled: true },
  };
}

/**
 * Build the smallest Cordis-like context the plugin's `apply` consumes.
 *
 * `webServer` is the one injected service the test cares about: it captures the
 * prefix route so a real HTTP server can exercise the handler exactly as the
 * browser does.
 *
 * @returns {{ ctx: object, routes: object[], provided: object, disposers: Function[] }} fixture.
 */
function fakeContext() {
  const routes = [];
  const provided = {};
  const disposers = [];
  const logger = () => ({ debug() {}, info() {}, warn() {}, error() {} });
  const ctx = {
    logger,
    get: () => undefined,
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
    },
    provide(name, value) {
      provided[name] = value;
    },
  };
  return { ctx, routes, provided, disposers };
}

/**
 * Answer one request through a real HTTP server.
 *
 * @param {(req: object, res: object) => Promise<void>} handler - route handler.
 * @param {string} method - HTTP method.
 * @param {string} path - request path.
 * @returns {Promise<{ status: number, body: object|null, headers: object }>} response facts.
 */
async function call(handler, method, path) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method });
    const text = await response.text();
    return {
      status: response.status,
      body: text === '' ? null : JSON.parse(text),
      headers: Object.fromEntries(response.headers.entries()),
    };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('mounting the plugin registers the settings API route even without credentials', async () => {
  const { ctx, routes, provided, disposers } = fakeContext();
  plugin.apply(ctx, volatileConfig(unconfiguredValues()));
  try {
    assert.equal(routes.length, 1, 'one prefix route is mounted');
    assert.equal(routes[0].kind, 'prefix');
    assert.equal(routes[0].path, '/api/feishu-agent');
    assert.equal(typeof routes[0].handler, 'function');
    assert.ok(provided.feishuAgent, 'the bridge service is still published');
    assert.equal(provided.feishuAgent.status().phase, 'unconfigured');
  } finally {
    for (const dispose of disposers.reverse()) await dispose();
  }
});

test('the status route answers the shape the Settings page consumes before configuring credentials', async () => {
  const { ctx, routes, disposers } = fakeContext();
  plugin.apply(ctx, volatileConfig(unconfiguredValues()));
  const route = routes[0];
  try {
    const response = await call(route.handler, 'GET', '/api/feishu-agent/status');
    assert.equal(response.status, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.match(response.headers['content-type'], /application\/json/);
    assert.equal(response.body.ok, true);
    const value = response.body.value;
    assert.equal(value.phase, 'unconfigured');
    assert.equal(value.connected, false);
    assert.equal(value.configured, false);
    assert.equal(value.appId, '');
    assert.equal(value.domain, 'feishu');
    assert.equal(value.conversations, 0);
    assert.equal(value.consoleBase, '');
    assert.equal(typeof value.checkedAt, 'number');
    assert.match(value.version, /^\d+\.\d+\.\d+/);
  } finally {
    for (const dispose of disposers.reverse()) await dispose();
  }
});

test('permission and reconnect routes reject an unconfigured app with a typed error', async () => {
  const { ctx, routes, disposers } = fakeContext();
  plugin.apply(ctx, volatileConfig(unconfiguredValues()));
  const route = routes[0];
  try {
    for (const path of ['/api/feishu-agent/permissions/check', '/api/feishu-agent/permissions/apply', '/api/feishu-agent/reconnect']) {
      const response = await call(route.handler, 'POST', path);
      assert.equal(response.status, 400, path);
      assert.equal(response.body.ok, false);
      assert.equal(response.body.error.code, 'not-configured');
      assert.equal(typeof response.body.error.message, 'string');
    }
  } finally {
    for (const dispose of disposers.reverse()) await dispose();
  }
});

test('unknown routes are 404 and known routes reject the wrong method', async () => {
  const { ctx, routes, disposers } = fakeContext();
  plugin.apply(ctx, volatileConfig(unconfiguredValues()));
  const route = routes[0];
  try {
    const missing = await call(route.handler, 'GET', '/api/feishu-agent/nope');
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, 'not-found');

    const wrong = await call(route.handler, 'GET', '/permissions/check');
    assert.equal(wrong.status, 405);
    assert.equal(wrong.body.error.code, 'method-not-allowed');
    assert.equal(wrong.headers.allow, 'POST');
  } finally {
    for (const dispose of disposers.reverse()) await dispose();
  }
});

test('disposing the plugin removes the settings API route', async () => {
  const { ctx, routes, disposers } = fakeContext();
  plugin.apply(ctx, volatileConfig(unconfiguredValues()));
  assert.equal(routes.length, 1);
  for (const dispose of disposers.reverse()) await dispose();
  assert.equal(routes.length, 0);
});
