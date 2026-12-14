/**
 * dsh-feishu-agent — Host half.
 *
 * Bridges Feishu into DeepSeek Harness over the long connection:
 *
 *   inbound   `im.message.receive_v1` → conversation key → access check →
 *             command or task → one DSH agent per conversation
 *   outbound  one CardKit card per inbound message, updated in place as the
 *             turn progresses, recoloured by the structured result
 *
 * Design constraints this file enforces:
 *  - only level-1 ("no approval") Feishu scopes are assumed; anything needing
 *    `im:resource` degrades with a notice instead of failing the turn;
 *  - a private chat is one conversation per user; a group message starts a
 *    topic conversation, and `reply_in_thread` is used only where Feishu
 *    actually supports it;
 *  - session identity is durable, so a restart resumes the same DSH session;
 *  - the card is written through a throttled controller, never per token.
 *
 * @module dsh-feishu-agent
 */

import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

import { AccessEventStore } from './lib/access-events.js';
import { Config } from './lib/config.js';
import { createInboundGate } from './lib/inbound-gate.js';
import { ApiError, mountApi } from './lib/http-api.js';
import { FeishuCliClient } from './lib/lark/client.js';
import { findExecutable } from './lib/lark/cli.js';
import { bridgeSnapshot, explainStartFailure, openCli, readAccount, readBusStatus } from './lib/lark/probe.js';
import {
  applyErrorOutcome,
  consoleBaseUrl,
  evaluateScopes,
  feishuErrorDetails,
  maskAppId,
  requirementsFor,
} from './lib/permissions.js';
import { shortId } from './lib/card/renderer.js';
import { ConversationManager } from './lib/session/manager.js';
import { SessionRegistry, checkAccess, conversationKeyFor } from './lib/session/registry.js';
import { helpText, parseCommand, statusText } from './lib/commands.js';
import { ApprovalBridge } from './lib/approval/bridge.js';

export const name = 'feishu-agent';

/** Services this plugin reads. `agents` is the only hard requirement. */
export const inject = ['agents'];

/** Service this plugin publishes for other plugins to reach the bridge. */
export const provide = ['feishuAgent'];

/** Prompt section name carrying the plugin's reply conventions. */
const PROMPT_SECTION = 'feishu-agent';

/** Package version, reported by the Settings status card. */
const VERSION = (() => {
  try {
    return String(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version ?? '');
  } catch {
    return '';
  }
})();

/**
 * Feishu caps `scope.apply` at ten requests per app version and tenant; an
 * identical pending set is therefore not re-requested within this window.
 */
const APPLY_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * How long the refusal list waits for missing display names before answering.
 *
 * The page polls, so an unresolved name would only appear on the next tick; a
 * short head start makes the first paint already carry the name in the common
 * case, while a slow Feishu call cannot turn the route into a spinner.
 */
const ACCESS_NAME_WAIT_MS = 1500;

/**
 * Defaults for the reaction block, applied by the Host rather than only by the
 * schema.
 *
 * The manager reads `reaction.*` through `.get()`, so a deployment that
 * predates the block (an older stored config, a test double) would otherwise
 * get `undefined` and silently lose the marks. Filling the gaps here keeps the
 * schema the single source of truth for the *values* while making their absence
 * harmless.
 *
 * @param {object} config - live config refs.
 * @returns {object} a config whose `reaction` group always answers.
 */
function withReactionDefaults(config) {
  const fallback = { enabled: true, typing: 'Typing', done: 'DONE', failed: 'PETRIFIED' };
  const reaction = {};
  for (const [key, value] of Object.entries(fallback)) {
    const ref = config?.reaction?.[key];
    reaction[key] = typeof ref?.get === 'function' ? ref : { get: () => value };
  }
  return { ...config, reaction };
}

/**
 * Mount the plugin.
 *
 * @param {object} ctx - plugin context.
 * @param {object} config - live Config refs (volatile fields support `.get()`).
 */
