/**
 * The Settings page's same-origin HTTP API.
 *
 * The Settings half of the plugin runs in the Host's browser UI and can only
 * reach the Host over same-origin HTTP, so the plugin registers one prefix
 * route under `/api/feishu-agent` and serves the connection snapshot plus the
 * permission flow from there. Keeping the route table in its own module
 * separates HTTP concerns (methods, status codes, error envelopes) from the
 * bridge logic that produces the values.
 *
 * Response envelope: `{ ok: true, value }` on success; failures use
 * `{ ok: false, error: { code, message, details? } }` together with a real
 * HTTP status, so the page can branch on `error.code` instead of parsing
 * human-readable messages.
 *
 * @module dsh-feishu-agent/http-api
 */

/** Prefix the Settings API is mounted under. */
export const API_PREFIX = '/api/feishu-agent';

/**
 * One API failure that must be answered exactly as thrown.
 *
 * Bridge operations (scope checks, reconnect) throw these to choose the HTTP
 * status and the machine-readable `code` the page branches on. Anything that
 * is not an {@link ApiError} is reported as an unexpected internal failure.
 */
export class ApiError extends Error {
  /**
   * @param {number} status - HTTP status to answer with.
   * @param {string} code - stable machine-readable error code.
   * @param {string} message - human-readable message (shown to the user).
   * @param {object} [details] - optional extra JSON facts about the failure.
   */
  constructor(status, code, message, details = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details ?? {};
  }
}

/**
 * The endpoint table: one method per path, each delegating to one dependency.
 *
 * Declaring the table instead of branching inline is what makes the
 * "405 with an Allow header" answer a property lookup rather than a special
 * case per route.
 */
const ENDPOINTS = [
  { path: '/status', method: 'GET', dependency: 'status' },
  { path: '/permissions/check', method: 'POST', dependency: 'check' },
  { path: '/permissions/apply', method: 'POST', dependency: 'apply' },
  { path: '/reconnect', method: 'POST', dependency: 'reconnect' },
  // Recent allowlist refusals, so the Access section can offer a one-click
  // allow for the person who just tried to reach the bot.
  { path: '/access/events', method: 'GET', dependency: 'accessEvents' },
  { path: '/access/allow', method: 'POST', dependency: 'allowAccessEvent' },
  { path: '/access/dismiss', method: 'POST', dependency: 'dismissAccessEvent' },
  { path: '/access/clear', method: 'POST', dependency: 'clearAccessEvents' },
];

/**
 * Build the HTTP handler for the Settings API.
 *
 * The handler never rejects: every failure is written to the response, because
 * a rejected request listener would surface as an unhandled rejection instead
 * of a status the page can diagnose.
 *
 * Every operation receives the request's query parameters as one plain
 * object. The routes take no body (the request body is drained and ignored), so
 * this is where a route that needs an argument gets it: the access routes take
 * the refusal row's id, for example.
 *
 * @param {object} dependencies - the bridge operations the route exposes.
 * @param {(query: Record<string, string>) => unknown} dependencies.status - connection snapshot.
 * @param {(query: Record<string, string>) => unknown} dependencies.check - permission self-check.
 * @param {(query: Record<string, string>) => unknown} dependencies.apply - ask the tenant admin for access.
 * @param {(query: Record<string, string>) => unknown} dependencies.reconnect - re-subscribe to the event bus.
 * @param {(query: Record<string, string>) => unknown} dependencies.accessEvents - recent allowlist refusals.
 * @param {(query: Record<string, string>) => unknown} dependencies.allowAccessEvent - allow one refused sender/chat.
 * @param {(query: Record<string, string>) => unknown} dependencies.dismissAccessEvent - forget one refusal.
 * @param {(query: Record<string, string>) => unknown} dependencies.clearAccessEvents - forget every refusal.
 * @param {(level: string, message: string) => void} [dependencies.log] - logger.
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>} the async request handler.
 */
export function createApiHandler({
  status,
  check,
  apply,
  reconnect,
  accessEvents,
  allowAccessEvent,
  dismissAccessEvent,
  clearAccessEvents,
  log,
} = {}) {
  const operations = {
    status,
    check,
    apply,
    reconnect,
    accessEvents,
    allowAccessEvent,
    dismissAccessEvent,
    clearAccessEvents,
  };
  const routes = new Map(
    ENDPOINTS.map((endpoint) => [
      endpoint.path,
      { method: endpoint.method, run: (query) => operations[endpoint.dependency](query) },
    ]),
  );
  const logger = typeof log === 'function' ? log : () => {};

  /**
   * Serve one Settings API request.
   * @param {import('node:http').IncomingMessage} req - request.
   * @param {import('node:http').ServerResponse} res - response.
   * @returns {Promise<void>} settles after the response is written.
   */
  return async function settingsApiHandler(req, res) {
    let method = 'GET';
    let path = '/';
    try {
      method = String(req.method ?? 'GET').toUpperCase();
      path = requestPath(req.url);
      // The API takes no request bodies; drain first so the socket stays
      // reusable even when the caller attached one anyway.
      await drain(req);
      const route = routes.get(path);
      if (!route) {
        respond(res, 404, failure('not-found', `unknown endpoint ${method} ${path}`));
        return;
      }
      if (route.method !== method) {
        res.setHeader('allow', route.method);
        respond(res, 405, failure('method-not-allowed', `${method} is not allowed on ${path}; use ${route.method}`));
        return;
      }
      respond(res, 200, { ok: true, value: await route.run(requestQuery(req.url)) });
    } catch (error) {
      reportFailure({ res, error, logger, method, path });
    }
  };
}

