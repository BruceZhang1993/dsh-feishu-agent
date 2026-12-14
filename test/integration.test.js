import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

import plugin from '../index.js';

// The Host half stores diagnostics under DSH_HOME/feishu-agent. Point the
// suite at a throwaway home so running tests cannot overwrite a live Host's
// status file.
const home = mkdtempSync(join(tmpdir(), 'feishu-agent-home-'));
const previousHome = process.env.DSH_HOME;
process.env.DSH_HOME = home;
after(async () => {
  if (previousHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = previousHome;
  await rm(home, { recursive: true, force: true });
});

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
 *
 * `binDir` points at a directory with no executable, which pins the "no CLI"
 * state deterministically: without it the probe would find whatever `lark-cli`
 * happens to be installed on the machine running the tests.
 *
 * @param {string} emptyDir - a directory holding no `lark-cli`.
 * @returns {object} plain config values.
 */
function unconfiguredValues(emptyDir) {
  return {
    connection: { enabled: true, binDir: emptyDir, debug: false },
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

/**
 * Build a directory the bridge can treat as a CLI installation.
 *
 * The file is a real executable that prints canned envelopes, so the test
 * exercises the actual spawn-and-parse path rather than a stub.
 *
 * @param {{ authStatus?: object, onEvent?: string }} [plan] - scripted answers.
 * @returns {Promise<{ dir: string, cleanup: () => Promise<void> }>} the directory.
 */
async function fakeCliInstall({ authStatus, onEvent } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-agent-cli-'));
  const script = [
    '#!/usr/bin/env node',
    "const args = process.argv.slice(2);",
    "const joint = args.join(' ');",
    `const status = ${JSON.stringify(JSON.stringify(authStatus ?? {
      appId: 'cli_fixture',
      brand: 'feishu',
      identities: { bot: { status: 'ready', available: true }, user: { status: 'ready', userName: 'Fixture' } },
    }))};`,
    "if (joint.startsWith('auth status')) { process.stdout.write(status); process.exit(0); }",
    "if (joint.startsWith('event status')) { process.stdout.write(JSON.stringify({ apps: [] })); process.exit(0); }",
    "if (joint.startsWith('event consume')) {",
    "  process.stderr.write('[event] ready event_key=' + args[2] + '\\n');",
    onEvent === undefined ? '  setInterval(() => {}, 1000);' : `  process.stdout.write(${JSON.stringify(onEvent)} + '\\n'); setInterval(() => {}, 1000);`,
    '}',
    "process.stdout.write(JSON.stringify({ data: {} }));",
  ].join('\n');
  const file = join(dir, 'lark-cli');
  await writeFile(file, script, 'utf8');
  await chmod(file, 0o755);
  return { dir, cleanup: async () => { await rm(dir, { recursive: true, force: true }); } };
}

/**
 * Run one test body against a temporary CLI installation.
 * @param {object} plan - fake CLI plan.
 * @param {(dir: string) => Promise<void>} body - test body.
 * @returns {Promise<void>}
 */
async function withEmptyCli(body) {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-agent-nocli-'));
  try {
    await mkdir(join(dir, 'empty'), { recursive: true });
    await body(join(dir, 'empty'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('mounting the plugin registers the settings API route even without a CLI', async () => {
  await withEmptyCli(async (binDir) => {
    const { ctx, routes, provided, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(unconfiguredValues(binDir)));
    try {
      assert.equal(routes.length, 1, 'one prefix route is mounted');
      assert.equal(routes[0].kind, 'prefix');
      assert.equal(routes[0].path, '/api/feishu-agent');
      assert.equal(typeof routes[0].handler, 'function');
      assert.ok(provided.feishuAgent, 'the bridge service is still published');
      assert.equal((await provided.feishuAgent.status()).phase, 'no-cli');
    } finally {
      for (const dispose of disposers.reverse()) await dispose();
    }
  });
});

test('the status route answers the shape the Settings page consumes with no CLI installed', async () => {
  await withEmptyCli(async (binDir) => {
    const { ctx, routes, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(unconfiguredValues(binDir)));
    const route = routes[0];
    try {
      const response = await call(route.handler, 'GET', '/api/feishu-agent/status');
      assert.equal(response.status, 200);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.match(response.headers['content-type'], /application\/json/);
      assert.equal(response.body.ok, true);
      const value = response.body.value;
      assert.equal(value.phase, 'no-cli');
      assert.equal(value.connected, false);
      assert.equal(value.configured, false);
      assert.equal(value.appId, '');
      assert.equal(value.cliPath, '');
      assert.equal(value.cliProgram, 'lark-cli');
      assert.equal(value.conversations, 0);
      assert.equal(typeof value.checkedAt, 'number');
      assert.match(value.version, /^\d+\.\d+\.\d+/);
    } finally {
      for (const dispose of disposers.reverse()) await dispose();
    }
  });
});

test('permission and reconnect routes reject a missing CLI with a typed error', async () => {
  await withEmptyCli(async (binDir) => {
    const { ctx, routes, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(unconfiguredValues(binDir)));
    const route = routes[0];
    try {
      for (const path of ['/api/feishu-agent/permissions/check', '/api/feishu-agent/permissions/apply', '/api/feishu-agent/reconnect']) {
        const response = await call(route.handler, 'POST', path);
        assert.equal(response.status, 400, path);
        assert.equal(response.body.ok, false);
        assert.equal(response.body.error.code, 'no-cli');
        assert.equal(typeof response.body.error.message, 'string');
      }
    } finally {
      for (const dispose of disposers.reverse()) await dispose();
    }
  });
});

test('the global switch reports the bot as switched off and refuses to reconnect', async () => {
  const cli = await fakeCliInstall();
  try {
    const values = unconfiguredValues(cli.dir);
    values.connection.enabled = false;
    const { ctx, routes, provided, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(values));
    const route = routes[0];
    try {
      const snapshot = await provided.feishuAgent.status();
      assert.equal(snapshot.phase, 'disabled');
      assert.equal(snapshot.enabled, false);
      assert.equal(snapshot.connected, false);
      // The account is readable, so only the switch can explain the offline state.
      assert.equal(snapshot.configured, true);
      assert.equal(snapshot.appId, 'cli_fixture');
      assert.match(snapshot.detail, /switched off/);

      const response = await call(route.handler, 'POST', '/api/feishu-agent/reconnect');
      assert.equal(response.status, 409);
      assert.equal(response.body.ok, false);
      assert.equal(response.body.error.code, 'disabled');
    } finally {
      for (const dispose of disposers.reverse()) await dispose();
    }
  } finally {
    await cli.cleanup();
  }
});

test('the global switch wins over a missing account in the status snapshot', async () => {
  await withEmptyCli(async (binDir) => {
    const values = unconfiguredValues(binDir);
    values.connection.enabled = false;
    const { ctx, provided, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(values));
    try {
      const snapshot = await provided.feishuAgent.status();
      assert.equal(snapshot.phase, 'disabled');
      assert.equal(snapshot.enabled, false);
      assert.equal(snapshot.connected, false);
    } finally {
      for (const dispose of disposers.reverse()) await dispose();
    }
  });
});

test('a CLI without a linked account is reported as signed out, not as a failure', async () => {
  const cli = await fakeCliInstall({ authStatus: { appId: '', brand: 'feishu', identities: {} } });
  try {
    const { ctx, provided, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(unconfiguredValues(cli.dir)));
    try {
      const snapshot = await provided.feishuAgent.status();
      assert.equal(snapshot.phase, 'signed-out');
      assert.equal(snapshot.configured, false);
      assert.match(snapshot.detail, /no app is linked/);
      assert.equal(snapshot.cliPath, join(cli.dir, 'lark-cli'));
    } finally {
      for (const dispose of disposers.reverse()) await dispose();
    }
  } finally {
    await cli.cleanup();
  }
});

test('unknown routes are 404 and known routes reject the wrong method', async () => {
  await withEmptyCli(async (binDir) => {
    const { ctx, routes, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(unconfiguredValues(binDir)));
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
});

test('disposing the plugin removes the settings API route', async () => {
  await withEmptyCli(async (binDir) => {
    const { ctx, routes, disposers } = fakeContext();
    plugin.apply(ctx, volatileConfig(unconfiguredValues(binDir)));
    assert.equal(routes.length, 1);
    for (const dispose of disposers.reverse()) await dispose();
    assert.equal(routes.length, 0);
  });
});
