import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { API_PREFIX, ApiError, createApiHandler, mountApi } from '../lib/http-api.js';

/** The route table, mirrored here so the tests state the contract explicitly. */
const ROUTES = [
  { path: '/status', method: 'GET', key: 'status', value: { phase: 'connected', connected: true } },
  { path: '/permissions/check', method: 'POST', key: 'check', value: { complete: true, missingRequired: [] } },
  { path: '/permissions/apply', method: 'POST', key: 'apply', value: { applied: true, code: 'applied' } },
  { path: '/reconnect', method: 'POST', key: 'reconnect', value: { accepted: true, status: { phase: 'connecting' } } },
  { path: '/access/events', method: 'GET', key: 'accessEvents', value: { mode: 'allowlist', events: [] } },
  { path: '/access/allow', method: 'POST', key: 'allowAccessEvent', value: { allowed: {}, events: [] } },
  { path: '/access/dismiss', method: 'POST', key: 'dismissAccessEvent', value: { events: [] } },
  { path: '/access/clear', method: 'POST', key: 'clearAccessEvents', value: { events: [] } },
];

/**
 * Build one full set of API dependencies, recording which one was called.
 * @param {object} [overrides] - replacements for individual dependencies.
 * @returns {{ dependencies: object, calls: string[] }} the dependencies and the call log.
 */
function makeDependencies(overrides = {}) {
  const calls = [];
  const record = (name, value) => async () => {
    calls.push(name);
    return value;
  };
  const dependencies = {
    status: record('status', ROUTES[0].value),
    check: record('check', ROUTES[1].value),
    apply: record('apply', ROUTES[2].value),
    reconnect: record('reconnect', ROUTES[3].value),
    accessEvents: record('accessEvents', ROUTES[4].value),
    allowAccessEvent: record('allowAccessEvent', ROUTES[5].value),
    dismissAccessEvent: record('dismissAccessEvent', ROUTES[6].value),
    clearAccessEvents: record('clearAccessEvents', ROUTES[7].value),
    ...overrides,
  };
  return { dependencies, calls };
}

/**
 * Run one handler behind a real HTTP server on a random loopback port.
 * @param {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>} handler - request handler.
 * @param {(base: string) => Promise<unknown>} run - test body.
 * @returns {Promise<unknown>} whatever `run` returns.
 */
async function withServer(handler, run) {
  const server = http.createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    return await run(base);
  } finally {
    // Idle keep-alive sockets would otherwise hold `close` open.
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

/**
 * Fetch one API response and decode its JSON body.
 * @param {string} base - server origin.
 * @param {string} path - path below the origin.
 * @param {object} [options] - fetch options.
 * @returns {Promise<{ response: Response, body: any }>} response and decoded body.
 */
async function requestJson(base, path, options = {}) {
  const response = await fetch(`${base}${path}`, options);
  return { response, body: await response.json() };
}

/**
 * Build a fake request/response pair that records whether the body was drained.
 * @param {{ method?: string, url?: string, chunks?: string[] }} [options] - exchange shape.
 * @returns {{ req: object, res: object, drained: () => boolean }} exchange pieces.
 */
function fakeExchange({ method = 'GET', url = `${API_PREFIX}/status`, chunks = [] } = {}) {
  let drained = false;
  const req = {
    method,
    url,
    readableEnded: false,
    destroyed: false,
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk;
      drained = true;
    },
  };
  const res = {
    statusCode: null,
    headers: {},
    payload: null,
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    writeHead(status, headers) {
      this.statusCode = status;
      Object.assign(this.headers, headers);
      this.headersSent = true;
    },
    end(payload) {
      if (payload !== undefined) this.payload = JSON.parse(payload);
      this.writableEnded = true;
    },
  };
  return { req, res, drained: () => drained };
}

test('the API lives under one prefix', () => {
  assert.equal(API_PREFIX, '/api/feishu-agent');
});

test('an ApiError carries its status, code and details', () => {
  const error = new ApiError(409, 'duplicate', 'already requested');
  assert.ok(error instanceof Error);
  assert.equal(error.name, 'ApiError');
  assert.equal(error.status, 409);
  assert.equal(error.code, 'duplicate');
  assert.equal(error.message, 'already requested');
  assert.deepEqual(error.details, {});

  const detailed = new ApiError(502, 'feishu-error', 'denied', { feishuCode: 99991672 });
  assert.deepEqual(detailed.details, { feishuCode: 99991672 });
});

