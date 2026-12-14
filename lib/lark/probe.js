/**
 * Probes the official Feishu connector's CLI and reports what the bridge can do.
 *
 * The plugin no longer owns a connection, so "is Feishu working?" is a question
 * about the CLI's account and its event bus, not about a socket this process
 * holds. Three facts answer it, and each has its own failure mode worth naming:
 *
 *  - **executable** — is `lark-cli` there at all (the connector may still be
 *    downloading it, or the profile may not have it installed);
 *  - **account** — is the CLI bound to an app and signed in (otherwise every
 *    command fails, and there is nothing the bridge can do about it);
 *  - **bus** — does the app's event stream belong to this process (another
 *    consumer holding it is the one failure that looks like "no messages").
 *
 * @module dsh-feishu-agent/lark/probe
 */

import { findExecutable, LarkCliError, LarkCliRunner, PROGRAM } from './cli.js';

/**
 * Locate the CLI and build a runner for it.
 *
 * @param {{ binDir?: string, log?: Function, spawn?: Function, timeoutMs?: number }} [options] - settings.
 * @returns {{ executable: string, runner: object|null }} the executable ('' when missing) and its runner.
 */
export function openCli({ binDir, log, spawn: spawnImpl, timeoutMs } = {}) {
  const executable = findExecutable(binDir);
  if (executable === '') return { executable: '', runner: null };
  const runner = new LarkCliRunner({ executable, log, spawn: spawnImpl, timeoutMs });
  return { executable, runner };
}

/**
 * Read the CLI's account state.
 *
 * `auth status --json` always answers, even when nothing is connected: it
 * reports which app is bound and whether each identity has a usable token. That
 * is a better signal than "the last command failed", because it distinguishes
 * "not installed" from "installed but signed out".
 *
 * @param {object} runner - the CLI runner.
 * @returns {Promise<{ ok: boolean, appId: string, brand: string, botReady: boolean, userReady: boolean, userName: string, userOpenId: string, detail: string }>} account facts.
 */
export async function readAccount(runner) {
  try {
    const status = await runner.run(['auth', 'status', '--json'], { command: 'auth status' });
    const bot = status?.identities?.bot ?? {};
    const user = status?.identities?.user ?? {};
    const appId = String(status?.appId ?? '');
    const botReady = bot.status === 'ready' || bot.available === true;
    return {
      ok: appId !== '' && botReady,
      appId,
      brand: String(status?.brand ?? 'feishu'),
      botReady,
      userReady: user.status === 'ready' || user.available === true,
      userName: String(user.userName ?? ''),
      userOpenId: String(user.openId ?? ''),
      detail: appId === ''
        ? 'no app is linked to the CLI yet'
        : (botReady ? '' : 'the app is linked but its bot identity has no usable token'),
    };
  } catch (error) {
    return {
      ok: false,
      appId: '',
      brand: 'feishu',
      botReady: false,
      userReady: false,
      userName: '',
      userOpenId: '',
      detail: error?.message ?? String(error),
    };
  }
}

/**
 * Report the local event bus for the CLI's app.
 *
 * `event status` inspects local buses only, which is exactly the fact this
 * process cares about: a bus that is running and owned by another process would
 * make a second subscription impossible, and the CLI would say so.
 *
 * @param {object} runner - the CLI runner.
 * @returns {Promise<{ running: boolean, detail: string }>} bus facts.
 */
export async function readBusStatus(runner) {
  try {
    const status = await runner.run(['event', 'status', '--json'], { command: 'event status', timeoutMs: 15_000 });
    // The command answers one record per discovered app; "not running" is a
    // normal answer, not an error, so it reads as an empty bus rather than a
    // failure the page should shout about.
    const apps = Array.isArray(status?.apps) ? status.apps : Array.isArray(status) ? status : [];
    const running = apps.some((app) => {
      const bus = app?.bus ?? app;
      return bus?.running === true || bus?.pid !== undefined;
    });
    return { running, detail: running ? 'event bus running' : 'event bus not running' };
  } catch (error) {
    return { running: false, detail: error?.message ?? String(error) };
  }
}

