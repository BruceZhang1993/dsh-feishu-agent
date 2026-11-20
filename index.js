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

import { Config, resolveSecret } from './lib/config.js';
import { FeishuClient } from './lib/feishu/index.js';
import { ApiError, mountApi } from './lib/http-api.js';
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

  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh');
  const storeDir = join(home, 'feishu-agent');

  /** @type {FeishuClient|null} */
  let feishu = null;
  /** @type {SessionRegistry|null} */
  let registry = null;
  /** @type {ConversationManager|null} */
  let conversations = null;
  /** @type {ApprovalBridge|null} */
  let approvals = null;
  let connectPromise = null;
  /** Credentials the live socket was opened with, so a change can be detected. */
  let liveCredentials = '';
  let disposed = false;
  let idleTimer = null;
  /** Last connection failure, so Settings can explain why the bridge is down. */
  let lastStartError = '';
  /** Most recent authorization request: { signature, at }, for the cooldown. */
  let lastApply = null;
  /**
   * Monotonic connection-attempt id. A superseded attempt may finish after its
   * replacement started; the guard keeps it from touching live state.
   */
  let startGeneration = 0;
  /** Credentials the pending attempt is using, so a settings event can leave it alone. */
  let pendingCredentials = '';

  /**
   * Resolve a configured secret, consulting the credentials store when the
   * value is an `env:` reference the environment does not carry.
   *
   * @param {string} value - configured value.
   * @returns {string} resolved secret.
   */
  const credentialResolver = (value) =>
    resolveSecret(value, {
      readCredential(name) {
        try {
          const credentials = ctx.get?.('credentials');
          const record = credentials?.resolve?.({ kind: 'reference', name });
          if (record && typeof record.then === 'function') return undefined;
          return typeof record === 'string' ? record : undefined;
        } catch {
          return undefined;
        }
      },
    });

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
          appId: credentialResolver(config.connection.appId.get()).slice(0, 8) + '…',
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
   * Bring the bridge up: registry, then the long connection.
   *
   * Idempotent at every stage, which matters because the connection can be
   * retried after a transient failure: the event subscriptions and the approval
   * waterfall are mounted once, and a retry only re-attempts the socket.
   *
   * @returns {Promise<void>}
   */
  const start = async () => {
    if (disposed) return;
    if (connectPromise) return connectPromise;
    const generation = ++startGeneration;
    connectPromise = (async () => {
      try {
        const appId = credentialResolver(config.connection.appId.get());
        const appSecret = credentialResolver(config.connection.appSecret.get());
        const wanted = appId && appSecret ? `${appId}\u0000${appSecret}` : '';
        pendingCredentials = wanted;
        lastStartError = '';
        if (!wanted) {
          log(
            'warn',
            'feishu-agent: missing appId/appSecret — set them in Settings → Feishu, or export FEISHU_APP_ID / FEISHU_APP_SECRET. The bridge stays disconnected.',
          );
          return;
        }

        // A previous attempt may have built the session layer and then failed at
        // the socket; reuse it rather than double-subscribing.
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

        const client = new FeishuClient({
          appId,
          appSecret,
          domain: config.connection.domain.get(),
          logLevel: config.connection.logLevel.get(),
          log: (level, message) => log(level, message),
        });
        feishu = client;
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
          // leave the replacement alone.
          await client.dispose();
          return;
        }
        liveCredentials = wanted;
        lastStartError = '';
        startIdleSweeper();
        await writeStatus({ connectedAt: Date.now(), phase: 'connected', detail: 'long connection ready' });
        log('info', `feishu-agent: connected (${registry.size} stored conversation(s))`);
      } catch (error) {
        if (generation !== startGeneration) return;
        throw error;
      }
    })().finally(() => {
      if (generation === startGeneration) {
        connectPromise = null;
        pendingCredentials = '';
      }
    });
    return connectPromise;
  };

  /**
   * Tear down the current connection and start a fresh attempt.
   *
   * An in-flight attempt is orphaned rather than awaited: the SDK can hold a
   * handshake open indefinitely, and waiting for it is exactly how the bridge
   * used to get stuck reporting "connecting" with no way to retry.
   *
   * @returns {Promise<void>} settles after the new attempt has been kicked off.
   */
  const restartConnection = async () => {
    startGeneration += 1;
    connectPromise = null;
    pendingCredentials = '';
    lastStartError = '';
    const previous = feishu;
    feishu = null;
    try {
      await previous?.dispose();
    } catch {
      /* a broken socket must not block the retry */
    }
    liveCredentials = '';
    void start().catch((error) => {
      if (disposed) return;
      lastStartError = error?.message ?? String(error);
      log('error', `feishu-agent: connection attempt failed: ${lastStartError}`);
      void writeStatus({ phase: 'error', detail: lastStartError });
    });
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
   * Resolve the credentials currently configured, unmasked.
   * @returns {{ appId: string, appSecret: string, domain: 'feishu'|'lark' }} resolved values.
   */
  const currentCredentials = () => ({
    appId: credentialResolver(config.connection.appId.get()),
    appSecret: credentialResolver(config.connection.appSecret.get()),
    domain: config.connection.domain.get(),
  });

  /**
   * Feature flags that decide which optional permissions are required.
   * @returns {{ requireMentionInGroup: boolean, attachmentsEnabled: boolean, quotedContext: boolean }} flags.
   */
  const featureFlags = () => ({
    requireMentionInGroup: config.access.requireMentionInGroup.get() !== false,
    attachmentsEnabled: config.attachments.enabled.get() !== false,
    quotedContext: config.session.context.quoted.get() !== false,
    reactions: config.reaction?.enabled?.get?.() !== false,
  });

  /**
   * A client for API calls that do not need the long connection.
   *
   * Permission checks only use tenant-token REST calls, so they work while the
   * socket is still connecting and must never disturb the connected client.
   *
   * @param {{ appId: string, appSecret: string, domain: 'feishu'|'lark' }} credentials - app credentials.
   * @returns {FeishuClient} an unconnected client.
   */
  const makeApiClient = (credentials) => new FeishuClient({
    appId: credentials.appId,
    appSecret: credentials.appSecret,
    domain: credentials.domain,
    logLevel: config.connection.logLevel.get(),
    log: (level, message) => log(level, message),
  });

  /**
   * The Settings connection snapshot.
   * @returns {object} JSON-serializable bridge facts.
   */
  const bridgeStatus = () => {
    const credentials = currentCredentials();
    const configured = Boolean(credentials.appId && credentials.appSecret);
    const live = feishu?.status ?? null;
    let phase = 'disconnected';
    if (!configured) phase = 'unconfigured';
    else if (live?.connected === true) phase = 'connected';
    else if (live?.detail === 'reconnecting') phase = 'reconnecting';
    else if (connectPromise) phase = 'connecting';
    else if (lastStartError) phase = 'error';
    let detail = live?.detail ?? '';
    if (!configured) detail = 'App ID / App Secret are not configured';
    else if (phase === 'error') detail = lastStartError;
    else if (phase === 'connecting') detail = 'connecting';
    else if (phase === 'disconnected') detail = live?.detail || 'not connected';
    return {
      phase,
      connected: phase === 'connected',
      configured,
      detail,
      appId: configured ? maskAppId(credentials.appId) : '',
      domain: credentials.domain,
      botName: feishu?.botName ?? '',
      botOpenId: feishu?.botOpenId ?? '',
      connectedAt: live?.connectedAt ?? null,
      lastEventAt: live?.lastEventAt ?? null,
      conversations: registry?.size ?? 0,
      consoleBase: configured ? consoleBaseUrl(credentials.domain, credentials.appId) : '',
      version: VERSION,
      checkedAt: Date.now(),
    };
  };

  /**
   * Build the API client for one permission operation.
   * @returns {{ credentials: object, client: FeishuClient }} resolved context.
   */
  const permissionContext = () => {
    const credentials = currentCredentials();
    if (!credentials.appId || !credentials.appSecret) {
      throw new ApiError(400, 'not-configured', 'App ID and App Secret are not configured');
    }
    return { credentials, client: makeApiClient(credentials) };
  };

  /**
   * Read the tenant's scope grants and compare them with the configured features.
   * @param {FeishuClient} client - API client.
   * @param {object} credentials - app credentials.
   * @returns {Promise<object>} the check result.
   */
  const readScopes = async (client, credentials) => {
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
      consoleBase: consoleBaseUrl(credentials.domain, credentials.appId),
    };
  };

  /**
   * Check whether every needed Feishu scope is granted.
   * @returns {Promise<object>} the check result.
   */
  const checkPermissions = async () => {
    const { credentials, client } = permissionContext();
    return readScopes(client, credentials);
  };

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
    const { credentials, client } = permissionContext();
    const before = await readScopes(client, credentials);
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
      const check = outcome.code === 'no-pending' ? await readScopes(client, credentials) : before;
      return { applied: false, code: outcome.code, appliedAt: now, message: outcome.message, check };
    }
    lastApply = { signature, at: now };
    let check = before;
    try {
      check = await readScopes(client, credentials);
    } catch {
      /* the request was accepted; a failed re-read must not hide that */
    }
    return { applied: true, code: 'applied', appliedAt: now, message: '', check };
  };

  /**
   * Reopen the long connection after a failure.
   * @returns {Promise<{ accepted: boolean, status: object }>} whether a new attempt started.
   */
  const reconnectBridge = async () => {
    const credentials = currentCredentials();
    if (!credentials.appId || !credentials.appSecret) {
      throw new ApiError(400, 'not-configured', 'App ID and App Secret are not configured');
    }
    // Force a fresh attempt even when one is still in flight: a stuck handshake
    // has no timeout of its own, so waiting for it would make this button dead.
    await restartConnection();
    return { accepted: true, status: bridgeStatus() };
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
   * Handle one normalized inbound message end to end.
   * @param {object} event - normalized inbound event.
   * @returns {Promise<void>}
   */
  const handleInbound = async (event) => {
    if (disposed) return;
    if (!event?.chatId || !event?.senderOpenId) return;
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
      await sendText(event, `⛔ 未授权。\n请管理员在插件配置的 access.allowUsers 中加入 \`${event.senderOpenId}\`，或把 access.mode 设为 open。`);
      return;
    }

    const conversation = conversationKeyFor(event);
    const text = String(event.text ?? '').trim();

    const command = parseCommand(text);
    if (command) {
      await runCommand(event, conversation, command);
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

  // Lazy start: the first inbound event or the first settings read connects.
  // Connecting in `apply` would race the settings page writing credentials.
  ctx.effect(() => {
    void start().catch((error) => {
      // Teardown disposes the socket, which rejects a pending handshake on
      // purpose; a shutting-down plugin must not record that as a failure.
      if (disposed) return;
      lastStartError = error?.message ?? String(error);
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
    };
  }, 'feishu-agent: bridge lifecycle');

  // Apply credential changes made after boot.
  //
  // The long connection authenticates once with the app credentials, so a new
  // App ID or secret only takes effect after the socket is reopened; other
  // fields are read live and need nothing here.
  ctx.inject(['settings'], (settingsCtx) => {
    settingsCtx.effect(() => {
      /**
       * Reopen the connection when the credentials changed.
       *
       * The settings event can arrive before this plugin's live config refs
       * observe the write, so a single attempt can read empty credentials and
       * give up — which would leave the bridge dead until the next restart.
       * Retry briefly instead of relying on one event.
       *
       * @param {number} [attempt] - retry index.
       */
      const onUpdate = (attempt = 0) => {
        if (disposed) return;
        const appId = credentialResolver(config.connection.appId.get());
        const appSecret = credentialResolver(config.connection.appSecret.get());
        if (!appId || !appSecret) {
          if (attempt < 6) setTimeout(() => onUpdate(attempt + 1), 500).unref?.();
          return;
        }
        const wanted = `${appId}\u0000${appSecret}`;
        // The settings service emits this event on the first describe after
        // activation as well, with no credential change behind it. Tearing down
        // an attempt that is already connecting with these credentials is what
        // stranded the bridge in "connecting" forever, so leave it alone.
        if (connectPromise) {
          if (wanted === pendingCredentials) return;
          log('info', 'feishu-agent: credentials changed while connecting; restarting the long connection');
          void restartConnection();
          return;
        }
        if (wanted === liveCredentials && feishu?.status.connected === true) return;
        log('info', 'feishu-agent: credentials changed; reopening the long connection');
        void restartConnection();
      };
      return settingsCtx.on('settings/document-updated', onUpdate);
    }, 'feishu-agent: reconnect on settings change');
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
    '你的回复会渲染在一张飞书卡片上。结论部分请直接写人能读懂的说明：',
    '需要别人照着排查的路径、命令、表名、接口名等细节放进文件里，卡片上只留结论与关键证据摘要。',
    '',
    '在回复的最后，用一个 ```result 代码块给出结构化结论（这是卡片上色与摘要的唯一来源）：',
    '',
    '```result',
    '{"status":"success","summary":"一句话结论","advice":"可选的处理建议"}',
    '```',
    '',
    '- `status` 取 `success`（已定位并给出结论）、`partial`（有线索但未闭环）、`failed`（排查失败或无法处理）之一。',
    '- 没有把握时用 `partial`，不要为了好看写 `success`。',
    '- 这个代码块不会显示在卡片正文里，正文写你正常的回答即可。',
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
