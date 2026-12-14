/**
 * The Feishu client this plugin uses, backed by the official `lark-cli`.
 *
 * It keeps the shape the rest of the bridge already speaks — one object with
 * `sendMessage`, `createCardEntity`, `getMessage`, `status`, and a `message` /
 * `cardAction` event pair — so session management, cards, approvals and
 * reactions did not have to be rewritten. What changed is underneath:
 *
 *  - **inbound** comes from `lark-cli event consume`, one NDJSON line per event;
 *  - **outbound** goes through `lark-cli api`, the CLI's raw open-platform
 *    escape hatch, for every endpoint this bridge needs;
 *  - **identity and scopes** are read the same way, so the plugin never holds an
 *    App Secret and can never connect as an app the CLI is not bound to.
 *
 * Feishu permits one long connection per app. That connection belongs to the
 * connector that owns the account, and a second consumer is exactly what it
 * rejects — two would double every event. So this module attaches to the CLI's
 * event bus instead of opening its own socket.
 *
 * @module dsh-feishu-agent/lark/client
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { extractResources, forwardedTextFromItems, quotedTextFromMessage } from '../feishu/index.js';
import { LarkCliError } from './cli.js';
import { EventStream } from './events.js';

/** EventKeys this bridge subscribes to. */
export const EVENT_KEYS = {
  message: 'im.message.receive_v1',
  cardAction: 'card.action.trigger',
};

/** How long a whole connect attempt may take. */
const CONNECT_TIMEOUT_MS = 60_000;

/** How long a chat's member list is reused before it is read again. */
const CHAT_MEMBER_CACHE_MS = 5 * 60 * 1000;

/** Members per page; the endpoint accepts up to 100. */
const CHAT_MEMBER_PAGE_SIZE = 100;

/** A roster is bounded in practice; stop at 1000 members rather than page forever. */
const CHAT_MEMBER_MAX_PAGES = 10;

/**
 * The bridge's view of Feishu, delivered through `lark-cli`.
 *
 * `spawn` and `runner` are injectable so tests can pin argv and output without
 * a real CLI; production resolves the executable once and keeps using it, so
 * every call and the event stream are the same installation.
 */
export class FeishuCliClient {
  /**
   * @param {object} options - wiring.
   * @param {object} options.runner - a {@link import('./cli.js').LarkCliRunner}.
   * @param {string} options.executable - absolute path of `lark-cli`.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} [options.log] - logger.
   * @param {typeof import('node:child_process').spawn} [options.spawn] - process factory (tests).
   * @param {number} [options.connectTimeoutMs] - connect budget.
   */
  constructor({ runner, executable, log, spawn: spawnImpl, connectTimeoutMs = CONNECT_TIMEOUT_MS }) {
    this.runner = runner;
    this.executable = executable;
    this.log = log ?? (() => {});
    this.spawn = spawnImpl;
    this.connectTimeoutMs = connectTimeoutMs;
    /** @type {{ connected: boolean, detail: string, lastEventAt: number|null, connectedAt: number|null, disconnectedAt: number|null }} */
    this.status = { connected: false, detail: 'starting', lastEventAt: null, connectedAt: null, disconnectedAt: null };
    this.botOpenId = '';
    this.botName = '';
    this.appId = '';
    this.brand = '';
    this.disposed = false;
    /** @type {Map<string, (payload: unknown) => void>} */
    this.handlers = new Map();
    /** @type {import('./events.js').EventStream[]} */
    this.streams = [];
    /** chatId to `{ mode, name }`, read once per chat. */
    this.chatModes = new Map();
    /** open_id to display name (or '' when unknown). */
    this.userNames = new Map();
    /** chat_id to `{ at, names }`; the roster is one call per chat, not per person. */
    this.chatMemberNames = new Map();
    /** In-flight roster reads, so concurrent lookups share one call. */
    this.chatMemberLoads = new Map();
    /** Set once the tenant refuses the roster, so it is asked at most once. */
    this.chatMembersDenied = false;
    /** Set once the tenant refuses contact lookups. */
    this.userNamesDenied = false;
    /** Per-card CardKit sequence counters (Feishu requires strictly increasing). */
    this.sequences = new Map();
  }