export function apply(ctx, config) {
  const logger = ctx.logger?.(name) ?? console;
  const log = (level, message, ...rest) => {
    const fn = logger[level] ?? logger.info ?? (() => {});
    try {
      fn.call(logger, message, ...rest);
    } catch {
      /* logging never breaks the bridge */
    }
  };
  const debug = (message, ...rest) => {
    if (config?.connection?.debug?.get?.() === true) log('info', message, ...rest);
  };
  const warn = (message) => log('warn', message);

  /**
   * Whether the bot's global switch is on.
   *
   * An absent ref answers `true`: an older stored config, a test double or a
   * deployment that predates the switch keeps the bot running.
   *
   * @returns {boolean} on state.
   */
  const bridgeEnabled = () => config?.connection?.enabled?.get?.() !== false;

  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh');
  const storeDir = join(home, 'feishu-agent');

  /** @type {FeishuCliClient|null} */
  let feishu = null;
  /** @type {SessionRegistry|null} */
  let registry = null;
  /**
   * Recent allowlist refusals.
   *
   * Created with the plugin rather than with the connection: the Settings page
   * must be able to list and clear them while the bot is switched off or its
   * credentials are still missing, which is exactly when an administrator is
   * most likely to be fixing access.
   */
  const accessStore = new AccessEventStore({ directory: storeDir, warn });
  /**
   * The store's first read.
   *
   * Every Settings route awaits it: a page opened right after the plugin mounts
   * would otherwise list refusals from memory only and look empty until the
   * file finished loading, which is indistinguishable from "nobody was refused".
   */
  const accessReady = accessStore.load();
  /** @type {ConversationManager|null} */
  let conversations = null;
  /** @type {ApprovalBridge|null} */
  let approvals = null;
  let connectPromise = null;
  /** The CLI installation the live subscription was opened with, so a change can be detected. */
  let liveExecutable = '';
  let disposed = false;
  let idleTimer = null;
  /** Last connection failure, so Settings can explain why the bridge is down. */
  let lastStartError = '';
  /** Most recent authorization request: { signature, at }, for the cooldown. */
  let lastApply = null;
  /**
   * Drops messages created while the bot was off and redeliveries of ones
   * already handled. Reset when a long connection comes up.
   */
  const inboundGate = createInboundGate();
  /**
   * Monotonic connection-attempt id. A superseded attempt may finish after its
   * replacement started; the guard keeps it from touching live state.
   */
  let startGeneration = 0;
  /** The CLI path the pending attempt is using, so a settings event can leave it alone. */
  let pendingExecutable = '';

  /**
   * Record the bridge's observable state next to the conversation store.
   *
   * The plugin has no UI of its own on the Host side, so this file is what a
   * support session (or the user) can read to tell "disconnected" apart from
   * "connected but receiving nothing".
   *
   * @param {object} patch - fields to merge into the status document.
   * @returns {Promise<void>}
   */
  const writeStatus = async (patch) => {
    try {
      await mkdir(storeDir, { recursive: true });
      const file = join(storeDir, 'status.json');
      let current = {};
      try {
        current = JSON.parse(await readFile(file, 'utf8'));
      } catch {
        current = {};
      }
      await writeFile(
        file,
        JSON.stringify({
          ...current,
          ...patch,
          enabled: bridgeEnabled(),
          cliPath: liveExecutable,
          appId: String(feishu?.appId ?? ''),
          conversations: registry?.size ?? 0,
          updatedAt: Date.now(),
        }, null, 2),
        'utf8',
      );
    } catch {
      /* diagnostics never fail the bridge */
    }
  };

  /**
   * Bring the bridge up: registry, then the event subscription.
   *
   * Idempotent at every stage, which matters because the subscription can be
   * retried after a transient failure: the approval waterfall and the session
   * layer are mounted once, and a retry only re-subscribes.
   *
   * @returns {Promise<void>}
   */
  const start = async () => {
    if (disposed) return;
    if (!bridgeEnabled()) {
      await writeStatus({ phase: 'disabled', detail: 'bot switched off in Settings', connectedAt: null });
      return;
    }
    if (connectPromise) return connectPromise;
    const generation = ++startGeneration;
    connectPromise = (async () => {
      try {
        // The connection belongs to the official Feishu connector: it owns
        // `lark-cli`, the app binding and the single event bus Feishu allows per
        // app. This plugin only attaches to that bus, so "is there a connection"
        // here means "is the CLI installed and its account usable".
        const cli = openCli({
          binDir: config.connection.binDir.get(),
          log: (level, message) => log(level, message),
        });
        pendingExecutable = cli.executable;
        lastStartError = '';
        if (cli.executable === '') {
          log(
            'warn',
            'feishu-agent: lark-cli was not found — install @deepseek-ai/dsh-feishu (or finish its CLI download) and connect the Feishu account on its plugin page. The bridge stays disconnected.',
          );
          await writeStatus({ phase: 'no-cli', detail: 'lark-cli not found', connectedAt: null });
          return;
        }
        const account = await readAccount(cli.runner);
        if (!account.ok) {
          log('warn', `feishu-agent: the Feishu CLI has no usable account (${account.detail})`);
          await writeStatus({ phase: 'signed-out', detail: account.detail, connectedAt: null });
          return;
        }

        // A previous attempt may have built the session layer and then failed at
        // the subscription; reuse it rather than subscribing twice.
        if (!conversations) {
          await mkdir(storeDir, { recursive: true });
          registry = new SessionRegistry({ directory: storeDir, warn });
          await registry.load();
          if (generation !== startGeneration) return;

          conversations = new ConversationManager({
            ctx,
            config: withReactionDefaults(config),
            registry,
            storeDir,
            log,
            warn,
            replyConvention,
          });
          await conversations.load();
          if (generation !== startGeneration) return;

          approvals = new ApprovalBridge({
            ctx,
            config,
            registry,
            send: (chatId, card) => sendCardTo(chatId, card),
            log,
            warn,
          });
          approvals.mount();
          conversations.attachApprovals(approvals);
        }

        await feishu?.dispose();
        if (generation !== startGeneration) return;

        const client = new FeishuCliClient({
          runner: cli.runner,
          executable: cli.executable,
          log: (level, message) => log(level, message),
        });
        // The account facts are read through the same runner the client uses, so
        // the App ID in the status document is the one the CLI is actually bound
        // to — not a value this plugin keeps a copy of.
        client.appId = account.appId;
        client.brand = account.brand;
        feishu = client;
        // A connection that just came up marks the boundary between replayed
        // history and live input. Reconnects move it forward too: a backlog
        // flushed after a dropped socket must not run as new turns.
        client.on('ready', () => inboundGate.reset());
        client.on('message', (event) => {
          void handleInbound(event).catch((error) => {
            log('error', `feishu-agent: inbound failed: ${error?.message ?? error}`);
          });
        });
        client.on('cardAction', (event) => {
          void approvals?.handleCallback(event).catch((error) => {
            log('warn', `feishu-agent: card callback failed: ${error?.message ?? error}`);
          });
        });
        conversations.attachFeishu(client);

        await client.connect();
        if (generation !== startGeneration) {
          // Superseded while the handshake was in flight: drop this socket and
          // leave the replacement alone. Clear the pointer only when it is still
          // this client, so a switch-off that raced the assignment cannot leave
          // a disposed client looking connected to the next reconcile.
          if (feishu === client) feishu = null;
          await client.dispose();
          return;
        }
        // The subscription resolves only after the CLI announced readiness, so
        // the floor can be taken here: everything before it is history.
        if (inboundGate.floor() === 0) inboundGate.reset();
        liveExecutable = cli.executable;
        lastStartError = '';
        startIdleSweeper();
        await writeStatus({ connectedAt: Date.now(), phase: 'connected', detail: 'event bus ready' });
        log('info', `feishu-agent: subscribed (${registry.size} stored conversation(s))`);
      } catch (error) {
        if (generation !== startGeneration) return;
        throw error;
      }
    })().finally(() => {
      if (generation === startGeneration) {
        connectPromise = null;
        pendingExecutable = '';
      }
    });
    return connectPromise;
  };

  /**
   * Tear down the current subscription and start a fresh attempt.
   *
   * A subscription can wedge — the CLI's bus may be held by another process, or
   * a child may never announce readiness — so an in-flight attempt is orphaned
   * rather than awaited. The generation guard keeps a superseded attempt from
   * writing state after its replacement started.
   *
   * @returns {Promise<void>} settles after the new attempt has been kicked off.
   */
  const restartConnection = async () => {
    startGeneration += 1;
    connectPromise = null;
    pendingExecutable = '';
    lastStartError = '';
    const previous = feishu;
    feishu = null;
    try {
      await previous?.dispose();
    } catch {
      /* a broken subscription must not block the retry */
    }
    liveExecutable = '';
    void start().catch((error) => {
      if (disposed) return;
      lastStartError = explainStartFailure(error).message;
      log('error', `feishu-agent: connection attempt failed: ${lastStartError}`);
      void writeStatus({ phase: 'error', detail: lastStartError });
    });
  };

  /**
   * Close the bridge on the global switch.
   *
   * Disposing the client ends the event subscription — the CLI's own bus, and
   * with it the account, stays exactly as the connector left it. Clearing
   * `liveExecutable` makes the settings listener subscribe again when the switch
   * comes back on. A turn that is already running keeps going locally: its card
   * updates are dropped while the subscription is closed and resume once it is
   * back, because the manager resolves the live client per write.
   *
   * @param {string} [reason] - detail shown by the Settings status card.
   * @returns {Promise<void>}
   */
  const stopBridge = async (reason = 'bot switched off in Settings') => {
    startGeneration += 1;
    connectPromise = null;
    pendingExecutable = '';
    liveExecutable = '';
    lastStartError = '';
    const previous = feishu;
    feishu = null;
    try {
      await previous?.dispose();
    } catch {
      /* a broken subscription must not block the switch */
    }
    await writeStatus({ phase: 'disabled', detail: reason, connectedAt: null });
    log('info', 'feishu-agent: bot switched off; event subscription closed');
  };

  /** Sweep idle conversations on a coarse timer. */
  const startIdleSweeper = () => {
    if (idleTimer) return;
    idleTimer = setInterval(() => {
      void (async () => {
        const minutes = config.session.idleTimeoutMin.get();
        // Reclaim the agent but keep the mapping: forgetting it would silently
        // detach the chat from its session, so the next message would start a
        // new one and the old session would be orphaned in the UI.
        const idle = registry?.idleBindings(minutes) ?? [];
        for (const binding of idle) {
          if (!conversations?.isLive(binding.key)) continue;
          await conversations.release(binding.key, { dispose: true, keepBinding: true, quiet: true });
          debug('feishu-agent: released idle agent for %s (session kept)', binding.key);
        }
      })().catch(() => {});
    }, 60_000);
    idleTimer.unref?.();
  };

  // ── settings status and permission self-check ───────────────────────────
  //
  // The Settings page is a browser plugin: it cannot read Host services through
  // Cordis, so everything it shows travels over a same-origin HTTP route mounted
  // below. These helpers compose the live snapshot and run the two Feishu
  // permission endpoints; nothing here starts or reopens the long connection.

  /**
   * Feature flags that decide which optional permissions are required.
   * @returns {{ requireMentionInGroup: boolean, attachmentsEnabled: boolean, quotedContext: boolean, reactions: boolean }} flags.
   */
  const featureFlags = () => ({
    requireMentionInGroup: config.access.requireMentionInGroup.get() !== false,
    attachmentsEnabled: config.attachments.enabled.get() !== false,
    quotedContext: config.session.context.quoted.get() !== false,
    reactions: config.reaction?.enabled?.get?.() !== false,
  });

  /**
   * The CLI runner for calls that need no subscription.
   *
   * Permission checks and account reads are plain CLI calls, so they work while
   * the event streams are still connecting and must never disturb them.
   *
   * @returns {{ executable: string, runner: object|null }} the CLI.
   */
  const apiCli = () => openCli({
    binDir: config.connection.binDir.get(),
    log: (level, message) => log(level, message),
  });

  /**
   * The Settings connection snapshot.
   *
   * It answers "can this bridge receive and answer messages", which is now a
   * question about the CLI and its account rather than about a socket this
   * process holds. `account` and `bus` are probed here instead of cached: the
   * user may install the CLI, link an app or stop a competing consumer at any
   * moment, and a stale snapshot would send them to fix the wrong thing.
   *
   * @returns {Promise<object>} JSON-serializable bridge facts.
   */
  const bridgeStatus = async () => {
    const cli = apiCli();
    const account = cli.runner === null
      ? { ok: false, appId: '', brand: 'feishu', botReady: false, userReady: false, userName: '', userOpenId: '', detail: 'lark-cli not found' }
      : await readAccount(cli.runner);
    const bus = cli.runner === null ? { running: false, detail: '' } : await readBusStatus(cli.runner);
    const enabled = bridgeEnabled();
    const snapshot = bridgeSnapshot({
      executable: cli.executable,
      enabled,
      account,
      bus,
      client: feishu,
      extra: {
        conversations: registry?.size ?? 0,
        consoleBase: account.ok ? consoleBaseUrl(account.brand === 'lark' ? 'lark' : 'feishu', account.appId) : '',
        version: VERSION,
        pendingStart: connectPromise !== null,
      },
    });
    if (!enabled) return snapshot;
    // A failure recorded by the last attempt outranks the pre-subscription
    // reading: it names what actually went wrong.
    if (lastStartError !== '' && snapshot.phase !== 'connected') {
      const explained = explainStartFailure({ message: lastStartError });
      return { ...snapshot, phase: explained.code === 'bus-taken' ? 'bus-taken' : 'error', detail: explained.message, hint: explained.hint };
    }
    return snapshot;
  };

  /**
   * The CLI context a permission operation needs.
   * @returns {{ executable: string, runner: object, appId: string, brand: 'feishu'|'lark' }} the context.
   */
  const permissionContext = async () => {
    const cli = apiCli();
    if (cli.runner === null) {
      throw new ApiError(400, 'no-cli', 'lark-cli was not found; install @deepseek-ai/dsh-feishu or finish its CLI download first.');
    }
    const account = await readAccount(cli.runner);
    if (!account.ok) {
      throw new ApiError(400, 'not-configured', account.detail || 'The Feishu CLI has no usable account; connect one on the connector\'s plugin page.');
    }
    return {
      executable: cli.executable,
      runner: cli.runner,
      appId: account.appId,
      brand: account.brand === 'lark' ? 'lark' : 'feishu',
    };
  };

  /**
   * Read the tenant's scope grants and compare them with the configured features.
   * @param {object} context - result of {@link permissionContext}.
   * @returns {Promise<object>} the check result.
   */
  const readScopes = async (context) => {
    const client = new FeishuCliClient({ runner: context.runner, executable: context.executable });
    let listed;
    try {
      listed = await client.listScopes();
    } catch (error) {
      const details = feishuErrorDetails(error);
      throw new ApiError(502, 'feishu-error', details.message, {
        feishuCode: details.code,
        logId: details.logId,
        helps: details.helps,
      });
    }
    return {
      ...evaluateScopes(listed, requirementsFor(featureFlags())),
      consoleBase: consoleBaseUrl(context.brand, context.appId),
    };
  };

  /**
   * Check whether every needed Feishu scope is granted.
   * @returns {Promise<object>} the check result.
   */
  const checkPermissions = async () => readScopes(await permissionContext());

  /**
   * Ask the tenant administrator for the scopes that are still pending.
   *
   * Feishu applies for every unauthorized scope of the app at once and caps that
   * at ten requests per app version, so an identical pending set is not
   * re-requested within the cooldown window.
   *
   * @returns {Promise<object>} the apply outcome with a fresh check attached.
   */
  const applyPermissions = async () => {
    const context = await permissionContext();
    const client = new FeishuCliClient({ runner: context.runner, executable: context.executable });
    const before = await readScopes(context);
    if (before.complete) {
      return { applied: false, code: 'already-complete', appliedAt: null, message: '', check: before };
    }
    if (!before.canApply) {
      return { applied: false, code: 'not-applicable', appliedAt: null, message: '', check: before };
    }
    const signature = before.pendingScopes.join('\u0000');
    const now = Date.now();
    if (lastApply && lastApply.signature === signature && now - lastApply.at < APPLY_COOLDOWN_MS) {
      return { applied: false, code: 'cooldown', appliedAt: lastApply.at, message: '', check: before };
    }
    try {
      await client.applyScopes();
    } catch (error) {
      const outcome = applyErrorOutcome(error);
      if (!outcome.handled) {
        throw new ApiError(502, 'apply-failed', outcome.message, {
          feishuCode: outcome.details.code,
          logId: outcome.details.logId,
          helps: outcome.details.helps,
        });
      }
      lastApply = { signature, at: now };
      // "Nothing left to authorize" is a race: re-read so the page can show the
      // grant that just landed instead of the stale pending list.
      const check = outcome.code === 'no-pending' ? await readScopes(context) : before;
      return { applied: false, code: outcome.code, appliedAt: now, message: outcome.message, check };
    }
    lastApply = { signature, at: now };
    let check = before;
    try {
      check = await readScopes(context);
    } catch {
      /* the request was accepted; a failed re-read must not hide that */
    }
    return { applied: true, code: 'applied', appliedAt: now, message: '', check };
  };

  /**
   * Re-subscribe after a failure.
   * @returns {Promise<{ accepted: boolean, status: object }>} whether a new attempt started.
   */
  const reconnectBridge = async () => {
    if (!bridgeEnabled()) {
      throw new ApiError(409, 'disabled', 'The bot is switched off in Settings → Connection. Turn it on and save before reconnecting.');
    }
    const cli = apiCli();
    if (cli.runner === null) {
      throw new ApiError(400, 'no-cli', 'lark-cli was not found; install @deepseek-ai/dsh-feishu or finish its CLI download first.');
    }
    const account = await readAccount(cli.runner);
    if (!account.ok) {
      throw new ApiError(400, 'not-configured', account.detail || 'The Feishu CLI has no usable account; connect one on the connector\'s plugin page.');
    }
    // Force a fresh attempt even when one is still in flight: a subscription can
    // wedge on a bus another process holds, and waiting would make this dead.
    await restartConnection();
    return { accepted: true, status: await bridgeStatus() };
  };

  /**
   * Make the running bridge match the global switch.
   *
   * Called on every settings change: switching off closes the subscription,
   * switching on subscribes again. The caller checks once more shortly after the
   * event, because the settings service can announce a write before these live
   * config refs observe it.
   *
   * @returns {void}
   */
  const reconcileSwitch = () => {
    if (disposed) return;
    if (!bridgeEnabled()) {
      if (feishu !== null || connectPromise !== null || liveExecutable !== '') void stopBridge();
      return;
    }
    // Already subscribed, or an attempt is in flight: nothing to do.
    if (feishu !== null || connectPromise !== null) return;
    void start().catch((error) => {
      if (disposed) return;
      lastStartError = explainStartFailure(error).message;
      log('error', `feishu-agent: connection attempt failed: ${lastStartError}`);
      void writeStatus({ phase: 'error', detail: lastStartError });
    });
  };

  // ── inbound ─────────────────────────────────────────────────────────────

  /**
   * Expand one merged-forward message into the conversation it carries.
   *
   * Feishu delivers a forward as a message whose body is the literal string
   * "Merged and Forwarded Message" and keeps the forwarded messages behind a
   * message read. Reading it back is not optional: without it the user's
   * forward reaches the bridge as an empty message and is answered with
   * "这条消息里没有可处理的文字", which is the one thing they did not ask about.
   *
   * @param {object} event - inbound merge_forward event.
   * @returns {Promise<{ text: string, detail: string }>} the rendered record, or why it could not be read.
   */
  const readForwarded = async (event) => {
    // An older wiring (or a test double) may not expose the read at all; that is
    // the same situation as a rejected call, not a reason to throw.
    if (typeof feishu?.getMessage !== 'function') return { text: '', detail: '飞书连接尚未就绪，这条转发记录暂时读不出来。' };
    try {
      // The limit is read live, so raising it applies to the next forward; an
      // older stored config without the field falls back to the read default.
      const message = await feishu.getMessage(event.messageId, {
        forwardMaxChars: config.session.context?.forwardMaxChars?.get?.(),
      });
      if (!message) return { text: '', detail: '' };
      if (message.deleted === true) return { text: '', detail: '这条转发记录已被撤回。' };
      const text = String(message.text ?? '').trim();
      if (text) return { text, detail: '' };
      return { text: '', detail: '这条转发记录里没有可读的文字。' };
    } catch (error) {
      log('debug', `feishu-agent: cannot read forwarded message ${event.messageId} (${error?.message ?? error})`);
      return {
        text: '',
        detail: '读取转发记录需要飞书权限 im:message:readonly；未授权时无法展开。也可以改用截图或文字直接发送。',
      };
    }
  };

  /**
   * Explain one access refusal to the private-chat sender.
   *
   * Only private chats are answered: the refusal names the sender's own open_id,
   * which belongs in the admin's config rather than in a group's message list.
   *
   * @param {object} event - normalized inbound event.
   * @returns {string} the message to send back.
   */
  const denialText = (event) =>
    `⛔ 未授权。\n请管理员在插件配置的 access.allowUsers 中加入 \`${event.senderOpenId}\`，或把 access.mode 设为 open。`;

  /**
   * The live settings service, captured when the Host publishes one.
   *
   * Allowlisting from the Settings page has to persist the new list: it is the
   * profile's configuration, not page state, and the running bridge reads it
   * through live refs. Writing through the settings service is what makes the
   * one-click button both durable and immediately effective.
   *
   * Held rather than looked up per call because the service arrives through a
   * scoped inject child, not through this plugin's own inject list; a bare
   * ctx.get('settings') answers undefined on a Host that does mount it.
   *
   * @type {{ current: object|null }}
   */
  const settingsRef = { current: null };

  /**
   * The settings service, or null when this deployment has none.
   * @returns {object|null} the service.
   */
  const settingsService = () =>
    settingsRef.current && typeof settingsRef.current.mutate === 'function' ? settingsRef.current : null;

  /**
   * Resolve the display name of the person a refusal row describes.
   *
   * The message itself is the best source: `im.message.get` returns the sender's
   * name with `with_sender_name`, and that only needs the message-read scope the
   * bridge already has — no contact permission. The member list is the fallback
   * for a message that can no longer be read (recalled, or recorded by an older
   * build); the contact API is last, because it is the optional scope a
   * one-click created app usually does not carry.
   *
   * @param {object} row - the stored refusal.
   * @returns {Promise<string>} the name, or '' when every source is unavailable.
   */
  const resolveAccessSenderName = async (row) => {
    if (row.senderName !== '') return row.senderName;
    if (!feishu) return '';
    if (row.messageId !== '') {
      try {
        const name = await feishu.getSenderName(row.messageId);
        if (name !== '') return name;
      } catch (error) {
        log('debug', `feishu-agent: cannot read sender of ${row.messageId}: ${error?.message ?? error}`);
      }
    }
    const memberName = await feishu.getChatMemberName(row.chatId, row.senderOpenId);
    if (memberName !== '') return memberName;
    return await feishu.getUserName(row.senderOpenId);
  };

  /** Refusal rows whose names are being resolved right now, so callers do not stack lookups. */
  const accessEnrichInflight = new Set();
  /** Rows already retried by the list read, so an unresolvable id is asked once per process. */
  const accessEnrichAttempted = new Set();

  /**
   * Fill in the display names a refusal could not resolve synchronously.
   *
   * The inbound path must not wait on API reads before deciding access, so the
   * row is stored with ids only and the names are attached afterwards. A row
   * whose message and chat are both unreadable keeps its bare id, which is what
   * the page already renders for an unresolved name.
   *
   * @param {object} row - the stored refusal.
   * @returns {Promise<void>}
   */
  const enrichAccessEvent = async (row) => {
    if (!feishu) return;
    try {
      const senderName = await resolveAccessSenderName(row);
      const chatName = row.chatType === 'group' && !row.chatName ? (await feishu.getChatInfo(row.chatId)).name : row.chatName;
      if (senderName === row.senderName && chatName === row.chatName) return;
      accessStore.enrich(row.id, { senderName, chatName });
    } catch (error) {
      log('debug', `feishu-agent: cannot resolve names for ${row.id}: ${error?.message ?? error}`);
    }
  };

  /**
   * Enrich one row in the background, at most one lookup per row at a time.
   * @param {object} row - the stored refusal.
   * @returns {void}
   */
  const enrichAccessEventDetached = (row) => {
    if (accessEnrichInflight.has(row.id)) return;
    accessEnrichInflight.add(row.id);
    void enrichAccessEvent(row).finally(() => accessEnrichInflight.delete(row.id));
  };

  /**
   * Resolve names for rows already on disk, at most once per row per process.
   *
   * Rows recorded before names were resolvable — or whose lookup failed at the
   * time — would otherwise stay bare forever. The Settings page polls the list,
   * so healing the rows in the background costs the route no latency and the
   * names appear on the next refresh.
   *
   * @param {object[]} rows - the rows just listed.
   * @returns {void}
   */
  const healAccessEventNames = (rows) => {
    /** @type {Promise<void>[]} */
    const pending = [];
    if (!feishu) return pending;
    for (const row of rows) {
      const missingSender = row.senderName === '';
      const missingChat = row.chatType === 'group' && row.chatName === '';
      if (!missingSender && !missingChat) continue;
      if (accessEnrichInflight.has(row.id) || accessEnrichAttempted.has(row.id)) continue;
      accessEnrichAttempted.add(row.id);
      accessEnrichInflight.add(row.id);
      pending.push(enrichAccessEvent(row).finally(() => accessEnrichInflight.delete(row.id)));
    }
    return pending;
  };

  /**
   * Reduce one allowlist entry to the bare id it names.
   *
   * The schema accepts a `feishu:` (and `feishu:chat:`) prefix as an alternative
   * spelling, so "is this sender already listed?" must compare the ids, not the
   * strings — otherwise a hand-written entry and the button's canonical one
   * would look like two different people.
   *
   * @param {unknown} value - configured or candidate entry.
   * @returns {string} the bare id.
   */
  const allowlistKey = (value) => String(value ?? '').trim().replace(/^feishu:chat:/, '').replace(/^feishu:/, '');

  /**
   * The canonical spelling this plugin writes into the allowlists.
   *
   * The prefixed form is what the Config descriptions document, and it keeps a
   * user id from ever being mistaken for a chat id if the two are read side by
   * side in the file.
   *
   * @param {string} bare - the id.
   * @param {'user'|'chat'} kind - which list it belongs to.
   * @returns {string} the entry to store.
   */
  const allowlistEntry = (bare, kind) => (kind === 'chat' ? `feishu:chat:${bare}` : `feishu:${bare}`);

  /**
   * Add one refused sender (and, in a group, its chat) to the allowlists.
   *
   * Both lists are requirements in `allowlist` mode, so allowing only the
   * sender would leave a group conversation still refused — the button would
   * look like it worked and change nothing. Private chats need the user only.
   *
   * @param {{ id?: string }} query - request query naming the refusal row.
   * @returns {Promise<object>} the new lists, the allowed row and the remaining events.
   */
  const allowAccessEvent = async (query) => {
    await accessReady;
    const id = String(query?.id ?? '');
    if (id === '') throw new ApiError(400, 'missing-id', 'An access event id is required.');
    const row = accessStore.list().find((entry) => entry.id === id);
    if (!row) throw new ApiError(404, 'event-not-found', 'That access event is no longer recorded.');

    const users = (config.access.allowUsers.get() ?? []).map((entry) => String(entry));
    const chats = (config.access.allowChats.get() ?? []).map((entry) => String(entry));
    const hasUser = users.some((entry) => allowlistKey(entry) === row.senderOpenId);
    const hasChat = chats.some((entry) => allowlistKey(entry) === row.chatId);
    // A group needs the chat too: allowing only the sender would leave the very
    // conversation that was refused still refused.
    const needsChat = row.chatType === 'group' && !hasChat;
    const changed = !hasUser || needsChat;

    if (changed) {
      const settings = settingsService();
      if (!settings) {
        throw new ApiError(503, 'settings-unavailable', 'This Host does not serve the settings service, so the allowlist cannot be written. Add the entry in the plugin configuration file instead.');
      }
      /** @type {Array<{ op: 'set', path: string[], value: unknown }>} */
      const ops = [];
      if (!hasUser) ops.push({ op: 'set', path: ['access', 'allowUsers'], value: [...users, allowlistEntry(row.senderOpenId, 'user')] });
      if (needsChat) ops.push({ op: 'set', path: ['access', 'allowChats'], value: [...chats, allowlistEntry(row.chatId, 'chat')] });
      await settings.mutate('feishu-agent', ops);
      log('info', `feishu-agent: allowlisted ${row.senderOpenId}${needsChat ? ` and ${row.chatId}` : ''} from Settings`);
    }

    // The row has done its job: nothing about it is still actionable.
    accessStore.remove(row.id);
    return {
      allowed: {
        userId: row.senderOpenId,
        chatId: needsChat ? row.chatId : '',
        alreadyPresent: !changed,
      },
      events: accessStore.list(),
    };
  };

  /**
   * Forget one refusal without allowing it.
   * @param {{ id?: string }} query - request query naming the row.
   * @returns {object} the remaining events.
   */
  const dismissAccessEvent = async (query) => {
    await accessReady;
    const id = String(query?.id ?? '');
    if (id === '') throw new ApiError(400, 'missing-id', 'An access event id is required.');
    if (!accessStore.remove(id)) {
      // Already gone (another tab dismissed it): answer the current list rather
      // than fail an idempotent action.
      return { events: accessStore.list() };
    }
    return { events: accessStore.list() };
  };

  /**
   * Forget every refusal.
   * @returns {object} the empty list.
   */
  const clearAccessEvents = async () => {
    await accessReady;
    accessStore.clear();
    return { events: [] };
  };

  /**
   * The Settings view of recent refusals.
   * @returns {object} mode, the events and the live allowlists.
   */
  const readAccessEvents = async () => {
    await accessReady;
    // Fill in names the refusal could not resolve at the time. Wait a short
    // budget for them so the first paint already reads as a person; a slower
    // lookup keeps running and the page's poll shows it on the next tick.
    const pending = healAccessEventNames(accessStore.list());
    if (pending.length > 0) {
      let timer = null;
      const budget = new Promise((resolve) => {
        timer = setTimeout(resolve, ACCESS_NAME_WAIT_MS);
        timer.unref?.();
      });
      await Promise.race([Promise.allSettled(pending), budget]);
      clearTimeout(timer);
    }
    const events = accessStore.list();
    return {
      mode: String(config.access.mode.get?.() ?? 'open'),
      events,
      allowUsers: (config.access.allowUsers.get?.() ?? []).map((entry) => String(entry)),
      allowChats: (config.access.allowChats.get?.() ?? []).map((entry) => String(entry)),
      file: accessStore.file,
    };
  };

  /**
   * Handle one normalized inbound message end to end.
   * @param {object} event - normalized inbound event.
   * @returns {Promise<void>}
   */
  const handleInbound = async (event) => {
    if (disposed || !bridgeEnabled()) return;
    if (!event?.chatId || !event?.senderOpenId) return;
    // History is not input: a backlog replayed when the socket reopens (or the
    // bot is switched back on) is dropped before it can start a turn, and a
    // redelivered message id never runs twice on the same connection.
    if (!inboundGate.accept(event)) {
      const created = Number.isFinite(event.createTime) ? new Date(event.createTime).toISOString() : 'unknown';
      log('info', `feishu-agent: ignored replayed ${event.messageId} (created ${created})`);
      return;
    }
    debug('feishu-agent: inbound %s type=%s mentionedBot=%s', event.messageId, event.messageType, event.mentionedBot);
    void writeStatus({ lastEventAt: Date.now(), lastChatType: event.chatType, lastMessageType: event.messageType });

    const access = {
      mode: config.access.mode.get(),
      allowUsers: config.access.allowUsers.get(),
      allowChats: config.access.allowChats.get(),
    };

    // Group messages are only delivered for @-mentions when only the level-1
    // group scope is granted; filtering again keeps a broader scope from
    // turning the bot into a chat listener.
    if (event.chatType === 'group' && config.access.requireMentionInGroup.get() && !event.mentionedBot) return;

    const verdict = checkAccess(access, event);
    if (!verdict.allowed) {
      log('info', `feishu-agent: rejected ${event.chatId} sender=${event.senderOpenId} (${verdict.reason})`);
      // Keep the refusal actionable. A dropped message leaves the admin nothing
      // to click, so the row is stored and the Settings page offers to allow
      // this sender (and, in a group, this chat) in one step.
      const recorded = accessStore.record({
        chatType: event.chatType,
        chatId: event.chatId,
        senderOpenId: event.senderOpenId,
        senderName: event.senderName,
        messageId: event.messageId,
        reason: verdict.reason,
        text: event.text,
      });
      if (recorded !== null) enrichAccessEventDetached(recorded);
      // A refused group message is left unanswered on purpose: the group may be
      // large, and "you are not allowlisted" is for the admin, not the room. The
      // log line above carries the same facts for whoever runs the deployment.
      if (event.chatType !== 'group') await sendText(event, denialText(event));
      return;
    }

    const conversation = conversationKeyFor(event);
    const text = String(event.text ?? '').trim();

    const command = parseCommand(text);
    if (command) {
      await runCommand(event, conversation, command);
      return;
    }

    // A waiting question owns the next plain text in its conversation. The
    // card's buttons are one answer path; typing is the other, and the only
    // one a question without options has. Commands were handled first, so
    // /stop still aborts a turn stuck on a question instead of answering it.
    const answeringSession = event.messageType === 'text' ? registry?.get(conversation)?.sessionId : undefined;
    if (answeringSession && approvals?.answerWithText?.({
      chatId: event.chatId,
      sessionId: answeringSession,
      text,
    }) === true) {
      log('info', `feishu-agent: text reply answered the pending question in ${event.chatId}`);
      return;
    }

    // A merged forward is not an empty message: Feishu hands the event only the
    // placeholder string and keeps every forwarded message behind a read. It is
    // handled before the attachment branch because it is text the user meant to
    // send, not a file to save.
    if (event.messageType === 'merge_forward') {
      const forwarded = await readForwarded(event);
      if (forwarded.text) {
        await conversations.dispatchTask(event, conversation, forwarded.text);
        return;
      }
      await sendText(event, `⚠️ 这条转发的聊天记录没读出来。${forwarded.detail ? `\n${forwarded.detail}` : ''}`);
      return;
    }

    if (event.messageType !== 'text' && event.messageType !== 'post') {
      const saved = await conversations.saveAttachments(event, conversation);
      if (saved.saved.length > 0) {
        const listing = saved.saved.map((path) => `- \`${path}\``).join('\n');
        await conversations.dispatchTask(event, conversation, `用户发来了附件，已保存到会话工作区：\n${listing}\n\n请读取这些文件后继续处理。`);
        return;
      }
      const detail = saved.detail || (saved.skipped.length > 0 ? `未能保存：${saved.skipped.join('、')}` : '');
      await sendText(event, `⚠️ 这条消息里没有可处理的文字${detail ? `\n${detail}` : ''}`);
      return;
    }

    await conversations.dispatchTask(event, conversation, text);
  };

  /**
   * Execute one chat command.
   * @param {object} event - inbound event.
   * @param {object} conversation - conversation identity.
   * @param {{ name: string, args: string[] }} command - parsed command.
   * @returns {Promise<void>}
   */
  const runCommand = async (event, conversation, command) => {
    const binding = registry.get(conversation.key);

    switch (command.name) {
      case 'help':
        await sendText(event, helpText({
          provider: config.session.provider.get(),
          model: config.session.model.get(),
          effort: config.session.reasoningEffort.get(),
        }));
        return;

      case 'new':
      case 'reset': {
        if (binding) await conversations.release(conversation.key, { dispose: true });
        const created = await conversations.createBinding(event, conversation);
        await sendText(event, `✅ 新会话已就绪（\`${shortId(created.sessionId)}\`）。\n直接发消息即可开始。`);
        return;
      }

      case 'stop': {
        const stopped = await conversations.stop(conversation.key);
        await sendText(event, stopped ? '⏹ 已停止当前任务。' : 'ℹ️ 当前没有正在执行的任务。');
        return;
      }

      case 'status': {
        const models = await conversations.availableModels();
        const state = binding ?? {};
        await sendText(event, statusText({
          sessionId: state.sessionId ?? '',
          provider: state.provider || config.session.provider.get(),
          model: state.model || config.session.model.get(),
          reasoningEffort: state.reasoningEffort || config.session.reasoningEffort.get(),
          workspace: state.workspace || conversations.defaultWorkspace(),
          agentPreset: state.agentPreset || config.session.agentPreset.get(),
          verbose: state.verbose !== false,
          turnCount: state.turnCount ?? 0,
        }, models, conversations.isRunning(conversation.key)));
        return;
      }

      case 'model': {
        const models = await conversations.availableModels();
        if (command.args.length === 0) {
          const current = binding?.model || config.session.model.get() || '(跟随 DSH 默认)';
          const lines = [`**当前模型** ${binding?.provider ? `${binding.provider}/` : ''}${current}`, '', '**可用模型**'];
          lines.push(...models.map((entry) => `${entry.index}. ${entry.label}`));
          lines.push('', '用 `/model <编号>` 或 `/model <模型 id>` 切换本会话；新会话跟随默认配置。');
          await sendText(event, lines.join('\n'));
          return;
        }
        const chosen = await conversations.resolveModelChoice(command.args.join(' '));
        if (!chosen) {
          await sendText(event, '❌ 没找到该模型。用 `/model` 查看可用列表。');
          return;
        }
        const target = await conversations.ensureBinding(event, conversation);
        await conversations.applyModel(target.key, chosen);
        await sendText(event, `✅ 本会话模型已切换为 \`${chosen.provider}/${chosen.model}\`。`);
        return;
      }

      case 'thinking': {
        if (command.args.length === 0) {
          const current = binding?.reasoningEffort || config.session.reasoningEffort.get() || '(适配器默认)';
          await sendText(event, `**当前思考强度** ${current}\n用 \`/thinking <low|high|max|off>\` 切换本会话。`);
          return;
        }
        const effort = command.args[0].toLowerCase();
        if (!/^(off|low|medium|high|xhigh|max|minimal)$/.test(effort)) {
          await sendText(event, '❌ 取值需为 off / low / medium / high / xhigh / max 之一。');
          return;
        }
        const target = await conversations.ensureBinding(event, conversation);
        await conversations.applyReasoning(target.key, effort === 'off' ? '' : effort);
        await sendText(event, `✅ 本会话思考强度已设为 \`${effort}\`（下一次模型请求生效）。`);
        return;
      }

      case 'workspace': {
        if (command.args.length === 0) {
          await sendText(event, `**当前工作区** \`${binding?.workspace || conversations.defaultWorkspace()}\`\n用 \`/workspace <绝对路径>\` 切换；已运行的会话不会迁移目录。`);
          return;
        }
        const requested = command.args.join(' ');
        if (!isAbsolute(requested)) {
          await sendText(event, '❌ 请给绝对路径。');
          return;
        }
        const target = await conversations.ensureBinding(event, conversation);
        const applied = await conversations.applyWorkspace(target.key, resolve(requested));
        await sendText(event, applied
          ? `✅ 本会话工作区已设为 \`${resolve(requested)}\`。`
          : '❌ 无法切换到该目录：它不存在，或当前会话已经跑过一轮（目录在会话创建时固定）。用 `/new` 开新会话后再切换。');
        return;
      }

      case 'preset': {
        const presets = await conversations.availablePresets();
        if (command.args.length === 0) {
          const lines = [`**当前 Preset** ${binding?.agentPreset || config.session.agentPreset.get() || '(部署默认)'}`, ''];
          lines.push(...(presets.length > 0 ? presets.map((entry) => `${entry.index}. ${entry.id}${entry.name ? ` — ${entry.name}` : ''}`) : ['(该部署未启用 Agent Preset)']));
          lines.push('', '用 `/preset <编号或 id>` 选择；下一次 `/new` 生效。');
          await sendText(event, lines.join('\n'));
          return;
        }
        const chosen = await conversations.resolvePresetChoice(command.args.join(' '));
        if (!chosen) {
          await sendText(event, '❌ 没找到该 preset。用 `/preset` 查看可用列表。');
          return;
        }
        const target = await conversations.ensureBinding(event, conversation);
        registry.update(target.key, { agentPreset: chosen });
        await sendText(event, `✅ 下次 /new 将使用 preset \`${chosen}\`。`);
        return;
      }

      case 'verbose': {
        const target = await conversations.ensureBinding(event, conversation);
        const next = command.args[0] === 'on' ? true : command.args[0] === 'off' ? false : binding?.verbose === false;
        registry.update(target.key, { verbose: next });
        await sendText(event, next ? '🔧 卡片将显示工具调用与思考摘要面板。' : '🙈 卡片已隐藏工具调用与思考摘要面板。');
        return;
      }

      default:
        await sendText(event, `未知命令 /${command.name}，用 /help 查看可用命令。`);
    }
  };

  // ── outbound ────────────────────────────────────────────────────────────

  /**
   * Send one plain text message, replying into the originating context.
   * @param {object} event - inbound event.
   * @param {string} text - message text.
   * @returns {Promise<void>}
   */
  const sendText = async (event, text) => {
    if (!feishu) return;
    const routing = await conversations?.replyRouting(event);
    try {
      await feishu.sendMessage(event.chatId, {
        text: truncateText(text),
        replyTo: routing?.replyTo,
        replyInThread: routing?.replyInThread,
      });
    } catch (error) {
      log('warn', `feishu-agent: sendText failed: ${error?.message ?? error}`);
    }
  };

  /**
   * Send one prebuilt card document.
   * @param {string} chatId - target chat.
   * @param {object} card - card document.
   * @returns {Promise<void>}
   */
  const sendCardTo = async (chatId, card) => {
    if (!feishu) throw new Error('feishu: not connected');
    const cardId = await feishu.createCardEntity(card);
    await feishu.sendMessage(chatId, { cardId });
  };

  // ── lifecycle ───────────────────────────────────────────────────────────

  // Lazy start: the first settings read connects. Subscribing in `apply` would
  // race the Settings page writing the switch, and would also subscribe every
  // time the plugin is merely loaded by a headless profile.
  ctx.effect(() => {
    void start().catch((error) => {
      // Teardown disposes the streams, which settles a pending subscribe on
      // purpose; a shutting-down plugin must not record that as a failure.
      if (disposed) return;
      lastStartError = explainStartFailure(error).message;
      log('error', `feishu-agent: start failed: ${lastStartError}`);
      void writeStatus({ phase: 'error', detail: lastStartError });
    });
    return async () => {
      disposed = true;
      if (idleTimer) clearInterval(idleTimer);
      idleTimer = null;
      await conversations?.disposeAll();
      approvals?.dispose();
      await feishu?.dispose();
      await registry?.flush();
      await accessStore.flush();
    };
  }, 'feishu-agent: bridge lifecycle');

  // React to settings changes made after boot.
  //
  // The account and the app binding belong to the Feishu connector, so nothing
  // here can change them; what can change is this plugin's own switch, its CLI
  // location and the access rules. Other fields are read live.
  ctx.inject(['settings'], (settingsCtx) => {
    // Capture the service for the access routes: they write the allowlists
    // through the very same mutation the Settings page's Save button uses.
    settingsCtx.effect(() => {
      settingsRef.current = settingsCtx.settings ?? null;
      return () => {
        settingsRef.current = null;
      };
    }, 'feishu-agent: settings service reference');

    settingsCtx.effect(() => {
      /**
       * Re-subscribe when the CLI location changed.
       *
       * The settings event can arrive before these live config refs observe the
       * write, so a single reading can still show the old path; the comparison
       * is therefore repeated briefly instead of trusting one event.
       *
       * @param {number} [attempt] - retry index.
       */
      const onUpdate = (attempt = 0) => {
        if (disposed) return;
        // The global switch decides first: a switched-off bot must not subscribe
        // whatever the CLI says. Re-check once on the next tick because the event
        // can arrive before the live refs see the write.
        reconcileSwitch();
        const confirmTimer = setTimeout(reconcileSwitch, 250);
        confirmTimer.unref?.();
        if (!bridgeEnabled()) return;
        const wanted = findExecutable(config.connection.binDir.get());
        if (wanted === '') {
          if (attempt < 6) setTimeout(() => onUpdate(attempt + 1), 500).unref?.();
          return;
        }
        // The settings service emits this event on the first describe after
        // activation as well, with no CLI change behind it. Tearing down an
        // attempt that is already subscribing to the same executable is how the
        // bridge used to be stranded in "connecting" forever, so leave it alone.
        if (connectPromise) {
          if (wanted === pendingExecutable) return;
          log('info', 'feishu-agent: the CLI path changed while subscribing; restarting');
          void restartConnection();
          return;
        }
        if (wanted === liveExecutable && feishu?.status.connected === true) return;
        log('info', 'feishu-agent: CLI path changed; restarting the subscription');
        void restartConnection();
      };
      return settingsCtx.on('settings/document-updated', onUpdate);
    }, 'feishu-agent: resubscribe on settings change');
  });

  // Tell the model how to end a turn so the card can colour itself.
  // The reply convention is registered per Agent by the manager, not here:
  // this context is the whole deployment, and a global section would tell every
  // session — including the ones in the browser UI — to end replies with a card
  // block that only Feishu renders.

  // Settings page transport: one same-origin prefix route served by the web
  // host that renders the GUI. This is how the connection snapshot and the
  // permission check travel to the browser half; the route lives for exactly as
  // long as the plugin's fiber.
  mountApi(ctx, {
    status: bridgeStatus,
    check: checkPermissions,
    apply: applyPermissions,
    reconnect: reconnectBridge,
    accessEvents: readAccessEvents,
    allowAccessEvent,
    dismissAccessEvent,
    clearAccessEvents,
    log,
  });

  // Publish the bridge as a service so other plugins can reach it. `provide`
  // registers the slot on this fiber; `ctx.set` alone only overwrites a slot
  // that some fiber already registered.
  const bridgeApi = {
    connect: start,
    status: bridgeStatus,
    reconnect: reconnectBridge,
    checkPermissions,
    applyPermissions,
    conversations: () => conversations,
    registry: () => registry,
    accessEvents: readAccessEvents,
  };
  ctx.effect(
    () => ctx.provide('feishuAgent', bridgeApi),
    'feishu-agent: bridge service',
  );
}