test('every endpoint answers 200 with its value in the ok envelope', async () => {
  for (const route of ROUTES) {
    const { dependencies, calls } = makeDependencies();
    await withServer(createApiHandler(dependencies), async (base) => {
      const { response, body } = await requestJson(base, `${API_PREFIX}${route.path}`, { method: route.method });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(body, { ok: true, value: route.value });
    });
    assert.deepEqual(calls, [route.key]);
  }
});

test('query strings and trailing slashes do not change the route', async () => {
  const { dependencies } = makeDependencies();
  await withServer(createApiHandler(dependencies), async (base) => {
    for (const path of [`${API_PREFIX}/status?refresh=1`, `${API_PREFIX}/status/`]) {
      const { response, body } = await requestJson(base, path);
      assert.equal(response.status, 200);
      assert.equal(body.ok, true);
    }
  });
});

test('each operation receives the request query as one plain object', async () => {
  const seen = [];
  const { dependencies } = makeDependencies({
    allowAccessEvent: async (query) => {
      seen.push(query);
      return { allowed: {}, events: [] };
    },
  });
  await withServer(createApiHandler(dependencies), async (base) => {
    const { response, body } = await requestJson(base, `${API_PREFIX}/access/allow?id=evt-1&id=evt-2`, { method: 'POST' });
    assert.equal(response.status, 200);
    assert.deepEqual(body.value, { allowed: {}, events: [] });
  });
  // The first value of a repeated key wins; a route takes scalars only.
  assert.deepEqual(seen, [{ id: 'evt-1' }]);
});

test('a route that gets no query receives an empty object', async () => {
  let seen = null;
  const { dependencies } = makeDependencies({
    status: async (query) => {
      seen = query;
      return { phase: 'connected' };
    },
  });
  await withServer(createApiHandler(dependencies), async (base) => {
    await requestJson(base, `${API_PREFIX}/status`);
  });
  assert.deepEqual(seen, {});
});

test('a prefix route that forwards the stripped path still routes', async () => {
  const { dependencies } = makeDependencies();
  await withServer(createApiHandler(dependencies), async (base) => {
    const { response, body } = await requestJson(base, '/status');
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
  });
});

test('an unknown path answers 404 regardless of method', async () => {
  const { dependencies } = makeDependencies();
  await withServer(createApiHandler(dependencies), async (base) => {
    for (const options of [{ method: 'GET' }, { method: 'POST' }]) {
      const { response, body } = await requestJson(base, `${API_PREFIX}/nope`, options);
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(body.ok, false);
      assert.equal(body.error.code, 'not-found');
      assert.match(body.error.message, /nope/);
    }
  });
});

test('a known path with the wrong method answers 405 and announces the allowed method', async () => {
  const { dependencies } = makeDependencies();
  await withServer(createApiHandler(dependencies), async (base) => {
    const cases = [
      { path: '/status', method: 'POST', allow: 'GET' },
      { path: '/permissions/check', method: 'GET', allow: 'POST' },
      { path: '/reconnect', method: 'DELETE', allow: 'POST' },
    ];
    for (const item of cases) {
      const { response, body } = await requestJson(base, `${API_PREFIX}${item.path}`, { method: item.method });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('allow'), item.allow);
      assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(body.ok, false);
      assert.equal(body.error.code, 'method-not-allowed');
    }
  });
});

test('an ApiError is answered with its own status, code, message and details', async () => {
  const { dependencies } = makeDependencies({
    check: async () => {
      throw new ApiError(409, 'duplicate', 'an authorization request is already pending', { pendingScopes: ['im:resource'] });
    },
  });
  await withServer(createApiHandler(dependencies), async (base) => {
    const { response, body } = await requestJson(base, `${API_PREFIX}/permissions/check`, { method: 'POST' });
    assert.equal(response.status, 409);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(body, {
      ok: false,
      error: {
        code: 'duplicate',
        message: 'an authorization request is already pending',
        details: { pendingScopes: ['im:resource'] },
      },
    });
  });
});

test('an ApiError without details omits the details key', async () => {
  const { dependencies } = makeDependencies({
    apply: async () => {
      throw new ApiError(400, 'not-configured', 'App ID and App Secret are not configured');
    },
  });
  await withServer(createApiHandler(dependencies), async (base) => {
    const { response, body } = await requestJson(base, `${API_PREFIX}/permissions/apply`, { method: 'POST' });
    assert.equal(response.status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, 'not-configured');
    assert.equal('details' in body.error, false);
  });
});