  /**
   * Register one inbound handler.
   * @param {'ready'|'message'|'cardAction'} name - handler slot.
   * @param {(payload: unknown) => void} handler - receives the normalized payload.
   * @returns {() => void} unsubscriber.
   */
  on(name, handler) {
    this.handlers.set(name, handler);
    return () => {
      if (this.handlers.get(name) === handler) this.handlers.delete(name);
    };
  }

  /**
   * Bring the subscription up.
   *
   * Resolves once both EventKeys are subscribed, so the caller can tell a live
   * bridge from a pending one. Identity is resolved first: without it a group @
   * cannot be attributed, and mention filtering would have to stay conservative
   * for the whole session.
   *
   * @returns {Promise<void>} resolves when events can arrive.
   * @throws {LarkCliError} when the CLI is missing, unauthenticated, or another
   *   consumer already holds the app's event bus.
   */
  async connect() {
    if (this.disposed) return;
    await this.resolveIdentity();
    const deadline = Date.now() + this.connectTimeoutMs;
    try {
      await Promise.all([
        this.startStream('message', deadline),
        this.startStream('cardAction', deadline),
      ]);
    } catch (error) {
      await this.disposeStreams();
      this.status = { ...this.status, connected: false, detail: error?.message ?? String(error), disconnectedAt: Date.now() };
      throw error;
    }
    this.status = { ...this.status, connected: true, detail: 'event bus ready', connectedAt: Date.now() };
    this.log('info', `feishu-agent: subscribed to ${EVENT_KEYS.message} and ${EVENT_KEYS.cardAction}`);
    this.handlers.get('ready')?.({ reconnected: false });
  }

  /**
   * Start one subscribing stream.
   * @param {'message'|'cardAction'} kind - which EventKey.
   * @param {number} deadline - absolute epoch ms the whole connect must finish by.
   * @returns {Promise<void>} resolves once the CLI reported readiness.
   */
  async startStream(kind, deadline) {
    const eventKey = EVENT_KEYS[kind];
    const remaining = Math.max(1_000, deadline - Date.now());
    const stream = new EventStream({
      executable: this.executable,
      eventKey,
      as: 'bot',
      log: this.log,
      spawn: this.spawn,
      readyTimeoutMs: remaining,
      onEvent: (event) => {
        this.status = { ...this.status, lastEventAt: Date.now() };
        if (kind === 'message') this.handleMessageEvent(event);
        else this.handleCardActionEvent(event);
      },
      onDiagnostic: (line) => this.log('debug', `feishu-cli: ${line}`),
      onExit: (error) => {
        if (this.disposed) return;
        // The CLI's bus reconnects itself, but this child is gone: the stream is
        // restarted here, and the status reports the gap until it is back.
        this.status = { ...this.status, connected: false, detail: error.message, disconnectedAt: Date.now() };
        void this.restartStream(kind);
      },
    });
    await stream.start();
    this.streams.push(stream);
  }

