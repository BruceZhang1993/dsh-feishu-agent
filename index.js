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

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

import { Config, resolveSecret } from './lib/config.js';
import { FeishuClient } from './lib/feishu/index.js';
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
    connectPromise = (async () => {
      const appId = credentialResolver(config.connection.appId.get());
      const appSecret = credentialResolver(config.connection.appSecret.get());
      if (!appId || !appSecret) {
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

        conversations = new ConversationManager({ ctx, config, registry, storeDir, log, warn });
        await conversations.load();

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
      feishu = new FeishuClient({
        appId,
        appSecret,
        domain: config.connection.domain.get(),
        logLevel: config.connection.logLevel.get(),
        log: (level, message) => log(level, message),
      });
      feishu.on('message', (event) => {
        void handleInbound(event).catch((error) => {
          log('error', `feishu-agent: inbound failed: ${error?.message ?? error}`);
        });
      });
      feishu.on('cardAction', (event) => {
        void approvals?.handleCallback(event).catch((error) => {
          log('warn', `feishu-agent: card callback failed: ${error?.message ?? error}`);
        });
      });
      conversations.attachFeishu(feishu);

      await feishu.connect();
      liveCredentials = `${appId}\u0000${appSecret}`;
      startIdleSweeper();
      await writeStatus({ connectedAt: Date.now() });
      log('info', `feishu-agent: connected (${registry.size} stored conversation(s))`);
    })().finally(() => {
      connectPromise = null;
    });
    return connectPromise;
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

  // ── inbound ─────────────────────────────────────────────────────────────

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

    // Learn the bot identity from the first mention so later events can be
    // matched without an extra API call.
    if (event.mentions?.length && !feishu.botOpenId) {
      const botMention = event.mentions.find((mention) => mention?.id?.open_id ?? mention?.id?.user_id);
      if (botMention) {
        feishu.botOpenId = String(botMention.id.open_id ?? botMention.id.user_id);
        feishu.botName = String(botMention.name ?? '');
        debug('feishu-agent: learned bot open_id=%s', feishu.botOpenId);
      }
    }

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
      log('error', `feishu-agent: start failed: ${error?.message ?? error}`);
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
        if (wanted === liveCredentials && feishu?.status.connected === true) return;
        log('info', 'feishu-agent: credentials changed; reopening the long connection');
        void (async () => {
          await feishu?.dispose();
          liveCredentials = '';
          await start().catch((error) => {
            log('error', `feishu-agent: reconnect failed: ${error?.message ?? error}`);
          });
        })();
      };
      return settingsCtx.on('settings/document-updated', onUpdate);
    }, 'feishu-agent: reconnect on settings change');
  });

  // Tell the model how to end a turn so the card can colour itself.
  ctx.inject(['systemPrompt'], (promptCtx) => {
    promptCtx.effect(
      () => promptCtx.systemPrompt.section({
        name: PROMPT_SECTION,
        order: promptCtx.systemPrompt.getSectionOrder('STRUCTURED_OUTPUT') + 1,
        text: replyConvention(),
      }),
      'feishu-agent: reply convention',
    );
  });

  // Publish the bridge as a service so other plugins can reach it. `provide`
  // registers the slot on this fiber; `ctx.set` alone only overwrites a slot
  // that some fiber already registered.
  const bridgeApi = {
    connect: start,
    status: () => feishu?.status ?? { connected: false, detail: 'not started' },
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
