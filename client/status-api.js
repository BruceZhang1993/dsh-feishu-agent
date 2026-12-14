/**
 * Browser-side wrapper around this plugin's own Settings HTTP API.
 *
 * The Host publishes a small same-origin JSON API (`/api/feishu-agent`) so the
 * Settings page can show live connection state and drive the Feishu permission
 * check without the page holding any Feishu credential itself. Every response
 * uses one envelope: `{ ok: true, value }` on success and
 * `{ ok: false, error: { code, message, details? } }` on failure.
 *
 * All request work is injectable (`fetchImpl` plus a stub `document`) so the
 * module is testable under `node:test` without a browser or a network.
 *
 * @module dsh-feishu-agent/client/status-api
 */

/** Path below the page base that the Host serves this plugin's API from. */
const API_PATH = 'api/feishu-agent';

/** Default abort budget for one request, in milliseconds. */
const DEFAULT_TIMEOUT_MS = 15000;

/**
 * One failed Settings API call.
 *
 * `code` comes from the Host's error envelope when it sent one (for example
 * `not-configured` or `feishu-error`); otherwise it is derived from the HTTP
 * status (`http-404`). `status` is kept so callers can tell "this deployment
 * does not serve the route" apart from a real failure without parsing text.
 */
export class ApiRequestError extends Error {
  /**
   * @param {string} message - human-readable reason.
   * @param {{ code?: string, status?: number|null, details?: unknown }} [options] - failure metadata.
   */
  constructor(message, { code = 'request-failed', status = null, details = null } = {}) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/**
 * Resolve the API prefix against the page base.
 *
 * A leading-slash path would drop the reverse-proxy prefix the Harness may be
 * mounted under, so the prefix is derived from `document.baseURI` the way the
 * model-pool plugin does it. Outside a browser (SSR, tests) the plain root path
 * is used instead.
 *
 * @returns {string} path prefix without a trailing slash.
 */
export function apiBase() {
  try {
    if (typeof document === 'undefined' || document === null) return '/api/feishu-agent';
    const base = document.baseURI;
    if (typeof base !== 'string' || base === '') return '/api/feishu-agent';
    const resolved = new URL(API_PATH, base).pathname;
    return resolved.endsWith('/') ? resolved.slice(0, -1) : resolved;
  } catch {
    return '/api/feishu-agent';
  }
}

/**
 * Normalize one route path so it always starts with a slash.
 * @param {string} path - route below the API prefix.
 * @returns {string} normalized route.
 */
function normalizePath(path) {
  const value = String(path ?? '');
  if (value === '') return '';
  return value.startsWith('/') ? value : `/${value}`;
}

/**
 * Build the error for one failed response.
 *
 * @param {unknown} payload - parsed JSON body, or null when it was not JSON.
 * @param {number} status - HTTP status.
 * @param {string} bodyText - raw body, used when no JSON error was sent.
 * @returns {ApiRequestError} the failure.
 */
function failureFromPayload(payload, status, bodyText) {
  const failure = payload !== null && typeof payload === 'object' ? payload.error : null;
  if (typeof failure === 'string' && failure !== '') {
    return new ApiRequestError(failure, { code: `http-${status}`, status, details: null });
  }
  const code = failure !== null && typeof failure === 'object' && typeof failure.code === 'string' && failure.code !== ''
    ? failure.code
    : `http-${status}`;
  const reported = failure !== null && typeof failure === 'object' && typeof failure.message === 'string' ? failure.message : '';
  const fallback = bodyText.trim() !== '' && payload === null ? `HTTP ${status}: ${bodyText.trim().slice(0, 200)}` : `HTTP ${status}`;
  const details = failure !== null && typeof failure === 'object' ? failure.details ?? null : null;
  return new ApiRequestError(reported !== '' ? reported : fallback, { code, status, details });
}

/**
 * One JSON request against this plugin's own API.
 *
 * @param {string} path - route below the API prefix, with or without a leading slash.
 * @param {{ method?: string, timeoutMs?: number, fetchImpl?: Function }} [options] - request controls.
 * @returns {Promise<unknown>} the envelope's `value`.
 */
export async function requestApi(path, options = {}) {
  const method = typeof options.method === 'string' && options.method !== '' ? options.method : 'GET';
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch : null);
  if (typeof fetchImpl !== 'function') {
    throw new ApiRequestError('No fetch implementation is available for the Settings API.', {
      code: 'fetch-unavailable',
      status: null,
    });
  }