/**
 * Mount the Settings API on the Host's web server.
 *
 * `webServer` is injected rather than required: a headless Host has no browser
 * UI, and the bridge must keep working there with no API at all. The route is a
 * `prefix` route so one handler owns every path below {@link API_PREFIX}, and it
 * is removed automatically when the plugin fiber is disposed.
 *
 * @param {object} ctx - plugin context.
 * @param {object} dependencies - same operations {@link createApiHandler} takes.
 */
export function mountApi(ctx, dependencies) {
  ctx.inject(['webServer'], (scoped) => {
    scoped.effect(
      () => scoped.webServer.register({ kind: 'prefix', path: API_PREFIX, handler: createApiHandler(dependencies) }),
      'feishu-agent: settings API',
    );
  });
}

/**
 * Normalize a request URL to a route path.
 *
 * A prefix route normally reaches the handler with the mount prefix still
 * attached, but a Host that forwards the remaining path is equally valid. Both
 * shapes are accepted here so the handler works in either case and can be unit
 * tested without a web server. Query strings and trailing slashes are ignored.
 *
 * @param {string|undefined} rawUrl - `req.url`.
 * @returns {string} path without the API prefix or a trailing slash.
 */
function requestPath(rawUrl) {
  let pathname;
  try {
    pathname = new URL(rawUrl ?? '/', 'http://localhost').pathname;
  } catch {
    return '/';
  }
  if (pathname === API_PREFIX) pathname = '/';
  else if (pathname.startsWith(`${API_PREFIX}/`)) pathname = pathname.slice(API_PREFIX.length);
  return pathname.replace(/\/+$/, '') || '/';
}

/**
 * Read a request's query parameters.
 *
 * The first value wins when a key repeats: every route takes scalar arguments,
 * and silently accepting a list would hide a caller bug. A malformed URL yields
 * an empty object rather than a failure, which is the same answer a route gets
 * when nothing was passed.
 *
 * @param {string|undefined} rawUrl - `req.url`.
 * @returns {Record<string, string>} query parameters.
 */
function requestQuery(rawUrl) {
  /** @type {Record<string, string>} */
  const query = {};
  try {
    for (const [key, value] of new URL(rawUrl ?? '/', 'http://localhost').searchParams) {
      if (!(key in query)) query[key] = value;
    }
  } catch {
    /* a URL the platform could not produce is the same as no query */
  }
  return query;
}

/**
 * Read and discard a request body so the connection can be reused.
 *
 * @param {import('node:http').IncomingMessage} req - request.
 * @returns {Promise<void>} settles once the body is consumed.
 */
async function drain(req) {
  if (req.readableEnded === true || req.destroyed === true) return;
  try {
    for await (const _chunk of req) {
      // Drained only: the API never reads a request body.
    }
  } catch {
    // An aborted request has no body left to read; the response path reports
    // the failure if the socket is still usable.
  }
}

/**
 * Build a failure envelope.
 * @param {string} code - machine-readable error code.
 * @param {string} message - human-readable message.
 * @param {object} [details] - optional extra facts; omitted when empty.
 * @returns {{ ok: false, error: { code: string, message: string, details?: object } }} envelope.
 */
function failure(code, message, details) {
  const error = { code, message };
  if (details && typeof details === 'object' && Object.keys(details).length > 0) error.details = details;
  return { ok: false, error };
}

/**
 * Write one JSON response.
 * @param {import('node:http').ServerResponse} res - response.
 * @param {number} status - HTTP status code.
 * @param {object} body - JSON-serializable payload.
 */
function respond(res, status, body) {
  if (res.destroyed === true || res.writableEnded === true) return;
  const payload = JSON.stringify(body);
  if (res.headersSent === true) {
    res.end(payload);
    return;
  }
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/**
 * Answer a failed request, keeping the handler from rejecting.
 *
 * @param {{ res: import('node:http').ServerResponse, error: unknown, logger: (level: string, message: string) => void, method: string, path: string }} context - failure facts.
 */
function reportFailure({ res, error, logger, method, path }) {
  try {
    if (error instanceof ApiError) {
      // A malformed status would throw inside writeHead; answer 500 instead of
      // losing the request.
      const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
      respond(res, status, failure(error.code, error.message, error.details));
      return;
    }
    const message = error instanceof Error && error.message ? error.message : String(error);
    try {
      logger('error', `feishu-agent: settings API ${method} ${path} failed: ${message}`);
    } catch {
      /* logging never masks the response */
    }
    respond(res, 500, failure('internal', message || 'internal error'));
  } catch {
    // The socket may already be gone (client aborted) or the logger could not
    // be reached; nobody is left to tell, so the secondary failure is dropped.
    try {
      res.destroy?.();
    } catch {
      /* already destroyed */
    }
  }
}
