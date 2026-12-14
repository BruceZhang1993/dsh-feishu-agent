import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ApiRequestError,
  allowAccessEvent,
  apiBase,
  applyPermissions,
  checkPermissions,
  clearAccessEvents,
  dismissAccessEvent,
  fetchAccessEvents,
  fetchStatus,
  reconnectBridge,
  requestApi,
} from '../client/status-api.js';

/**
 * Run one callback with a stubbed document and restore the global afterwards.
 *
 * The module resolves its base path from `document.baseURI`; every test that
 * cares about the prefix installs its own stub instead of relying on a browser.
 *
 * @param {string|null} baseURI - stubbed base URI, or null to remove document.
 * @param {() => unknown} callback - body to run.
 * @returns {Promise<void>} resolves after the global is restored.
 */
async function withDocument(baseURI, callback) {
  const hadDocument = Object.prototype.hasOwnProperty.call(globalThis, 'document');
  const previous = globalThis.document;
  if (baseURI === null) delete globalThis.document;
  else globalThis.document = { baseURI };
  try {
    await callback();
  } finally {
    if (hadDocument) globalThis.document = previous;
    else delete globalThis.document;
  }
}

/**
 * One minimal fetch Response stand-in: only what the wrapper reads.
 * @param {unknown} body - JSON body.
 * @param {{ status?: number }} [options] - HTTP status.
 * @returns {object} fake response.
 */
function jsonResponse(body, options = {}) {
  const status = options.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return body === undefined ? '' : JSON.stringify(body);
    },
  };
}

test('apiBase keeps the reverse-proxy prefix of the page base', async () => {
  await withDocument(null, () => {
    // Outside a browser the root path is the only safe answer.
    assert.equal(apiBase(), '/api/feishu-agent');
  });
  await withDocument('https://harness.example/tenant/dsh/', () => {
    assert.equal(apiBase(), '/tenant/dsh/api/feishu-agent');
  });
  await withDocument('https://harness.example/', () => {
    assert.equal(apiBase(), '/api/feishu-agent');
  });
});

test('requestApi resolves the value of a successful envelope', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse({ ok: true, value: { phase: 'connected', conversations: 2 } });
  };

  const value = await requestApi('/status', { fetchImpl });

  assert.deepEqual(value, { phase: 'connected', conversations: 2 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/feishu-agent/status');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.credentials, 'same-origin');
  assert.equal(calls[0].init.headers.accept, 'application/json');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('requestApi prefixes requests with the page base path', async () => {
  let seen = '';
  const fetchImpl = async (url) => {
    seen = url;
    return jsonResponse({ ok: true, value: null });
  };

  await withDocument('https://harness.example/tenant/dsh/', () => requestApi('status', { fetchImpl }));

  assert.equal(seen, '/tenant/dsh/api/feishu-agent/status');
});

test('requestApi raises ApiRequestError for an error envelope', async () => {
  const fetchImpl = async () => jsonResponse(
    {
      ok: false,
      error: {
        code: 'not-configured',
        message: 'Fill in the credentials first.',
        details: { feishuCode: 212003 },
      },
    },
    { status: 400 },
  );

  await assert.rejects(requestApi('/permissions/check', { method: 'POST', fetchImpl }), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.name, 'ApiRequestError');
    assert.equal(error.code, 'not-configured');
    assert.equal(error.status, 400);
    assert.equal(error.message, 'Fill in the credentials first.');
    assert.deepEqual(error.details, { feishuCode: 212003 });
    return true;
  });
});

test('requestApi keeps the HTTP status when the error body is not JSON', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 404,
    async text() {
      return '<html>not found</html>';
    },
  });

  await assert.rejects(requestApi('/status', { fetchImpl }), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.status, 404);
    assert.equal(error.code, 'http-404');
    return true;
  });
});

test('requestApi aborts a request that exceeds its timeout', async () => {
  const fetchImpl = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    }, { once: true });
  });

  await assert.rejects(requestApi('/status', { fetchImpl, timeoutMs: 25 }), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.code, 'timeout');
    assert.equal(error.status, null);
    return true;
  });
});

test('requestApi reports a network failure as ApiRequestError', async () => {
  const fetchImpl = async () => {
    throw new TypeError('fetch failed');
  };

  await assert.rejects(requestApi('/status', { fetchImpl }), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.code, 'network-error');
    assert.equal(error.status, null);
    assert.equal(error.message, 'fetch failed');
    return true;
  });
});

test('requestApi rejects a 200 response that is not JSON', async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    async text() {
      return 'not json';
    },
  });

  await assert.rejects(requestApi('/status', { fetchImpl }), (error) => {
    assert.ok(error instanceof ApiRequestError);
    assert.equal(error.code, 'invalid-response');
    return true;
  });
});

test('the convenience wrappers address their own routes and methods', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method });
    return jsonResponse({ ok: true, value: {} });
  };

  await fetchStatus({ fetchImpl });
  await checkPermissions({ fetchImpl });
  await applyPermissions({ fetchImpl });
  await reconnectBridge({ fetchImpl });
  await fetchAccessEvents({ fetchImpl });
  await allowAccessEvent('group:oc_g:ou_a', { fetchImpl });
  await dismissAccessEvent('p2p:oc_p:ou_a', { fetchImpl });
  await clearAccessEvents({ fetchImpl });

  assert.deepEqual(calls, [
    { url: '/api/feishu-agent/status', method: 'GET' },
    { url: '/api/feishu-agent/permissions/check', method: 'POST' },
    { url: '/api/feishu-agent/permissions/apply', method: 'POST' },
    { url: '/api/feishu-agent/reconnect', method: 'POST' },
    { url: '/api/feishu-agent/access/events', method: 'GET' },
    // The row id carries colons, so it has to survive the query string intact.
    { url: '/api/feishu-agent/access/allow?id=group%3Aoc_g%3Aou_a', method: 'POST' },
    { url: '/api/feishu-agent/access/dismiss?id=p2p%3Aoc_p%3Aou_a', method: 'POST' },
    { url: '/api/feishu-agent/access/clear', method: 'POST' },
  ]);
});