  /**
   * Re-open one stream after it ended, with a bounded retry budget.
   * @param {'message'|'cardAction'} kind - which EventKey.
   * @returns {Promise<void>}
   */
  async restartStream(kind) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, attempt * 2_000);
        timer.unref?.();
      });
      if (this.disposed) return;
      try {
        await this.startStream(kind, Date.now() + this.connectTimeoutMs);
        this.status = { ...this.status, connected: true, detail: 'event bus ready', connectedAt: Date.now() };
        this.handlers.get('ready')?.({ reconnected: true });
        this.log('info', `feishu-agent: re-subscribed to ${EVENT_KEYS[kind]}`);
        return;
      } catch (error) {
        this.log('warn', `feishu-agent: ${EVENT_KEYS[kind]} resubscribe failed (attempt ${attempt}): ${error?.message ?? error}`);
      }
    }
  }

  /**
   * Resolve the bot's own identity.
   *
   * `bot/v3/info` needs no scope of its own. It must come from the API and never
   * from inbound `mentions`: a mention names whoever the sender addressed, which
   * in a busy group is usually a colleague, and trusting it makes every later @
   * of that colleague look like an @ of the bot.
   *
   * @param {{ force?: boolean }} [options] - re-read even when already known.
   * @returns {Promise<{ openId: string, name: string }>} the identity.
   */
  async resolveIdentity({ force = false } = {}) {
    if (!force && this.botOpenId !== '') return { openId: this.botOpenId, name: this.botName };
    let data;
    try {
      data = await this.runner.api('GET', '/open-apis/bot/v3/info');
    } catch (error) {
      throw this.translate(error, 'resolving the bot identity');
    }
    // `lark-cli api` returns the endpoint's `data` object already unwrapped, so
    // bot/v3/info puts the identity at the top level; the nested spelling is
    // accepted too, because a raw pass-through would nest it under `bot`.
    const bot = data?.bot ?? data ?? {};
    const openId = String(bot.open_id ?? '');
    const name = String(bot.app_name ?? '');
    if (openId === '') {
      throw new LarkCliError('bot/v3/info returned no open_id', { command: 'GET /open-apis/bot/v3/info' });
    }
    this.botOpenId = openId;
    this.botName = name;
    this.log('info', `feishu-agent: bot identity resolved (open_id=${openId}, name=${name || 'unknown'})`);
    return { openId, name };
  }

  /**
   * Read the app the CLI's default account is bound to.
   *
   * The Settings page shows this so a user can tell which application the bridge
   * answers as. It is the CLI's binding, not a value this plugin keeps.
   *
   * @returns {Promise<{ appId: string, brand: string, userName: string, userOpenId: string }>} account facts.
   */
  async readAccount() {
    let status;
    try {
      status = await this.runner.run(['auth', 'status', '--json'], { command: 'auth status' });
    } catch (error) {
      throw this.translate(error, 'reading the CLI account');
    }
    const appId = String(status?.appId ?? '');
    const brand = String(status?.brand ?? 'feishu');
    const user = status?.identities?.user ?? {};
    this.appId = appId;
    this.brand = brand;
    return {
      appId,
      brand,
      userName: String(user.userName ?? ''),
      userOpenId: String(user.openId ?? ''),
    };
  }

  // ── inbound ──────────────────────────────────────────────────────────────

  /**
   * Normalize one consumed `im.message.receive_v1` event.
   *
   * The CLI flattened the V2 envelope and pre-rendered `content` to readable
   * text for every family except cards, so no JSON decoding happens here.
   * Mentions arrive as `{ id, key, name }`, which is all the mention test needs.
   *
   * @param {object} event - one NDJSON event from the CLI.
   * @returns {void}
   */
  handleMessageEvent(event) {
    if (!event || typeof event !== 'object') return;
    if (String(event.message_id ?? '') === '') return;
    // A bot message must never trigger a turn: the bridge would answer itself.
    if (String(event.sender_type ?? '') !== 'user') return;
    const senderOpenId = String(event.sender_id ?? '');
    if (senderOpenId === '' || senderOpenId === this.botOpenId) return;

    const mentions = Array.isArray(event.mentions) ? event.mentions : [];
    const mentionedBot = this.botOpenId !== ''
      && mentions.some((mention) => String(mention?.id ?? '') === this.botOpenId);
    const messageType = String(event.message_type ?? 'text');
    const content = String(event.content ?? '');
    const normalized = {
      messageId: String(event.message_id ?? ''),
      chatId: String(event.chat_id ?? ''),
      chatType: String(event.chat_type ?? '') === 'p2p' ? 'p2p' : 'group',
      threadId: String(event.thread_id ?? ''),
      rootId: String(event.root_id ?? ''),
      parentId: String(event.reply_to ?? ''),
      createTime: Number(event.create_time ?? Date.now()),
      senderOpenId,
      senderName: '',
      messageType,
      content,
      text: content,
      mentionedBot,
      mentions,
      botOpenId: this.botOpenId,
      resources: [],
      raw: event,
    };
    this.log('debug', `feishu-agent: inbound ${normalized.chatType} ${normalized.messageId} type=${messageType} mentionedBot=${mentionedBot}`);
    this.handlers.get('message')?.(normalized);
  }

  /**
   * Normalize one consumed `card.action.trigger` event.
   *
   * Buttons carry their payload in `action_value`, a JSON string; the CLI
   * flattens the rest of the callback into top-level fields.
   *
   * @param {object} event - one NDJSON event from the CLI.
   * @returns {void}
   */
  handleCardActionEvent(event) {
    if (!event || typeof event !== 'object') return;
    let value = {};
    const raw = event.action_value;
    if (typeof raw === 'string' && raw.trim() !== '') {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') value = parsed;
      } catch {
        /* a malformed payload means no action, which is the safe reading */
      }
    } else if (raw && typeof raw === 'object') {
      value = raw;
    }
    const normalized = {
      messageId: String(event.message_id ?? ''),
      chatId: String(event.chat_id ?? ''),
      operatorOpenId: String(event.operator_id ?? ''),
      operatorName: '',
      action: String(value.action ?? ''),
      id: String(value.id ?? ''),
      answer: String(value.answer ?? ''),
      value,
      raw: event,
    };
    this.log('debug', `feishu-agent: card action ${normalized.action}:${normalized.id} by ${normalized.operatorOpenId}`);
    this.handlers.get('cardAction')?.(normalized);
  }

  // ── reads ────────────────────────────────────────────────────────────────

  /**
   * Read a chat's mode and display name.
   *
   * One call serves both: the mode decides whether a reply may open a real
   * topic, and the name is the human handle the agent gets as context. Cached
   * because neither changes within a process.
   *
   * @param {string} chatId - target chat.
   * @returns {Promise<{ mode: 'p2p'|'group'|'topic'|'', name: string }>} chat facts.
   */
  async getChatInfo(chatId) {
    const id = String(chatId ?? '');
    if (id === '') return { mode: '', name: '' };
    const cached = this.chatModes.get(id);
    if (cached !== undefined) return cached;
    try {
      const data = await this.runner.api('GET', '/open-apis/im/v1/chats/' + encodeURIComponent(id));
      const raw = String(data?.chat_mode ?? '');
      const mode = raw === 'p2p' || raw === 'group' || raw === 'topic' ? raw : '';
      const info = { mode, name: String(data?.name ?? '') };
      this.chatModes.set(id, info);
      return info;
    } catch (error) {
      // A missing read scope must not fail the turn; callers fall back to a
      // plain reply, which is valid in every chat type.
      this.log('warn', 'feishu-agent: cannot read chat info for ' + id + ': ' + (error?.message ?? error));
      const info = { mode: '', name: '' };
      this.chatModes.set(id, info);
      return info;
    }
  }

  /**
   * Read a chat's mode.
   * @param {string} chatId - target chat.
   * @returns {Promise<'p2p'|'group'|'topic'|''>} the mode, or '' when unknown.
   */
  async getChatMode(chatId) {
    return (await this.getChatInfo(chatId)).mode;
  }

  /**
   * Read one message back by id.
   *
   * A reply event carries only the ids of the message it quotes, and a merged
   * forward carries nothing at all, so both are read here. `raw_card_content`
   * is not optional: the default mode answers an `interactive` message with a
   * rendered preview whose only text is a client-upgrade notice, which is a
   * different sentence from the card's and must never reach the model as a
   * quote.
   *
   * @param {string} messageId - the message to read (om_...).
   * @param {{ forwardMaxChars?: number }} [options] - read options.
   * @returns {Promise<object|null>} the normalized message, or null without an id.
   */
  async getMessage(messageId, { forwardMaxChars = 6000 } = {}) {
    const id = String(messageId ?? '');
    if (id === '') return null;
    let data;
    try {
      data = await this.runner.api('GET', '/open-apis/im/v1/messages/' + encodeURIComponent(id), {
        params: { card_msg_content_type: 'raw_card_content', with_sender_name: true },
        // A quote is background, not a task: a hung read would cost the turn it
        // was meant to help, so it gets a shorter budget than a normal call.
        timeoutMs: 20_000,
      });
    } catch (error) {
      throw this.translate(error, 'reading message ' + id);
    }
    const items = Array.isArray(data?.items) ? data.items : [];
    const item = items[0];
    if (!item) {
      // A recalled message comes back as an empty list rather than as a flag.
      return {
        messageId: id,
        parentId: '',
        rootId: '',
        threadId: '',
        messageType: '',
        deleted: true,
        senderOpenId: '',
        senderType: '',
        senderName: '',
        text: '',
        resources: [],
      };
    }
    const sender = item.sender ?? {};
    const deleted = item.deleted === true;
    const messageType = String(item.msg_type ?? '');
    const senderOpenId = String(sender.id ?? '');
    const senderType = String(sender.sender_type ?? '');
    // The read names its sender when asked; older payloads put the name in the
    // localized map instead, so both spellings are accepted.
    const readName = String(sender.sender_name ?? '').trim()
      || String(sender.sender_i18n_names?.zh_cn ?? '').trim();
    // `with_sender_name` needs no contact scope; the contact lookup is only the
    // fallback for a tenant whose read omits the name. A bot is never labelled
    // with its app name - the renderer says "robot", and a bot name reads as a
    // person.
    const senderName = senderOpenId !== '' && senderType !== 'app'
      ? (readName !== '' ? readName : await this.getUserName(senderOpenId))
      : '';
    const rawContent = String(item.body?.content ?? '');
    const text = deleted
      ? ''
      : messageType === 'merge_forward'
        ? await this.forwardedText(items, forwardMaxChars)
        : quotedTextFromMessage(item, this.botOpenId);
    return {
      messageId: String(item.message_id ?? id),
      parentId: String(item.parent_id ?? ''),
      rootId: String(item.root_id ?? ''),
      threadId: String(item.thread_id ?? ''),
      messageType,
      deleted,
      senderOpenId,
      senderType,
      senderName,
      text,
      // Keys, not bytes: the attachment path wants the keys from the real
      // document, since a `post` can mix text and images.
      resources: deleted ? [] : extractResources({ message_type: messageType, content: rawContent }),
    };
  }

  /**
   * Render a merged-forward record as the conversation it carries.
   *
   * The read returns the whole record as one flat list of descendants, each
   * naming its own `upper_message_id`, so one request is enough.
   *
   * @param {object[]} items - flat item list from the message read.
   * @param {number} [maxChars] - characters kept.
   * @returns {Promise<string>} the rendered record, or ''.
   */
  async forwardedText(items, maxChars = 6000) {
    const list = Array.isArray(items) ? items : [];
    const names = new Map();
    const unnamed = new Set();
    for (const item of list) {
      const sender = item?.sender ?? {};
      const id = String(sender.id ?? '');
      if (!id.startsWith('ou_')) continue;
      const name = String(sender.sender_name ?? '').trim();
      if (name !== '') names.set(id, name);
      else unnamed.add(id);
    }
    // The read names its senders, so the contact lookup is only a fallback for a
    // payload that omitted them. It is sequential on purpose: the first denial
    // ends the attempts, and a record that names a dozen people must not pay a
    // dozen failed calls before learning the scope is missing.
    for (const id of unnamed) {
      if (this.userNamesDenied) break;
      const name = await this.getUserName(id);
      if (name !== '') names.set(id, name);
    }
    return forwardedTextFromItems(list, { botOpenId: this.botOpenId, names, maxChars });
  }

  /**
   * Resolve one user's display name.
   *
   * Best-effort by design: names are a garnish and the tenant may not have
   * granted a contact scope. One denial is remembered, because a forwarded chat
   * record can name a dozen people and each would otherwise pay a failed call.
   *
   * @param {string} openId - user open_id.
   * @returns {Promise<string>} the name, or '' when unavailable.
   */
  async getUserName(openId) {
    const id = String(openId ?? '');
    if (id === '' || this.userNamesDenied) return '';
    const cached = this.userNames.get(id);
    if (cached !== undefined) return cached;
    try {
      const data = await this.runner.run(['contact', '+get-user', '--user-id', id, '--as', 'bot'], {
        command: 'contact +get-user',
        timeoutMs: 15_000,
      });
      const name = String(data?.user?.name ?? data?.name ?? '').trim();
      this.userNames.set(id, name);
      return name;
    } catch (error) {
      if (isScopeDenial(error)) this.userNamesDenied = true;
      this.log('debug', 'feishu-agent: cannot resolve name of ' + id + ': ' + (error?.message ?? error));
      this.userNames.set(id, '');
      return '';
    }
  }

  /**
   * Read a sender's name through the message it sent.
   * @param {string} messageId - the message.
   * @returns {Promise<string>} the name, or ''.
   */
  async getSenderName(messageId) {
    try {
      return String((await this.getMessage(messageId))?.senderName ?? '');
    } catch {
      return '';
    }
  }

  /**
   * Resolve one member's display name from a chat's roster.
   * @param {string} chatId - the chat.
   * @param {string} openId - the member.
   * @returns {Promise<string>} the name, or ''.
   */
  async getChatMemberName(chatId, openId) {
    const names = await this.loadChatMemberNames(chatId);
    return names.get(String(openId ?? '')) ?? '';
  }

  /**
   * Read one chat's roster as a map of open_id to display name.
   * @param {string} chatId - the chat.
   * @returns {Promise<Map<string, string>>} the names (possibly empty).
   */
  async loadChatMemberNames(chatId) {
    const id = String(chatId ?? '');
    if (id === '' || this.chatMembersDenied) return new Map();
    const cached = this.chatMemberNames.get(id);
    if (cached && Date.now() - cached.at < CHAT_MEMBER_CACHE_MS) return cached.names;
    const inflight = this.chatMemberLoads.get(id);
    if (inflight) return await inflight;
    const load = (async () => {
      const names = new Map();
      try {
        let pageToken = '';
        for (let page = 0; page < CHAT_MEMBER_MAX_PAGES; page += 1) {
          const params = { member_id_type: 'open_id', page_size: CHAT_MEMBER_PAGE_SIZE };
          if (pageToken !== '') params.page_token = pageToken;
          const data = await this.runner.api('GET', '/open-apis/im/v1/chats/' + encodeURIComponent(id) + '/members', {
            params,
            timeoutMs: 15_000,
          });
          for (const item of Array.isArray(data?.items) ? data.items : []) {
            const memberId = String(item?.member_id ?? '');
            const name = String(item?.name ?? '').trim();
            if (memberId !== '' && name !== '') names.set(memberId, name);
          }
          pageToken = String(data?.page_token ?? '');
          if (data?.has_more !== true || pageToken === '') break;
        }
      } catch (error) {
        if (isScopeDenial(error)) this.chatMembersDenied = true;
        this.log('debug', 'feishu-agent: cannot read members of ' + id + ': ' + (error?.message ?? error));
      }
      this.chatMemberNames.set(id, { at: Date.now(), names });
      return names;
    })().finally(() => this.chatMemberLoads.delete(id));
    this.chatMemberLoads.set(id, load);
    return await load;
  }

  // ── outbound: messages ───────────────────────────────────────────────────

  /**
   * Send one message.
   *
   * @param {string} chatId - target chat.
   * @param {{ text?: string, cardId?: string, replyTo?: string, replyInThread?: boolean }} input - message body.
   * @returns {Promise<{ messageId: string, threadId: string }>} the created message identity.
   */
  async sendMessage(chatId, input) {
    const msgType = input.cardId ? 'interactive' : 'text';
    const content = input.cardId
      ? JSON.stringify({ type: 'card', data: { card_id: String(input.cardId) } })
      : JSON.stringify({ text: String(input.text ?? '') });
    if (input.replyTo) {
      const data = await this.runner.api('POST', '/open-apis/im/v1/messages/' + encodeURIComponent(String(input.replyTo)) + '/reply', {
        data: { msg_type: msgType, content, reply_in_thread: input.replyInThread === true },
      });
      return {
        messageId: String(data?.message_id ?? ''),
        // Opening a topic is a side effect of the reply: Feishu reports the
        // thread the message landed in, which is how the caller learns the new
        // topic's identity without a second lookup.
        threadId: String(data?.thread_id ?? ''),
      };
    }
    const data = await this.runner.api('POST', '/open-apis/im/v1/messages', {
      params: { receive_id_type: 'chat_id' },
      data: { receive_id: String(chatId), msg_type: msgType, content },
    });
    return {
      messageId: String(data?.message_id ?? ''),
      threadId: String(data?.thread_id ?? ''),
    };
  }

  // ── outbound: emoji reactions ────────────────────────────────────────────

  /**
   * Add one emoji reaction to a message.
   *
   * The reaction id is returned because it is the only handle Feishu accepts
   * when deleting: the delete API takes `reaction_id`, and a bot may only remove
   * reactions it added itself.
   *
   * @param {string} messageId - target message (om_...).
   * @param {string} emojiType - Feishu emoji identifier (e.g. Typing, DONE).
   * @returns {Promise<string>} the created reaction id.
   */
  async addReaction(messageId, emojiType) {
    const data = await this.runner.api('POST', '/open-apis/im/v1/messages/' + encodeURIComponent(String(messageId)) + '/reactions', {
      data: { reaction_type: { emoji_type: String(emojiType) } },
    });
    const reactionId = String(data?.reaction_id ?? '');
    if (reactionId === '') {
      throw new LarkCliError('the reaction endpoint returned no reaction_id', { command: 'POST reactions' });
    }
    this.log('debug', 'feishu-agent: reacted ' + emojiType + ' on ' + messageId);
    return reactionId;
  }

  /**
   * Delete one reaction this bot added.
   * @param {string} messageId - target message.
   * @param {string} reactionId - id returned by {@link addReaction}.
   * @returns {Promise<void>}
   */
  async removeReaction(messageId, reactionId) {
    await this.runner.api('DELETE', '/open-apis/im/v1/messages/' + encodeURIComponent(String(messageId)) + '/reactions/' + encodeURIComponent(String(reactionId)));
    this.log('debug', 'feishu-agent: removed reaction ' + reactionId + ' from ' + messageId);
  }

  // ── outbound: CardKit entities ───────────────────────────────────────────

  /**
   * Create one CardKit card entity.
   * @param {object} card - card JSON 2.0 document.
   * @returns {Promise<string>} the card entity id.
   */
  async createCardEntity(card) {
    const data = await this.runner.api('POST', '/open-apis/cardkit/v1/cards', {
      data: { type: 'card_json', data: JSON.stringify(card) },
    });
    const cardId = String(data?.card_id ?? '');
    if (cardId === '') {
      throw new LarkCliError('the card entity endpoint returned no card_id', { command: 'POST cardkit cards' });
    }
    this.sequences.set(cardId, 0);
    return cardId;
  }

  /**
   * Replace a card entity's whole content.
   * @param {string} cardId - card entity id.
   * @param {object} card - complete card JSON 2.0 document.
   * @returns {Promise<void>}
   */
  async updateCardEntity(cardId, card) {
    const sequence = this.nextSequence(cardId);
    await this.runner.api('PUT', '/open-apis/cardkit/v1/cards/' + encodeURIComponent(cardId), {
      data: {
        card: { type: 'card_json', data: JSON.stringify(card) },
        sequence,
        uuid: cardId + '-u' + sequence,
      },
    });
  }

  /**
   * Allocate the next strictly increasing sequence for one card entity.
   * @param {string} cardId - card entity id.
   * @returns {number} the sequence number.
   */
  nextSequence(cardId) {
    const next = (this.sequences.get(cardId) ?? 0) + 1;
    this.sequences.set(cardId, next);
    return next;
  }

  // ── resources ────────────────────────────────────────────────────────────

  /**
   * Download one message resource (image or file).
   *
   * The CLI writes the bytes to a file inside its allowed roots, so the download
   * lands in a private temporary directory and is read back here: the bridge
   * wants bytes it can size-check and place, not a path the user has to find.
   *
   * @param {string} messageId - the message carrying the resource.
   * @param {string} fileKey - the resource key.
   * @param {'image'|'file'} type - resource kind.
   * @returns {Promise<Buffer>} the resource bytes.
   */
  async downloadResource(messageId, fileKey, type) {
    const directory = mkdtempSync(join(tmpdir(), 'dsh-feishu-res-'));
    const target = join(directory, 'resource.bin');
    try {
      await this.runner.api(
        'GET',
        '/open-apis/im/v1/messages/' + encodeURIComponent(String(messageId)) + '/resources/' + encodeURIComponent(String(fileKey)),
        {
          params: { type: type === 'image' ? 'image' : 'file' },
          output: './resource.bin',
          cwd: directory,
          timeoutMs: 60_000,
        },
      );
      return readFileSync(target);
    } finally {
      try {
        rmSync(directory, { recursive: true, force: true });
      } catch {
        /* a leftover download must not fail the turn */
      }
    }
  }

  // ── tenant scopes ────────────────────────────────────────────────────────

  /**
   * List the tenant's scope grants for the CLI's app.
   * @returns {Promise<Array<{ name: string, grantStatus: number, scopeType: string }>>} listed scopes.
   */
  async listScopes() {
    let data;
    try {
      data = await this.runner.api('GET', '/open-apis/application/v6/scopes');
    } catch (error) {
      throw this.translate(error, 'reading tenant scopes');
    }
    const listed = Array.isArray(data?.scopes) ? data.scopes : [];
    return listed
      .map((scope) => ({
        name: String(scope?.scope_name ?? scope?.name ?? ''),
        grantStatus: Number(scope?.grant_status ?? scope?.grantStatus ?? 0),
        scopeType: String(scope?.scope_type ?? scope?.scopeType ?? ''),
      }))
      .filter((scope) => scope.name !== '');
  }

  /**
   * Ask the tenant administrator to grant the scopes this app still needs.
   * @returns {Promise<{ code: number }>} the accepted result.
   */
  async applyScopes() {
    try {
      await this.runner.api('POST', '/open-apis/application/v6/scopes/apply', { data: {} });
    } catch (error) {
      throw this.translate(error, 'requesting scope authorization');
    }
    return { code: 0 };
  }

  // ── lifecycle ────────────────────────────────────────────────────────────

  /**
   * Close every subscription and drop cached state.
   * @returns {Promise<void>}
   */
  async dispose() {
    this.disposed = true;
    await this.disposeStreams();
    this.chatModes.clear();
    this.userNames.clear();
    this.chatMemberNames.clear();
    this.chatMemberLoads.clear();
    this.sequences.clear();
    this.status = {
      connected: false,
      detail: 'disposed',
      lastEventAt: this.status.lastEventAt,
      connectedAt: null,
      disconnectedAt: Date.now(),
    };
  }

  /**
   * Stop every stream this client opened.
   * @returns {Promise<void>}
   */
  async disposeStreams() {
    const streams = this.streams;
    this.streams = [];
    await Promise.all(streams.map(async (stream) => {
      try {
        await stream.stop();
      } catch {
        /* a stream that is already gone needs no further teardown */
      }
    }));
  }

  /**
   * Re-raise a CLI failure with the operation named.
   * @param {unknown} error - the thrown value.
   * @param {string} operation - what was being attempted.
   * @returns {Error} the error to throw.
   */
  translate(error, operation) {
    if (error instanceof LarkCliError) {
      error.message = operation + ': ' + error.message;
      return error;
    }
    return new LarkCliError(operation + ': ' + (error?.message ?? error));
  }
}

/**
 * Whether a CLI failure was a missing-scope denial rather than a transient one.
 *
 * Display names and rosters are optional, and a tenant that did not grant the
 * contact or member scope answers with one of these codes; remembering the
 * denial keeps a forwarded record from paying for it once per person.
 *
 * @param {unknown} error - the thrown value.
 * @returns {boolean} whether the tenant refused for lack of scope.
 */
function isScopeDenial(error) {
  if (error instanceof LarkCliError) {
    if (error.missingScopes.length > 0) return true;
    if (error.subtype === 'missing_scope' || error.subtype === 'app_scope_not_applied') return true;
    return error.code === 99991672 || error.code === 41050;
  }
  return false;
}

export default FeishuCliClient;