/**
 * Assemble the Settings connection snapshot from CLI facts.
 *
 * `phase` is the one field the page branches on, so it is derived here rather
 * than by the page: the states are ordered by what the user has to do next —
 * install the CLI, connect an account, fix a taken-over bus, or nothing.
 *
 * @param {object} input - live facts.
 * @param {string} input.executable - resolved CLI path ('' when missing).
 * @param {boolean} input.enabled - the bot's global switch.
 * @param {object} input.account - result of {@link readAccount}.
 * @param {object} input.bus - result of {@link readBusStatus}.
 * @param {object} [input.client] - the live client, when one is connected.
 * @param {object} [input.extra] - extra facts (conversations, version, registry size).
 * @returns {object} the snapshot.
 */
export function bridgeSnapshot({ executable, enabled, account, bus, client, extra = {} }) {
  let phase = 'connected';
  let detail = '';
  if (!enabled) {
    phase = 'disabled';
    detail = 'bot switched off in Settings';
  } else if (executable === '') {
    phase = 'no-cli';
    detail = 'lark-cli was not found; install or complete the download of @deepseek-ai/dsh-feishu';
  } else if (!account?.ok) {
    phase = 'signed-out';
    detail = account?.detail || 'the Feishu connector has no usable account';
  } else if (client?.status?.connected === true) {
    phase = 'connected';
    detail = 'event bus ready';
  } else if (client?.status?.detail === 'starting') {
    // A client object exists but has not been subscribed yet; that is the
    // moment before `connect`, not a failure.
    phase = 'connecting';
    detail = 'subscribing to the event bus';
  } else if (typeof client?.status?.detail === 'string' && client.status.detail !== '') {
    phase = 'error';
    detail = client.status.detail;
  } else if (bus?.running === true) {
    // A running bus that this process does not hold is the shape of "another
    // consumer took the app"; the CLI reports it on subscribe, so this is only
    // the pre-subscription reading.
    phase = 'bus-taken';
    detail = 'another process holds this app\'s event bus';
  } else {
    phase = 'connecting';
    detail = 'subscribing to the event bus';
  }
  return {
    phase,
    enabled,
    connected: phase === 'connected',
    configured: account?.ok === true,
    detail,
    cliPath: executable,
    cliProgram: PROGRAM,
    appId: String(account?.appId ?? ''),
    brand: String(account?.brand ?? 'feishu'),
    userName: String(account?.userName ?? ''),
    botName: String(client?.botName ?? ''),
    botOpenId: String(client?.botOpenId ?? ''),
    busRunning: bus?.running === true,
    connectedAt: client?.status?.connectedAt ?? null,
    lastEventAt: client?.status?.lastEventAt ?? null,
    ...extra,
    checkedAt: Date.now(),
  };
}

/**
 * Explain a failed subscription in terms the Settings page can act on.
 *
 * The CLI's one-bus-per-app rejection is the failure worth special-casing: it is
 * not a bug in either plugin, and the only fixes are to stop the other consumer
 * or bind a different app. Everything else keeps its own message.
 *
 * @param {unknown} error - the thrown value.
 * @returns {{ code: string, message: string, hint: string }} the explanation.
 */
export function explainStartFailure(error) {
  const message = error?.message ?? String(error);
  if (/another event bus is already connected/i.test(message)) {
    return {
      code: 'bus-taken',
      message,
      hint: 'Another process is consuming this app\'s events. Stop it (or run `lark-cli event stop` for a local bus) and retry.',
    };
  }
  if (error instanceof LarkCliError && error.missingScopes.length > 0) {
    return {
      code: 'missing-scope',
      message,
      hint: 'The app has not been granted these scopes yet: ' + error.missingScopes.join(', '),
    };
  }
  return { code: 'error', message, hint: '' };
}