  const url = `${apiBase()}${normalizePath(path)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method,
      credentials: 'same-origin',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    const bodyText = response !== null && typeof response === 'object' && typeof response.text === 'function'
      ? await response.text()
      : '';
    let payload = null;
    if (typeof bodyText === 'string' && bodyText !== '') {
      try {
        payload = JSON.parse(bodyText);
      } catch {
        payload = null;
      }
    }
    const status = response !== null && typeof response === 'object' && typeof response.status === 'number' ? response.status : 200;
    const ok = response !== null && typeof response === 'object' && typeof response.ok === 'boolean'
      ? response.ok
      : status >= 200 && status < 300;
    if (!ok) throw failureFromPayload(payload, status, typeof bodyText === 'string' ? bodyText : '');
    if (payload === null) {
      if (typeof bodyText === 'string' && bodyText.trim() === '') return null;
      throw new ApiRequestError('The Settings API returned a non-JSON response.', {
        code: 'invalid-response',
        status,
      });
    }
    if (typeof payload === 'object' && payload !== null && payload.ok === false) {
      throw failureFromPayload(payload, status, '');
    }
    if (typeof payload === 'object' && payload !== null && 'value' in payload) return payload.value;
    return payload;
  } catch (cause) {
    if (cause instanceof ApiRequestError) throw cause;
    if (controller.signal.aborted) {
      throw new ApiRequestError(`The Settings API did not answer within ${timeoutMs} ms.`, {
        code: 'timeout',
        status: null,
      });
    }
    throw new ApiRequestError(cause instanceof Error ? cause.message : String(cause), {
      code: 'network-error',
      status: null,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Read the live bridge status.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `GET /status` value.
 */
export function fetchStatus(options = {}) {
  return requestApi('/status', { ...options, method: 'GET' });
}

/**
 * Check the tenant's granted scopes against the bridge requirements.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `POST /permissions/check` value.
 */
export function checkPermissions(options = {}) {
  return requestApi('/permissions/check', { timeoutMs: 30000, ...options, method: 'POST' });
}

/**
 * Ask a tenant administrator to authorize the pending scopes.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `POST /permissions/apply` value.
 */
export function applyPermissions(options = {}) {
  return requestApi('/permissions/apply', { timeoutMs: 30000, ...options, method: 'POST' });
}

/**
 * Ask the Host to restart the Feishu long connection.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `POST /reconnect` value.
 */
export function reconnectBridge(options = {}) {
  return requestApi('/reconnect', { timeoutMs: 30000, ...options, method: 'POST' });
}

/**
 * Read the recent allowlist refusals.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `GET /access/events` value.
 */
export function fetchAccessEvents(options = {}) {
  return requestApi('/access/events', { ...options, method: 'GET' });
}

/**
 * Allow one refused sender (and its chat) from the Settings page.
 * @param {string} id - refusal row id.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `POST /access/allow` value.
 */
export function allowAccessEvent(id, options = {}) {
  const query = new URLSearchParams({ id: String(id ?? '') });
  return requestApi(`/access/allow?${query.toString()}`, { timeoutMs: 20000, ...options, method: 'POST' });
}

/**
 * Forget one refusal without allowing it.
 * @param {string} id - refusal row id.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `POST /access/dismiss` value.
 */
export function dismissAccessEvent(id, options = {}) {
  const query = new URLSearchParams({ id: String(id ?? '') });
  return requestApi(`/access/dismiss?${query.toString()}`, { ...options, method: 'POST' });
}

/**
 * Forget every refusal.
 * @param {object} [options] - request controls.
 * @returns {Promise<object>} `POST /access/clear` value.
 */
export function clearAccessEvents(options = {}) {
  return requestApi('/access/clear', { ...options, method: 'POST' });
}