/**
 * The reply convention appended to the system prompt.
 *
 * Kept short: it only adds the one structural requirement the card needs, in
 * the language the user reads, without competing with the deployment persona.
 *
 * @returns {string} prompt section text.
 */
function replyConvention() {
  return [
    '## 飞书卡片回复约定',
    '',
    '你的回复会原样渲染在一张飞书卡片上（与 DSH 会话里看到的一致），所以正文就按正常的回答来写：',
    '需要别人照着排查的路径、命令、表名、接口名写在正文里即可；过长的清单、日志再考虑放进文件。',
    '',
    '在回复的最后，用一个 ```result 代码块给出结构化结论（这是卡片上色与摘要的唯一来源）：',
    '',
    '```result',
    '{"status":"success","summary":"一句话结论","advice":"可选的处理建议"}',
    '```',
    '',
    '- `summary` 只用于卡片标题（一句话），`advice` 只在正文没写处理建议时补在结论后；正文本身不会被它们替换。',
    '- `status` 取 `success`（已定位并给出结论）、`partial`（有线索但未闭环）、`failed`（排查失败或无法处理）之一。',
    '- 没有把握时用 `partial`，不要为了好看写 `success`。',
    '- 语言标记固定写 `result`：不要写成 ```json，也不要省略语言标记；用别的标记时插件摘不掉它，该 JSON 会出现在卡片正文里。',
    '- 这个代码块只是卡片元数据，不会出现在卡片正文，也不会显示在 DSH 会话里；正文写你正常的回答即可。',
  ].join('\n');
}

/**
 * Clamp a text message to the platform's per-message ceiling.
 * @param {string} text - message text.
 * @param {number} [limit] - character ceiling.
 * @returns {string} the clamped text.
 */
function truncateText(text, limit = 12_000) {
  const value = String(text ?? '');
  return value.length > limit ? `${value.slice(0, limit)}\n…（内容过长已截断，完整内容见卡片）` : value;
}

export { Config };
export default { name, inject, provide, Config, apply };