test('an unexpected failure answers 500 and the handler keeps serving', async () => {
  const logged = [];
  const { dependencies } = makeDependencies({
    check: async () => {
      throw new Error('boom');
    },
    log: (level, message) => logged.push([level, message]),
  });
  await withServer(createApiHandler(dependencies), async (base) => {
    const failed = await requestJson(base, `${API_PREFIX}/permissions/check`, { method: 'POST' });
    assert.equal(failed.response.status, 500);
    assert.equal(failed.body.ok, false);
    assert.equal(failed.body.error.code, 'internal');
    assert.equal(failed.body.error.message, 'boom');
    assert.equal(logged.length, 1);
    assert.equal(logged[0][0], 'error');
    assert.match(logged[0][1], /boom/);

    // The same server must still answer the next request.
    const recovered = await requestJson(base, `${API_PREFIX}/status`);
    assert.equal(recovered.response.status, 200);
    assert.equal(recovered.body.ok, true);
  });
});

test('a dependency that throws a non-Error is still reported as internal', async () => {
  const { dependencies } = makeDependencies({
    reconnect: async () => {
      throw 'plain failure';
    },
  });
  await withServer(createApiHandler(dependencies), async (base) => {
    const { response, body } = await requestJson(base, `${API_PREFIX}/reconnect`, { method: 'POST' });
    assert.equal(response.status, 500);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, 'internal');
    assert.equal(body.error.message, 'plain failure');
  });
});

test('every request body is drained, including unknown paths and wrong methods', async () => {
  const { dependencies } = makeDependencies();
  const handler = createApiHandler(dependencies);
  const cases = [
    { method: 'GET', path: '/status', status: 200 },
    { method: 'POST', path: '/permissions/check', status: 200 },
    { method: 'GET', path: '/missing', status: 404 },
    { method: 'POST', path: '/status', status: 405 },
  ];
  for (const item of cases) {
    const exchange = fakeExchange({
      method: item.method,
      url: `${API_PREFIX}${item.path}`,
      chunks: ['{"ignored":true}'],
    });
    await handler(exchange.req, exchange.res);
    assert.equal(exchange.drained(), true, `${item.method} ${item.path} drained`);
    assert.equal(exchange.res.statusCode, item.status);
  }
});

test('mountApi registers one prefix route on the web server service', () => {
  const recorded = { services: null, label: null, registration: null, effectDisposer: null, disposers: 0 };
  const scoped = {
    webServer: {
      register(registration) {
        recorded.registration = registration;
        return () => {
          recorded.disposers += 1;
        };
      },
    },
    effect(factory, label) {
      recorded.label = label;
      recorded.effectDisposer = factory();
      return recorded.effectDisposer;
    },
  };
  const ctx = {
    inject(services, callback) {
      recorded.services = services;
      callback(scoped);
    },
  };
  const { dependencies } = makeDependencies();
  mountApi(ctx, dependencies);
  assert.deepEqual(recorded.services, ['webServer']);
  assert.equal(recorded.label, 'feishu-agent: settings API');
  assert.equal(recorded.registration.kind, 'prefix');
  assert.equal(recorded.registration.path, API_PREFIX);
  assert.equal(typeof recorded.registration.handler, 'function');
  // The registration disposer is handed back to the fiber so the route lives
  // exactly as long as the plugin does.
  assert.equal(typeof recorded.effectDisposer, 'function');
  recorded.effectDisposer();
  assert.equal(recorded.disposers, 1);
});

test('the mounted route serves the same handler contract', async () => {
  const { dependencies } = makeDependencies();
  let registered = null;
  const scoped = {
    webServer: {
      register(registration) {
        registered = registration;
        return () => {};
      },
    },
    effect(factory) {
      return factory();
    },
  };
  mountApi({ inject: (_services, callback) => callback(scoped) }, dependencies);
  await withServer(registered.handler, async (base) => {
    const { response, body } = await requestJson(base, `${API_PREFIX}/reconnect`, { method: 'POST' });
    assert.equal(response.status, 200);
    assert.deepEqual(body, { ok: true, value: ROUTES[3].value });
  });
});
