/**
 * Feishu open-platform access over the official Node SDK.
 *
 * Two responsibilities:
 *  - the long connection (`WSClient`) that delivers `im.message.receive_v1`
 *    and `card.action.trigger` without a public endpoint;
 *  - the outbound API (message send/reply, CardKit entity create/update).
 *
 * Scope budget. The plugin is designed for level-1 ("no approval") scopes only:
 *   im:message, im:message:send_as_bot, im:message:update,
 *   im:message.p2p_msg:readonly, im:message.group_at_msg:readonly,
 *   cardkit:card:write, im:chat:readonly
 * `im:resource` (upload/download message resources) is level 2 and therefore
 * NOT assumed: attachment handling degrades with a clear notice instead of
 * failing the turn.
 *
 * @module dsh-feishu-agent/feishu
 */

/**
 * Load the official SDK on demand.
 *
 * The import is deliberately dynamic: the host must be able to boot (and this
 * plugin must be able to report "SDK missing") even when the dependency is not
 * installed, instead of failing the whole profile at module evaluation time.
 *
 * @returns {Promise<object>} the SDK namespace.
 */
export async function loadLarkSdk() {
  const module = await import('@larksuiteoapi/node-sdk');
  return module.default ?? module;
}

/** CardKit writes are capped per card entity; keep well inside the limit. */
const CARD_SEQUENCE_STEP = 1;

/**
 * Thin, testable wrapper around the Feishu SDK.
 *
 * `internals.sdk` lets tests inject a fake SDK; production loads the real one
 * lazily on `connect()`.
 */
export class FeishuClient {
  /**
   * @param {object} options - connection settings.
   * @param {string} options.appId - Feishu app id.
   * @param {string} options.appSecret - Feishu app secret.
   * @param {'feishu'|'lark'} [options.domain] - open-platform domain.
   * @param {'error'|'warn'|'info'|'debug'} [options.logLevel] - SDK log level.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} [options.log] - logger.
   * @param {object} [options.sdk] - injected SDK (tests).
   * @param {number} [options.connectTimeoutMs] - how long a first connect may stay unready before it is reported as a failure.
   * @param {number} [options.handshakeTimeoutMs] - per-attempt TCP/TLS handshake budget handed to the SDK.
   */
  constructor({
    appId,
    appSecret,
    domain = 'feishu',
    logLevel = 'warn',
    log,
    sdk,
    connectTimeoutMs = 30_000,
    handshakeTimeoutMs = 15_000,
  } = {}) {
    this.appId = appId;
    this.appSecret = appSecret;
    this.domain = domain;
    this.logLevel = logLevel;
    this.log = log ?? (() => {});
    this.sdk = sdk ?? null;
    this.connectTimeoutMs = connectTimeoutMs;
    this.handshakeTimeoutMs = handshakeTimeoutMs;
    /**
     * Rejecter of the handshake currently being awaited.
     *
     * The SDK's `connect()` promise only settles on `onReady`/`onError`; closing
     * a client whose handshake is still in flight fires neither, so a bare await
     * would hang forever. Keeping the rejecter here lets `dispose()` settle that
     * await, which is what keeps a settings-driven teardown from stranding the
     * bridge in "connecting".
     *
     * @type {{ reject: (error: Error) => void }|null}
     */
    this.pendingConnection = null;

    /** @type {object|null} */
    this.client = null;
    /** @type {object|null} */
    this.wsClient = null;
    /** @type {object|null} */
    this.dispatcher = null;
    /** @type {{ connected: boolean, detail: string, lastEventAt: number|null, connectedAt: number|null, disconnectedAt: number|null }} */
    this.status = { connected: false, detail: 'starting', lastEventAt: null, connectedAt: null, disconnectedAt: null };
    /**
     * The bot's own identity, resolved from `GET /open-apis/bot/v3/info`.
     *
     * It must come from the API and never from inbound `mentions`: a mention is
     * whoever the *user* addressed, so in a group where colleagues @ each other
     * the first mention seen is another human. Trusting it made every message
     * that mentioned that colleague look like an @ of the bot.
     */
    this.botOpenId = '';
    this.botName = '';
    /** In-flight identity lookup, so retries never stack up. */
    this.identityLookup = null;
    /** Per-card CardKit sequence counters (Feishu requires strictly increasing). */
    this.sequences = new Map();
    /** chatId → `p2p` | `group` | `topic`, learned once per chat. */
    this.chatModes = new Map();
    /** open_id → display name (or '' when unknown), so a name is looked up once. */
    this.userNames = new Map();
    /**
     * Set once the tenant answers a contact lookup with "no user authority".
     *
     * Display names are a garnish, and the scope that reads them is optional.
     * One forwarded chat record can name a dozen people, so a tenant without
     * that scope would otherwise pay — and log — one rejected call per sender on
     * every forward. A denial is therefore remembered for the life of the
     * client; the ids still label the log.
     */
    this.userNamesDenied = false;
    this.disposed = false;
    /** @type {Map<string, (payload: unknown) => void>} */
    this.handlers = new Map();
  }

  /**
   * Register one inbound handler.
   * @param {string} name - `message` or `cardAction`.
   * @param {(payload: unknown) => void} handler - receives the normalized event.
   * @returns {() => void} unsubscriber.
   */
  on(name, handler) {
    this.handlers.set(name, handler);
    return () => {
      if (this.handlers.get(name) === handler) this.handlers.delete(name);
    };
  }

  /**
   * Return the SDK client, creating it on demand.
   *
   * Some REST calls (the tenant scope check) are useful before — or even
   * without — a long connection, so the client is created lazily and reused by
   * `connect()` instead of being a side effect of the socket.
   *
   * @returns {Promise<object>} SDK client.
   */
  async ensureClient() {
    if (this.client) return this.client;
    if (!this.sdk) {
      this.sdk = await loadLarkSdk();
    }
    this.client = new this.sdk.Client({
      appId: this.appId,
      appSecret: this.appSecret,
      domain: this.resolveDomain(),
      loggerLevel: this.sdk.LoggerLevel?.[this.logLevel] ?? this.sdk.LoggerLevel?.warn,
    });
    return this.client;
  }

  /**
   * Resolve the bot's own open_id and display name.
   *
   * `GET /open-apis/bot/v3/info` needs no scope of its own, so this works as
   * soon as the tenant token can be fetched. It is the only trustworthy source
   * for "who am I": the `mentions` array of an inbound message names the users
   * the sender typed @ into, which in a busy group is usually somebody else.
   *
   * @param {{ force?: boolean }} [options] - re-read even when already known.
   * @returns {Promise<{ openId: string, name: string }>} resolved identity, or empty fields when unavailable.
   */
  async resolveBotIdentity({ force = false } = {}) {
    if (!force && this.botOpenId) return { openId: this.botOpenId, name: this.botName };
    if (this.identityLookup) return await this.identityLookup;
    this.identityLookup = (async () => {
      const client = await this.ensureClient();
      const response = await client.request({ url: '/open-apis/bot/v3/info', method: 'GET' });
      const openId = String(response?.bot?.open_id ?? response?.data?.bot?.open_id ?? '');
      const name = String(response?.bot?.app_name ?? response?.data?.bot?.app_name ?? '');
      if (!openId) throw new Error('feishu: bot/v3/info returned no open_id');
      this.botOpenId = openId;
      this.botName = name;
      this.log('info', `feishu: bot identity resolved (open_id=${openId}, name=${name || 'unknown'})`);
      return { openId, name };
    })().finally(() => {
      this.identityLookup = null;
    });
    return await this.identityLookup;
  }

  /**
   * Open the long connection.
   * @returns {Promise<void>} resolves once the socket is ready, rejects on a fatal start failure.
   */
  async connect() {
    if (this.disposed) return;
    // The REST client is created first and reused: it is what the socket
    // authenticates through, and scope calls must be able to build it without
    // opening the socket.
    await this.ensureClient();
    // Learn who the bot is before any event can arrive. Without this, the
    // first @ in a group decides the identity by accident (see
    // `resolveBotIdentity`), and every later mention of that user looks like an
    // @ of the bot.
    try {
      await this.resolveBotIdentity();
    } catch (error) {
      // A failed lookup must not block the socket: mention filtering then
      // stays conservative (nothing counts as an @ until the identity is known).
      this.log('warn', `feishu: cannot resolve bot identity: ${error?.message ?? String(error)}`);
    }
    const sdk = this.sdk;
    const sdkLogLevel = sdk.LoggerLevel?.[this.logLevel] ?? sdk.LoggerLevel?.warn;

    this.dispatcher = new sdk.EventDispatcher({ loggerLevel: sdkLogLevel });

    this.dispatcher.register({
      'im.message.receive_v1': (data) => {
        // The handler may await the first identity lookup; a rejection must not
        // become an unhandled rejection inside the SDK's event loop.
        void Promise.resolve(this.handleMessageEvent(data)).catch((error) => {
          this.log('error', `feishu: message handling failed: ${error?.message ?? String(error)}`);
        });
      },
      'card.action.trigger': (data) => this.handleCardActionEvent(data),
    });

    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pendingConnection?.finish === finish) this.pendingConnection = null;
        callback(value);
      };
      // The SDK can spend an unbounded time in its silent first-connect retry
      // loop. Report that as a failure instead of showing "connecting" forever;
      // the socket itself is left alone so a late success still flips the status.
      const timer = setTimeout(() => {
        const error = new Error(`feishu: long connection was not ready within ${this.connectTimeoutMs} ms`);
        this.log('error', error.message);
        finish(reject, error);
      }, this.connectTimeoutMs);
      timer.unref?.();
      this.pendingConnection = { finish, reject: (error) => finish(reject, error) };

      this.wsClient = new sdk.WSClient({
        appId: this.appId,
        appSecret: this.appSecret,
        domain: this.resolveDomain(),
        loggerLevel: sdkLogLevel,
        autoReconnect: true,
        // Bound each TCP/TLS handshake, so a black-holed connection becomes a
        // retryable attempt instead of a promise nobody settles.
        handshakeTimeoutMs: this.handshakeTimeoutMs,
        onReady: () => {
          if (this.disposed) return;
          this.status = { ...this.status, connected: true, detail: 'long connection ready', connectedAt: Date.now() };
          this.log('info', 'feishu: long connection ready');
          finish(resolve);
        },
        onError: (error) => {
          if (this.disposed) return;
          this.status = {
            ...this.status,
            connected: false,
            detail: `ws error: ${error?.message ?? String(error)}`,
            disconnectedAt: Date.now(),
          };
          this.log('error', `feishu: ${error?.message ?? String(error)}`);
          finish(reject, error instanceof Error ? error : new Error(String(error)));
        },
        onReconnecting: () => {
          if (this.disposed) return;
          this.status = { ...this.status, connected: false, detail: 'reconnecting', disconnectedAt: Date.now() };
          this.log('warn', 'feishu: reconnecting');
        },
        onReconnected: () => {
          if (this.disposed) return;
          this.status = { ...this.status, connected: true, detail: 'long connection ready', connectedAt: Date.now() };
          this.log('info', 'feishu: reconnected');
        },
      });

      Promise.resolve(this.wsClient.start({ eventDispatcher: this.dispatcher })).catch((error) => {
        if (this.disposed) return;
        this.status = {
          ...this.status,
          connected: false,
          detail: `start failed: ${error?.message ?? String(error)}`,
          disconnectedAt: Date.now(),
        };
        this.log('error', `feishu: start failed: ${error?.message ?? String(error)}`);
        finish(reject, error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  /**
   * Map the configured domain name to the SDK enum.
   * @returns {unknown} the SDK domain value.
   */
  resolveDomain() {
    const Domain = this.sdk.Domain ?? {};
    return this.domain === 'lark' ? (Domain.Lark ?? 'https://open.larksuite.com') : (Domain.Feishu ?? 'https://open.feishu.cn');
  }

  // ── tenant scopes ─────────────────────────────────────────────────────────

  /**
   * List the tenant's scope grants for this app.
   *
   * This is a plain REST call, so it must work before (or without) the long
   * connection: the Settings page checks permissions even while the socket is
   * still connecting. Entries are normalized to the shape the shared permission
   * manifest compares, one record per listed scope.
   *
   * @returns {Promise<Array<{ name: string, grantStatus: number, scopeType: string }>>} listed scopes.
   */
  async listScopes() {
    const client = await this.ensureClient();
    const response = await client.application.v6.scope.list();
    if (response?.code !== 0) throw responseError(response, 'scope.list');
    const listed = Array.isArray(response?.data?.scopes) ? response.data.scopes : [];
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
   *
   * Feishu applies for every unauthorized scope of the app version at once;
   * the caller maps the documented per-tenant quota errors, so this method only
   * reports whether the request was accepted.
   *
   * @returns {Promise<{ code: 0 }>} the accepted response code.
   */
  async applyScopes() {
    const client = await this.ensureClient();
    const response = await client.application.v6.scope.apply();
    if (response?.code !== 0) throw responseError(response, 'scope.apply');
    return { code: 0 };
  }

  /** Close the socket and drop state. */
  async dispose() {
    this.disposed = true;
    // Settle a handshake that is still in flight: the SDK fires neither onReady
    // nor onError when a client is closed mid-handshake, and leaving that await
    // pending is what used to pin the bridge in "connecting".
    const pending = this.pendingConnection;
    this.pendingConnection = null;
    pending?.reject?.(new Error('feishu: disposed before the long connection became ready'));
    try {
      this.wsClient?.close?.({ force: true });
    } catch (error) {
      this.log('warn', `feishu: close failed: ${error?.message ?? String(error)}`);
    }
    this.wsClient = null;
    this.dispatcher = null;
    this.client = null;
    this.sequences.clear();
    this.chatModes.clear();
    this.userNames.clear();
    this.status = {
      connected: false,
      detail: 'disposed',
      lastEventAt: null,
      connectedAt: null,
      disconnectedAt: Date.now(),
    };
  }

  // ── inbound ───────────────────────────────────────────────────────────────

  /**
   * Normalize one `im.message.receive_v1` payload and hand it to the message handler.
   * @param {object} data - raw event body.
   * @returns {Promise<void>} settles after the event has been dispatched.
   */
  async handleMessageEvent(data) {
    const message = data?.message;
    if (!message) return;
    this.status = { ...this.status, lastEventAt: Date.now() };
    const sender = data?.sender ?? {};
    if (sender.sender_type === 'bot' || sender.sender_type === 'app') return;

    const senderOpenId = sender.sender_id?.open_id ?? sender.sender_id?.user_id ?? '';
    if (this.botOpenId && senderOpenId === this.botOpenId) return;

    // A mention names whoever the *sender* addressed, never the bot by default.
    // Without the real identity there is no safe way to tell "the bot was
    // @-ed" from "a colleague was @-ed", so resolve it before deciding. The
    // lookup is cached and de-duplicated, so this costs one call at most.
    if (!this.botOpenId) {
      try {
        await this.resolveBotIdentity();
      } catch (error) {
        this.log('warn', `feishu: cannot resolve bot identity: ${error?.message ?? String(error)}`);
      }
    }

    const mentions = Array.isArray(message.mentions) ? message.mentions : [];
    const mentionedBot = mentions.some((mention) => this.isBotMention(mention));

    const event = {
      messageId: String(message.message_id ?? ''),
      chatId: String(message.chat_id ?? ''),
      chatType: message.chat_type === 'p2p' ? 'p2p' : 'group',
      threadId: message.thread_id ? String(message.thread_id) : '',
      rootId: message.root_id ? String(message.root_id) : '',
      parentId: message.parent_id ? String(message.parent_id) : '',
      createTime: Number(message.create_time ?? Date.now()),
      senderOpenId: String(senderOpenId),
      senderName: sender.sender_id?.open_id ? '' : '',
      messageType: String(message.message_type ?? 'text'),
      content: message.content,
      mentionedBot,
      mentions,
      // Carried on the event so text extraction strips the bot's placeholder
      // and leaves every other @ untouched.
      botOpenId: this.botOpenId,
      resources: extractResources(message),
      raw: data,
    };
    event.text = extractText(event);
    this.log('debug', `feishu: inbound ${event.chatType} ${event.messageId} type=${event.messageType} mentionedBot=${mentionedBot}`);
    this.handlers.get('message')?.(event);
  }

  /**
   * Decide whether one inbound mention names this bot.
   *
   * Feishu reports mentions as `{ key, name, id: { open_id, user_id } }`. Only
   * the id is compared: display names are user-editable and a rename must not
   * silently start matching. With no resolved identity nothing matches, which
   * keeps the bot quiet instead of making it answer every @ in the group.
   *
   * @param {object} mention - one entry of `message.mentions`.
   * @returns {boolean} whether the mention is the bot itself.
   */
  isBotMention(mention) {
    return mentionNamesBot(mention, this.botOpenId);
  }

  /**
   * Normalize one `card.action.trigger` payload.
   * @param {object} data - raw callback body.
   */
  handleCardActionEvent(data) {
    this.status = { ...this.status, lastEventAt: Date.now() };
    const value = data?.action?.value ?? {};
    const chatId = data?.context?.open_chat_id ?? data?.open_chat_id ?? '';
    const event = {
      messageId: String(data?.context?.open_message_id ?? data?.open_message_id ?? ''),
      chatId: String(chatId),
      operatorOpenId: String(data?.operator?.open_id ?? data?.operator?.user_id ?? ''),
      operatorName: data?.operator?.name ?? '',
      action: String(value?.action ?? ''),
      id: String(value?.id ?? ''),
      answer: String(value?.answer ?? ''),
      value,
      raw: data,
    };
    this.log('debug', `feishu: card action ${event.action}:${event.id} by ${event.operatorOpenId}`);
    this.handlers.get('cardAction')?.(event);
  }

  /**
   * Read a chat's mode.
   *
   * Only a topic-capable group turns `reply_in_thread` into a real topic; an
   * ordinary group rejects it, and a direct message produces a surprising extra
   * topic. The mode is therefore required to decide how to reply, and it is
   * cached because a chat's mode does not change within a process.
   *
   * @param {string} chatId - target chat.
   * @returns {Promise<'p2p'|'group'|'topic'|''>} the mode, or '' when unknown.
   */
  async getChatMode(chatId) {
    const info = await this.getChatInfo(chatId);
    return info.mode;
  }

  /**
   * Read a chat's mode and display name.
   *
   * One call serves both purposes: the mode decides how to reply, and the name
   * is the human handle the agent gets in its conversation context. Cached
   * because neither changes within a process.
   *
   * @param {string} chatId - target chat.
   * @returns {Promise<{ mode: 'p2p'|'group'|'topic'|'', name: string }>} chat facts.
   */
  async getChatInfo(chatId) {
    const cached = this.chatModes.get(chatId);
    if (cached !== undefined) return cached;
    const client = this.requireClient();
    try {
      const response = await client.im.chat.get({ path: { chat_id: chatId } });
      const raw = String(response?.data?.chat_mode ?? '');
      const mode = raw === 'p2p' || raw === 'group' || raw === 'topic' ? raw : '';
      const info = { mode, name: String(response?.data?.name ?? '') };
      this.chatModes.set(chatId, info);
      return info;
    } catch (error) {
      // A missing read scope must not fail the turn; callers fall back to a
      // plain reply, which is valid in every chat type.
      this.log('warn', `feishu: cannot read chat info for ${chatId}: ${error?.message ?? error}`);
      const info = { mode: '', name: '' };
      this.chatModes.set(chatId, info);
      return info;
    }
  }

  /**
   * Read one message back by id.
   *
   * A reply event carries only the ids of the message it quotes (`parent_id`,
   * `root_id`), never its content, so answering "what is this referring to"
   * needs a separate read. That read is what `im:message:readonly` plus the
   * group message scopes buy; when the grant is missing the call rejects, and
   * the caller is expected to absorb it — an unreadable quote must never cost
   * the user their turn.
   *
   * A recalled message is not an error: Feishu either flags it (`deleted`) or
   * returns no item at all. Both are normalized to `deleted: true` with an
   * empty text, so the model can be told the original is gone instead of being
   * handed a failure.
   *
   * `card_msg_content_type: raw_card_content` is not optional. For an
   * `interactive` message the default mode (`user_card_content`) returns a
   * *rendered preview* rather than the card: a title-ish string and the literal
   * sentence "请升级至最新版本客户端，以查看内容" standing in for every element
   * it cannot express. Asking for the raw document is the only way to read the
   * card a quote actually contains — the text a user saw when they replied to
   * it. The parameter is ignored by Feishu for non-card messages, so it rides
   * along on every read instead of needing a second call to learn the type.
   *
   * A merged forward is the one message whose text is not in its own body. The
   * read returns the whole record as a flat list of descendants, so the text is
   * expanded here rather than fetched again; without it a forward reads as the
   * literal placeholder Feishu keeps in the body, which is why it used to look
   * like an empty message.
   *
   * @param {string} messageId - the message to read (`om_...`).
   * @param {{ forwardMaxChars?: number }} [options] - read options; `forwardMaxChars` bounds a forwarded record.
   * @returns {Promise<{ messageId: string, parentId: string, rootId: string, threadId: string, messageType: string, deleted: boolean, senderOpenId: string, senderType: string, senderName: string, text: string } | null>} the normalized message, or null without an id.
   */
  async getMessage(messageId, { forwardMaxChars = FORWARD_MAX_CHARS } = {}) {
    const id = String(messageId ?? '');
    if (!id) return null;
    const client = this.requireClient();
    const response = await client.im.message.get({
      path: { message_id: id },
      params: { card_msg_content_type: 'raw_card_content' },
    });
    if (response?.code !== 0) throw responseError(response, 'im.message.get');
    const items = Array.isArray(response?.data?.items) ? response.data.items : [];
    const item = items[0];
    if (!item) {
      // A recalled message can come back as an empty list rather than with a
      // `deleted` flag; both mean "it existed, its content is unavailable".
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
      };
    }
    const sender = item.sender ?? {};
    const deleted = item.deleted === true;
    const messageType = String(item.msg_type ?? '');
    const senderOpenId = String(sender.id ?? sender.open_id ?? sender.sender_id?.open_id ?? '');
    // Best-effort: a missing contact scope must not cost the quote its content.
    const senderName = senderOpenId && sender.sender_type !== 'app' ? await this.getUserName(senderOpenId) : '';
    // A recalled body is empty by definition; scraping it would only surface
    // whatever placeholder Feishu left behind.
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
      // The read API names the sender `sender.id`; older payloads nest it in
      // `sender_id`. Both are open_ids in this tenant's namespace.
      senderOpenId,
      senderType: String(sender.sender_type ?? ''),
      senderName,
      text,
    };
  }

  /**
   * Expand one merged-forward message into the conversation it carries.
   *
   * Sender names are best effort: the read API returns ids only and the contact
   * scope is optional, so a name that cannot be resolved is left to the
   * renderer, which labels the line with the sender's open_id instead of
   * dropping the line or inventing a name. The lookups run in parallel because
   * a record can name a dozen people and each is its own API call; the cache
   * then makes the second forward in the same chat free.
   *
   * @param {object[]} items - flat item list from the message read.
   * @param {number} [maxChars] - characters of the rendered record kept.
   * @returns {Promise<string>} the rendered record, or '' when it has no readable message.
   */
  async forwardedText(items, maxChars = FORWARD_MAX_CHARS) {
    const list = Array.isArray(items) ? items : [];
    const senders = new Set();
    for (const item of list) {
      // Only real users have a contact record; a bot's id is an app id and
      // asking the contact API for it is a guaranteed failure.
      const id = String(item?.sender?.id ?? '');
      if (id.startsWith('ou_')) senders.add(id);
    }
    const names = new Map();
    const pending = [...senders];
    // The first lookup decides whether names are available at all: a tenant
    // without the contact scope answers the first one with a denial, and asking
    // for the other eleven would only burn calls and log lines. When the scope
    // is there, the rest run in parallel — a record can name a dozen people and
    // each is its own API call.
    if (!this.userNamesDenied && pending.length > 0) {
      const [first, ...rest] = pending;
      const firstName = await this.getUserName(first);
      if (firstName) names.set(first, firstName);
      if (!this.userNamesDenied) {
        await Promise.all(rest.map(async (id) => {
          const name = await this.getUserName(id);
          if (name) names.set(id, name);
        }));
      }
    }
    return forwardedTextFromItems(list, { botOpenId: this.botOpenId, names, maxChars });
  }

  /**
   * Resolve one user's display name, best-effort.
   *
   * Feishu's message read API returns the sender as an id only, but a quoted
   * message reads far better as "被引用消息（发送者：张三）" — which is also how
   * Feishu itself labels a reply. Contact lookup is therefore a garnish, not a
   * requirement: it needs `contact:user.base:readonly`, so a failure leaves the
   * name empty and the caller simply omits the label. Results (including
   * failures) are cached, so a chatty group costs one call per person.
   *
   * @param {string} openId - the user's open_id.
   * @returns {Promise<string>} the display name, or '' when unavailable.
   */
  async getUserName(openId) {
    const id = String(openId ?? '');
    if (!id) return '';
    if (this.userNames.has(id)) return this.userNames.get(id);
    if (this.userNamesDenied) return '';
    let name = '';
    try {
      const client = this.requireClient();
      const response = await client.contact.v3.user.get({
        path: { user_id: id },
        params: { user_id_type: 'open_id' },
      });
      if (response?.code === 0) name = String(response?.data?.user?.name ?? response?.data?.user?.en_name ?? '');
    } catch (error) {
      if (contactDenied(error)) this.userNamesDenied = true;
      this.log('debug', `feishu: cannot read user name for ${id} (${error?.message ?? error})`);
    }
    this.userNames.set(id, name);
    return name;
  }

  // ── outbound: messages ────────────────────────────────────────────────────

  /**
   * Send one message.
   *
   * @param {string} chatId - target chat.
   * @param {{ text?: string, cardId?: string, replyTo?: string, replyInThread?: boolean }} input - message body.
   * @returns {Promise<{ messageId: string }>} the created message identity.
   */
  async sendMessage(chatId, input) {
    const client = this.requireClient();
    if (input.cardId) {
      const body = { type: 'card', data: { card_id: input.cardId } };
      return await this.dispatchMessage(client, chatId, 'interactive', JSON.stringify(body), input);
    }
    const body = { text: input.text ?? '' };
    return await this.dispatchMessage(client, chatId, 'text', JSON.stringify(body), input);
  }

  /**
   * Send or reply depending on whether a parent message is named.
   * @param {object} client - SDK client.
   * @param {string} chatId - target chat.
   * @param {string} msgType - Feishu message type.
   * @param {string} content - JSON-encoded content.
   * @param {{ replyTo?: string, replyInThread?: boolean }} input - routing options.
   * @returns {Promise<{ messageId: string }>} created message identity.
   */
  async dispatchMessage(client, chatId, msgType, content, input) {
    if (input.replyTo) {
      const response = await client.im.message.reply({
        path: { message_id: input.replyTo },
        data: {
          msg_type: msgType,
          content,
          reply_in_thread: input.replyInThread === true,
        },
      });
      return {
        messageId: String(response?.data?.message_id ?? ''),
        // Creating a topic is a side effect of the reply: Feishu reports the
        // thread the message landed in, which is how the caller learns the new
        // topic's identity without a second lookup.
        threadId: String(response?.data?.thread_id ?? ''),
      };
    }
    const response = await client.im.message.create({
      params: { receive_id_type: 'chat_id' },
      data: { receive_id: chatId, msg_type: msgType, content },
    });
    return {
      messageId: String(response?.data?.message_id ?? ''),
      threadId: String(response?.data?.thread_id ?? ''),
    };
  }

  // ── outbound: emoji reactions ────────────────────────────────────────────

  /**
   * Add one emoji reaction to a message.
   *
   * The reaction id is returned because it is the only handle Feishu accepts
   * when deleting: the delete API takes `reaction_id`, and a bot may only
   * remove reactions it added itself. Callers must keep it.
   *
   * Requires `im:message` (level 1), which this bridge already needs to send
   * anything, so reactions add no permission to the app's budget.
   *
   * @param {string} messageId - target message (`om_...`).
   * @param {string} emojiType - Feishu emoji identifier (e.g. `Typing`, `DONE`).
   * @returns {Promise<string>} the created reaction id.
   */
  async addReaction(messageId, emojiType) {
    const client = this.requireClient();
    const response = await client.im.messageReaction.create({
      path: { message_id: String(messageId) },
      data: { reaction_type: { emoji_type: String(emojiType) } },
    });
    const reactionId = response?.data?.reaction_id;
    if (!reactionId) {
      throw new Error(`feishu: messageReaction.create returned no reaction_id (code=${response?.code} msg=${response?.msg})`);
    }
    if (this.log) this.log('debug', `feishu: reacted ${emojiType} on ${messageId}`);
    return String(reactionId);
  }

  /**
   * Delete one reaction this bot added.
   *
   * @param {string} messageId - target message.
   * @param {string} reactionId - id returned by {@link addReaction}.
   * @returns {Promise<void>}
   */
  async removeReaction(messageId, reactionId) {
    const client = this.requireClient();
    await client.im.messageReaction.delete({
      path: { message_id: String(messageId), reaction_id: String(reactionId) },
    });
    if (this.log) this.log('debug', `feishu: removed reaction ${reactionId} from ${messageId}`);
  }

  /**
   * Update an already-sent card message in place.
   * @param {string} messageId - target message.
   * @param {object} card - complete card JSON.
   * @returns {Promise<void>}
   */
  async patchCardMessage(messageId, card) {
    const client = this.requireClient();
    await client.im.message.patch({
      path: { message_id: messageId },
      data: { content: JSON.stringify(card) },
    });
  }

  // ── outbound: CardKit entities ────────────────────────────────────────────

  /**
   * Create one CardKit card entity.
   * @param {object} card - card JSON 2.0 document.
   * @returns {Promise<string>} the card entity id.
   */
  async createCardEntity(card) {
    const client = this.requireClient();
    const response = await client.cardkit.v1.card.create({
      data: { type: 'card_json', data: JSON.stringify(card) },
    });
    const cardId = response?.data?.card_id;
    if (!cardId) throw new Error(`feishu: card entity create returned no card_id (code=${response?.code} msg=${response?.msg})`);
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
    const client = this.requireClient();
    await client.cardkit.v1.card.update({
      path: { card_id: cardId },
      data: {
        card: { type: 'card_json', data: JSON.stringify(card) },
        sequence: this.nextSequence(cardId),
        uuid: `${cardId}-u${this.sequences.get(cardId)}`,
      },
    });
  }

  /**
   * Stream a text element's content (typewriter effect).
   * @param {string} cardId - card entity id.
   * @param {string} elementId - target markdown element id.
   * @param {string} content - complete new text.
   * @returns {Promise<void>}
   */
  async streamElementContent(cardId, elementId, content) {
    const client = this.requireClient();
    await client.cardkit.v1.cardElement.content({
      path: { card_id: cardId, element_id: elementId },
      data: { content, sequence: this.nextSequence(cardId), uuid: `${cardId}-${elementId}` },
    });
  }

  /**
   * Patch one element's properties (used for the header panel title).
   * @param {string} cardId - card entity id.
   * @param {string} elementId - target element id.
   * @param {object} partial - the partial element JSON.
   * @returns {Promise<void>}
   */
  async patchElement(cardId, elementId, partial) {
    const client = this.requireClient();
    await client.cardkit.v1.cardElement.patch({
      path: { card_id: cardId, element_id: elementId },
      data: { partial_element: JSON.stringify(partial), sequence: this.nextSequence(cardId), uuid: `${cardId}-${elementId}` },
    });
  }

  /**
   * Apply several element operations in one request.
   * @param {string} cardId - card entity id.
   * @param {Array<{ action: string, element_id?: string, content?: string, partial_element?: string }>} operations - ordered ops.
   * @returns {Promise<void>}
   */
  async batchUpdate(cardId, operations) {
    const client = this.requireClient();
    await client.cardkit.v1.card.batchUpdate({
      path: { card_id: cardId },
      data: {
        updates: operations,
        sequence: this.nextSequence(cardId),
        uuid: `${cardId}-b${Date.now().toString(36)}`,
      },
    });
  }

  /**
   * Enable or leave streaming mode on a card entity.
   * @param {string} cardId - card entity id.
   * @param {boolean} streaming - whether the card accepts streaming text updates.
   * @returns {Promise<void>}
   */
  async setCardStreaming(cardId, streaming) {
    const client = this.requireClient();
    await client.cardkit.v1.card.settings({
      path: { card_id: cardId },
      data: {
        settings: JSON.stringify({ config: { streaming_mode: streaming } }),
        sequence: this.nextSequence(cardId),
      },
    });
  }

  /**
   * Allocate the next strictly increasing sequence for one card entity.
   * @param {string} cardId - card entity id.
   * @returns {number} the sequence number.
   */
  nextSequence(cardId) {
    const next = (this.sequences.get(cardId) ?? 0) + CARD_SEQUENCE_STEP;
    this.sequences.set(cardId, next);
    return next;
  }

  /**
   * Download one message resource (image or file).
   *
   * Requires the `im:resource` scope, which is level 2 (approval required).
   * The caller treats any failure as "attachment unavailable" rather than
   * failing the turn.
   *
   * @param {string} fileKey - the resource key from the inbound message.
   * @param {'image'|'file'} type - resource kind.
   * @returns {Promise<Buffer>} the resource bytes.
   */
  async downloadResource(fileKey, type) {
    const client = this.requireClient();
    const response = type === 'image'
      ? await client.im.image.get({ path: { image_key: fileKey } })
      : await client.im.file.get({ path: { file_key: fileKey } });
    if (Buffer.isBuffer(response)) return response;
    if (Buffer.isBuffer(response?.data)) return response.data;
    if (typeof response?.writeFile === 'function' && typeof response.getReadableStream === 'function') {
      const chunks = [];
      for await (const chunk of response.getReadableStream()) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }
    if (response?.data instanceof Uint8Array) return Buffer.from(response.data);
    throw new Error('feishu: resource download returned no data');
  }

  /**
   * Read the SDK client, failing loudly when the plugin is not connected.
   * @returns {object} SDK client.
   */
  requireClient() {
    if (!this.client) throw new Error('feishu: not connected');
    return this.client;
  }
}

/**
 * Reduce one message read back from the API to the text a human would quote.
 *
 * This is a pure projection of the item shape `im.message.get` returns
 * (`{ msg_type, body: { content }, mentions }`) and never touches the network,
 * so the three message families the bridge cares about can be pinned by tests.
 *
 * Only the text is recovered. A quote is background for the current question,
 * not a second question, so attachments, timestamps and reaction details are
 * deliberately dropped: anything the model was not asked about is prompt budget
 * spent on nothing.
 *
 * @param {object} item - one message body from `im.message.get`.
 * @param {string} [botOpenId] - the bot's own open_id, so a quote of an @ of the
 *   bot loses the placeholder the same way a live message does.
 * @returns {string} best-effort plain text; '' when the message carries none.
 */
export function quotedTextFromMessage(item, botOpenId = '') {
  const type = String(item?.msg_type ?? item?.messageType ?? '');
  const content = item?.body?.content ?? item?.content ?? '';
  // A card is not `{ text }`, and Feishu's card JSON nests its text a level
  // deeper than rich text does, so it gets its own reader.
  if (type === 'interactive') return cardText(content);
  // Shape the read item as the inbound event `extractText` already knows, so
  // rich-text walking, whitespace cleanup and every type fallback stay in one
  // place instead of two implementations that can drift apart. The mention
  // list is emptied first: `dropMentionPlaceholders` has already removed the
  // `@_user_N` tokens, and passing them again would re-substitute them.
  return extractText({
    messageType: type,
    content: dropMentionPlaceholders(content),
    mentions: [],
    botOpenId,
  });
}

/**
 * Remove Feishu's mention placeholders from a quoted text body.
 *
 * A live message keeps "@李四" because that is whom the sender addressed. A
 * quote is different: the @ addressed people in the *original* exchange, not
 * the model now reading it, and leaving the raw `@_user_1` token would hand the
 * model a meaningless fragment. The names stay out too — the quote is background
 * for the current question, and a replayed @ reads like an instruction aimed at
 * somebody in this conversation.
 *
 * @param {unknown} content - JSON-encoded message body.
 * @returns {unknown} the body with placeholders replaced by a space.
 */
function dropMentionPlaceholders(content) {
  if (typeof content !== 'string' || !content.includes('@_user_')) return content;
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return content;
  }
  if (typeof parsed?.text !== 'string') return content;
  return JSON.stringify({ ...parsed, text: parsed.text.replace(/@_user_\d+/g, ' ') });
}

/**
 * Characters of a forwarded chat record kept, when the caller does not say.
 *
 * A merged forward is a whole conversation, not one message, so it gets a far
 * larger budget than a quote does. The cap still exists: one forwarded ticket
 * dump must not eat the turn's entire prompt.
 */
export const FORWARD_MAX_CHARS = 6000;

/** A forwarded record is bounded by lines as well; one record can carry hundreds. */
const FORWARD_MAX_LINES = 200;

/** How deep to expand a forward inside a forward before flattening it. */
const FORWARD_MAX_DEPTH = 3;

/**
 * Placeholder text for the message types a forwarded record can contain.
 *
 * A forwarded chat is mostly text, but one screenshot or sticker in the middle
 * is often exactly what the user is pointing at. Saying "图片" keeps its position
 * in the log instead of silently dropping the turn; the bytes are deliberately
 * not downloaded, because a forwarded record can reference resources from a
 * chat this app was never given.
 */
const FORWARD_TYPE_TEXT = new Map([
  ['image', '[图片]'],
  ['audio', '[语音]'],
  ['media', '[视频]'],
  ['sticker', '[表情]'],
  ['share_chat', '[群名片]'],
  ['share_user', '[个人名片]'],
  ['location', '[位置]'],
  ['video_chat', '[视频通话]'],
  ['todo', '[任务]'],
  ['calendar', '[日程]'],
  ['general_calendar', '[日程]'],
  ['hongbao', '[红包]'],
  ['cloud_file', '[云文档]'],
  ['merge_message', ''],
  ['system', ''],
]);

/**
 * Render one merged-forward message as the conversation it carries.
 *
 * Feishu keeps a forwarded record out of the message body entirely: the type is
 * merge_forward, the content is the literal string "Merged and Forwarded
 * Message", and the messages come back only from a message read, flattened into
 * one list where every descendant names its own upper_message_id. This walks
 * that list back into a log a person could read.
 *
 * The shape is stable but the order is not contractual, so children are sorted
 * by create_time — a forwarded exchange whose replies precede the message they
 * answer is worse than no context at all. An item with no readable body (a
 * recalled message, a system notice) is skipped rather than emitted as an empty
 * line, and a record with nothing readable at all renders as nothing, so the
 * caller can tell the user the truth instead of printing a bare header.
 *
 * @param {object[]} items - flat item list from the message read; the root first.
 * @param {{ botOpenId?: string, names?: Map<string, string>, maxChars?: number }} [options] - rendering options.
 * @returns {string} the rendered record, or '' when it carries no readable message.
 */
export function forwardedTextFromItems(items, { botOpenId = '', names = new Map(), maxChars = FORWARD_MAX_CHARS } = {}) {
  const list = Array.isArray(items) ? items : [];
  const root = list.find((item) => item && !item.upper_message_id) ?? list[0];
  if (!root) return '';

  const children = new Map();
  for (const item of list) {
    if (!item || item === root) continue;
    const parentId = String(item.upper_message_id ?? '');
    if (!parentId) continue;
    const bucket = children.get(parentId) ?? [];
    bucket.push(item);
    children.set(parentId, bucket);
  }
  for (const bucket of children.values()) {
    bucket.sort((left, right) => Number(left?.create_time ?? 0) - Number(right?.create_time ?? 0));
  }

  const count = Math.max(list.length - 1, 0);
  const lines = [];
  let used = 0;
  let shown = 0;
  let truncated = false;
  /**
   * Append one level of the record, then any forward nested inside it.
   * @param {string} parentId - container message id.
   * @param {number} depth - nesting depth of this level.
   * @returns {void}
   */
  const walk = (parentId, depth) => {
    for (const item of children.get(parentId) ?? []) {
      if (truncated) return;
      if (lines.length >= FORWARD_MAX_LINES) {
        truncated = true;
        return;
      }
      const body = forwardedItemBody(item, botOpenId);
      if (body) {
        const stamp = forwardedTime(item.create_time);
        const label = forwardedSenderName(item, names);
        const line = (stamp ? '[' + stamp + '] ' : '') + label + '：' + body;
        if (used + line.length > maxChars) {
          truncated = true;
          return;
        }
        lines.push(line);
        used += line.length + 1;
        shown += 1;
      }
      if (String(item.msg_type ?? '') === 'merge_forward' && depth < FORWARD_MAX_DEPTH) {
        walk(String(item.message_id ?? ''), depth + 1);
      }
    }
  };
  walk(String(root.message_id ?? ''), 1);

  if (lines.length === 0) return '';

  const parts = ['（用户转发的飞书聊天记录，共 ' + count + ' 条）', ...lines];
  if (truncated) parts.push('（已截断：共 ' + count + ' 条，仅显示前 ' + shown + ' 条）');
  return parts.join('\n');
}

/**
 * Reduce one message inside a forwarded record to the text a person would read.
 *
 * @param {object} item - one item from the message read.
 * @param {string} botOpenId - the bot's own open_id, for mention cleanup.
 * @returns {string} best-effort text; '' when the message carries none.
 */
function forwardedItemBody(item, botOpenId) {
  const type = String(item?.msg_type ?? '');
  if (type === 'text' || type === 'post') return quotedTextFromMessage(item, botOpenId);
  if (type === 'interactive') return cardText(item?.body?.content ?? '') || '[卡片]';
  if (type === 'file' || type === 'folder') {
    const name = String(parseMessageContent(item?.body?.content)?.file_name ?? '').trim();
    return name ? '[文件：' + name + ']' : '[文件]';
  }
  if (type === 'merge_forward') return '[转发的聊天记录]';
  const placeholder = FORWARD_TYPE_TEXT.get(type);
  if (placeholder !== undefined) return placeholder;
  return quotedTextFromMessage(item, botOpenId) || '[其他消息]';
}

/**
 * Decode one message body, tolerating the literal strings Feishu substitutes
 * for messages it will not hand over as data.
 *
 * @param {unknown} content - the body content as delivered.
 * @returns {object|null} the parsed body, or null when it is not an object.
 */
function parseMessageContent(content) {
  if (content && typeof content === 'object' && !Array.isArray(content)) return content;
  try {
    const parsed = JSON.parse(String(content ?? ''));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Label one sender inside a forwarded record.
 *
 * The read API returns an id only. When the contact scope resolves a display
 * name the log reads like Feishu shows it; otherwise the open_id is used as the
 * label — never a guess, because two colleagues wrongly merged into one name is
 * exactly the kind of error a chat log is consulted to avoid.
 *
 * @param {object} item - one item from the message read.
 * @param {Map<string, string>} names - resolved display names by sender id.
 * @returns {string} the label.
 */
function forwardedSenderName(item, names) {
  const sender = item?.sender ?? {};
  const id = String(sender.id ?? sender.open_id ?? '');
  const resolved = names?.get?.(id) ?? '';
  if (resolved) return resolved;
  if (String(sender.sender_type ?? '') === 'app' || id.startsWith('cli_')) return '机器人';
  return id || '未知发送者';
}

/**
 * Format one forwarded message's timestamp as MM-DD HH:mm.
 *
 * Local time on purpose: a chat log is read next to the Feishu window that
 * produced it, and a UTC stamp would disagree with every quote in the room.
 *
 * @param {unknown} createTime - Feishu's millisecond timestamp.
 * @returns {string} the stamp, or '' when it is unusable.
 */
function forwardedTime(createTime) {
  const ms = Number(createTime ?? 0);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, '0');
  return pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}


/**
 * The sentence Feishu substitutes for a card it will not hand over as data.
 *
 * Reading an `interactive` message in the default `user_card_content` mode does
 * not return the card: it returns a *rendered preview* whose only text is this
 * sentence. It says nothing about the card, so it must never reach the model as
 * if it were the quoted content.
 */
const CARD_CONTENT_PLACEHOLDER = /^请升级至最新版本客户端/;

/** Card element tags that carry human-readable text. */
const CARD_TEXT_TAGS = new Set(['text', 'plain_text', 'markdown', 'lark_md', 'heading', 'code_block', 'code_span', 'note', 'div']);

/**
 * Card element tags that start their own line.
 *
 * The distinction matters more than it looks: inside one `markdown` block the
 * children are inline `plain_text` runs that belong to the same sentence, while
 * a list item, a table cell or a second `markdown` block is a new paragraph.
 * Treating every text node as a line splits "我是 周启智的神奇助手" into two
 * lines of a quoted introduction; treating none as one glues unrelated cells
 * together.
 */
const CARD_BLOCK_TAGS = new Set([
  'markdown', 'lark_md', 'div', 'heading', 'note', 'code_block', 'blockquote',
  'list', 'ul', 'ol', 'li', 'table', 'row', 'column', 'column_set',
  'card', 'body', 'header', 'footer', 'grid', 'form', 'document',
]);

/** Deeper than any real card; stops a malformed body from recursing forever. */
const CARD_MAX_DEPTH = 40;

/** A card of thousands of tiny elements is not worth the prompt budget. */
const CARD_MAX_LINES = 200;

/**
 * Join a card's title and text elements into plain text.
 *
 * One message type covers three quite different bodies, and every one of them
 * turns up as a quote:
 *
 * - the legacy `{ title, elements: [[{ tag: 'text', text }]] }` card;
 * - the authored 2.0 card `{ header: { title: { content } }, body: { elements } }`
 *   whose text nodes carry `content` (`markdown`, `plain_text`, `heading`);
 * - the CardKit document that `raw_card_content` returns, wrapped as
 *   `{ json_card: "<escaped document>" }` and built from
 *   `{ tag, property: { content } }` nodes — the shape this bridge's own
 *   progress cards come back as.
 *
 * Walking all three is the point: a quoted card is usually a shared ticket or
 * somebody's answer, the one place the quote carries the subject being asked
 * about. Unknown nodes are skipped rather than stringified, because dumping the
 * raw JSON would bury that subject.
 *
 * @param {unknown} content - JSON string (or already-parsed object) of a card, optionally inside the `raw_card_content` wrapper.
 * @returns {string} title and text, one per line; '' when unreadable.
 */
function cardText(content) {
  const card = parseCard(content);
  if (!card) return '';
  const builder = createCardTextBuilder();
  const title = cardTitle(card);
  if (title) {
    builder.append(title);
    builder.flush();
  }
  walkCardText(cardBodyElements(card), builder, 0);
  builder.flush();
  return [...new Set(builder.lines)].join('\n');
}

/**
 * Parse a card message body down to the card document itself.
 *
 * `raw_card_content` double-encodes: the item body holds
 * `{ "json_card": "…" }` where the value is *another* JSON string. The loop
 * unwraps that at most twice so a malformed or oddly wrapped body cannot spin,
 * and it tolerates an already-parsed object because the live event path parses
 * the content before it gets here.
 *
 * @param {unknown} content - body content as delivered.
 * @returns {object|null} the card document, or null when it is not an object.
 */
function parseCard(content) {
  let value = content;
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
      continue;
    }
    if (typeof value?.json_card === 'string') {
      value = value.json_card;
      continue;
    }
    break;
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

/**
 * Find the card's title.
 *
 * Again three shapes: a top-level `title`, `header.title` (legacy and authored
 * 2.0), and the CardKit document's `header.property.title.property.content`.
 * `config.summary.content` is the last resort — CardKit copies the header
 * title there for the message list, and that is exactly the string a person saw
 * as the card's subject.
 *
 * @param {object} card - parsed card document.
 * @returns {string} the title, or '' when the card has none.
 */
function cardTitle(card) {
  const candidates = [
    card.title,
    card.header?.title?.content,
    card.header?.title,
    card.header?.property?.title?.property?.content,
    card.header?.property?.title?.content,
    card.config?.summary?.content,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

/**
 * The element arrays to walk, for each of the three card shapes.
 *
 * @param {object} card - parsed card document.
 * @returns {unknown[]} arrays of top-level elements.
 */
function cardBodyElements(card) {
  return [card.body?.property?.elements, card.body?.elements, card.elements].filter((value) => Array.isArray(value));
}

/**
 * Collect the text nodes under one card element tree.
 *
 * Recursion is generic (every object value) on purpose: rows, columns, tables
 * and lists nest their cells one or two levels down under keys that differ
 * between card versions, and enumerating them here would silently lose a
 * table's contents — which is precisely what a shared ticket card is.
 *
 * @param {unknown} node - element or array of elements.
 * @param {ReturnType<typeof createCardTextBuilder>} builder - line buffer receiving the text.
 * @param {number} depth - current nesting depth.
 * @returns {void}
 */
function walkCardText(node, builder, depth) {
  if (builder.full() || depth > CARD_MAX_DEPTH) return;
  if (Array.isArray(node)) {
    for (const child of node) {
      // A nested array is one row of a legacy card, and each row is a line.
      const row = Array.isArray(child);
      if (row) builder.flush();
      walkCardText(child, builder, depth + 1);
      if (row) builder.flush();
    }
    return;
  }
  if (!node || typeof node !== 'object') return;
  const tag = typeof node.tag === 'string' ? node.tag : '';
  if (tag === 'br') {
    builder.flush();
    return;
  }
  // An untagged node holding `elements` is one item of a list: a block, like
  // its tagged counterparts.
  const block = CARD_BLOCK_TAGS.has(tag) || (tag === '' && Array.isArray(node.elements));
  if (block) builder.flush();
  // Legacy text elements carry `text`; 2.0 cards carry `content`; the CardKit
  // document puts the same string one level down in `property.content`.
  if (CARD_TEXT_TAGS.has(tag)) {
    builder.append(node.content);
    builder.append(node.property?.content);
  }
  builder.append(node.text);
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') walkCardText(value, builder, depth + 1);
  }
  if (block) builder.flush();
}

/**
 * A line buffer for card text.
 *
 * Inline nodes append to the current line; a block boundary or a `br` closes
 * it. Whitespace is collapsed at close time so that the trailing space of one
 * inline run and the leading space of the next do not become a visible gap,
 * while a space *inside* a sentence survives. The Feishu placeholder is dropped
 * here rather than downstream: it is not a degraded version of the card's text,
 * it is a different sentence entirely, and handing it to the model reads as if
 * the user had quoted that sentence.
 *
 * @returns {{ lines: string[], append: (value: unknown) => void, flush: () => void, full: () => boolean }} the buffer.
 */
function createCardTextBuilder() {
  const lines = [];
  let current = '';
  const flush = () => {
    const text = current.replace(/[ \t]+/g, ' ').trim();
    if (text) lines.push(text);
    current = '';
  };
  const append = (value) => {
    if (typeof value !== 'string' || value === '' || lines.length >= CARD_MAX_LINES) return;
    const pieces = value.split('\n');
    for (const [index, piece] of pieces.entries()) {
      if (index > 0) flush();
      if (!piece || CARD_CONTENT_PLACEHOLDER.test(piece.trim())) continue;
      current += piece;
    }
  };
  return { lines, append, flush, full: () => lines.length >= CARD_MAX_LINES };
}

/**
 * Feishu codes that mean "this app may not read contacts", as opposed to a
 * transient failure.
 *
 * 41050 is the contact API's "no user authority" — the answer a tenant without
 * `contact:user.base:readonly` gives; 99991672 is the generic scope denial the
 * open platform uses for the same situation.
 */
const CONTACT_DENIED_CODES = new Set([41050, 99991672]);

/**
 * Whether one contact lookup failed because the app lacks the scope.
 *
 * @param {unknown} error - rejection from the SDK.
 * @returns {boolean} whether the tenant denied the lookup rather than failing transiently.
 */
function contactDenied(error) {
  const envelope = error?.response?.data ?? error?.data ?? error;
  return CONTACT_DENIED_CODES.has(Number(envelope?.code ?? 0));
}

/**
 * Turn a non-zero Feishu response envelope into an Error.
 *
 * The SDK rejects with an AxiosError whose `response.data` carries the
 * envelope; our own response checks have no AxiosError, so the raw envelope is
 * attached as `data` instead. `feishuErrorDetails` reads both shapes, which
 * keeps the Feishu code, message and log id available for the Settings page.
 *
 * @param {{ code?: number, msg?: string }|undefined} response - raw API envelope.
 * @param {string} operation - API name used in the fallback message.
 * @returns {Error & { data: object|undefined }} error carrying the envelope.
 */
function responseError(response, operation) {
  const code = response?.code ?? 'unknown';
  const detail = String(response?.msg ?? '').trim();
  const error = new Error(`feishu: ${operation} failed (code=${code})${detail ? `: ${detail}` : ''}`);
  error.data = response;
  return error;
}

/**
 * Extract the downloadable resources one message carries.
 *
 * The event body carries keys, not bytes; a `post` message can mix text and
 * media, so both the plain fields and the rich-text segments are walked.
 *
 * @param {object} message - raw message body.
 * @returns {Array<{ type: 'image'|'file', fileKey: string, fileName?: string }>} resource descriptors.
 */
export function extractResources(message) {
  const resources = [];
  let parsed;
  try {
    parsed = JSON.parse(message?.content ?? '{}');
  } catch {
    return resources;
  }
  const type = String(message?.message_type ?? '');
  if (type === 'image' && parsed?.image_key) {
    resources.push({ type: 'image', fileKey: String(parsed.image_key) });
    return resources;
  }
  if (type === 'file' && parsed?.file_key) {
    resources.push({ type: 'file', fileKey: String(parsed.file_key), fileName: String(parsed.file_name ?? '') });
    return resources;
  }
  if (type === 'audio' && parsed?.file_key) {
    resources.push({ type: 'file', fileKey: String(parsed.file_key), fileName: `audio-${parsed.duration ?? 0}.opus` });
    return resources;
  }
  if (type === 'media' && parsed?.file_key) {
    resources.push({ type: 'file', fileKey: String(parsed.file_key), fileName: String(parsed.file_name ?? 'media.mp4') });
    return resources;
  }
  if (type === 'post') {
    const bodies = postBodies(parsed);
    for (const body of bodies) {
      for (const row of body.content) {
        if (!Array.isArray(row)) continue;
        for (const seg of row) {
          if (seg?.tag === 'img' && seg.image_key) resources.push({ type: 'image', fileKey: String(seg.image_key) });
          if (seg?.tag === 'media' && seg.file_key) {
            resources.push({ type: 'file', fileKey: String(seg.file_key), fileName: String(seg.file_name ?? 'media') });
          }
        }
      }
      if (resources.length > 0) break;
    }
  }
  return resources;
}

/**
 * List the rich-text bodies a `post` message may carry.
 *
 * Feishu uses two different envelopes for the same message depending on how it
 * arrives: the event and the message read API deliver a **flat** body
 * (`{ title, content }`), while the historically documented shape wraps each
 * locale in its own object (`{ zh_cn: { title, content }, en_us: … }`). Reading
 * only the wrapped form silently produced an empty string for every real
 * rich-text message — a lost request, not a degraded one — so both are accepted
 * and the flat body is tried first.
 *
 * @param {object} parsed - the JSON-decoded message content.
 * @returns {Array<{ title?: string, content?: unknown }>} bodies that carry content.
 */
function postBodies(parsed) {
  if (!parsed || typeof parsed !== 'object') return [];
  const bodies = [];
  // Flat form: the body itself has the rows.
  if (Array.isArray(parsed.content)) bodies.push(parsed);
  // Wrapped form: one body per locale, in preference order.
  for (const locale of ['zh_cn', 'en_us', 'ja_jp']) {
    const candidate = parsed[locale];
    if (candidate && typeof candidate === 'object' && Array.isArray(candidate.content)) bodies.push(candidate);
  }
  // Any other locale key, in declaration order.
  for (const value of Object.values(parsed)) {
    if (value && typeof value === 'object' && Array.isArray(value.content) && !bodies.includes(value)) bodies.push(value);
  }
  return bodies;
}

/**
 * Extract human text from one Feishu message.
 *
 * @param {object} event - normalized inbound event.
 * @returns {string} plain text with mention placeholders resolved.
 */
export function extractText(event) {
  const type = event.messageType;
  let parsed;
  try {
    parsed = JSON.parse(event.content ?? '{}');
  } catch {
    // Feishu substitutes an English sentence where the body should be for the
    // messages it will not hand over as data ("Merged and Forwarded Message", a
    // recall notice). That sentence is not the message; returning it would hand
    // the model a placeholder as if the user had typed it.
    return type === 'merge_forward' || type === 'merge_message' ? '' : String(event.content ?? '');
  }
  switch (type) {
    case 'text': {
      let text = typeof parsed?.text === 'string' ? parsed.text : '';
      // Feishu encodes mentions as `@_user_1` placeholders inside the text.
      // Only the bot's own mention is dropped: the others are real users the
      // sender addressed, and deleting them would change the request.
      for (const mention of event.mentions ?? []) {
        if (!mention?.key) continue;
        const replacement = isBotMentionKey(event, mention.key) ? ' ' : `@${mention.name ?? ''}`;
        text = text.split(mention.key).join(replacement);
      }
      return text.replace(/[ \t]{2,}/g, ' ').trim();
    }
    case 'post': {
      const [body] = postBodies(parsed);
      const lines = Array.isArray(body?.content) ? body.content : [];
      const text = lines
        .map((row) => (Array.isArray(row) ? row.map((seg) => segmentText(seg, event)).join('') : ''))
        .join('\n')
        .trim();
      // A rich-text message may put its subject in the title instead of a row.
      const title = String(body?.title ?? '').trim();
      return [title, text].filter(Boolean).join('\n');
    }
    case 'image':
      return '';
    case 'file':
      return '';
    case 'interactive':
      // A card that @-ed the bot has no `text` field: its words live in the card
      // document, so it needs the same reader a quoted card does. Without this
      // the request reached the agent as an empty message with a context block.
      return cardText(parsed);
    case 'merge_forward':
    case 'merge_message':
      // The record is only readable through a message read, which the inbound
      // handler does; as a body it carries no text at all.
      return '';
    default:
      return typeof parsed?.text === 'string' ? parsed.text : '';
  }
}

/**
 * Render one rich-text segment.
 *
 * An `at` segment naming the bot is rendered as nothing: the agent receives the
 * bare request. Every other mention is kept, because it addresses a real user
 * and removing it would silently change what was asked.
 *
 * @param {object} seg - post segment.
 * @param {object} event - inbound event carrying the mention list.
 * @returns {string} plain text.
 */
function segmentText(seg, event) {
  if (!seg || typeof seg !== 'object') return '';
  switch (seg.tag) {
    case 'text':
      return String(seg.text ?? '');
    case 'a':
      return seg.href ? `${seg.text ?? ''} (${seg.href})` : String(seg.text ?? '');
    case 'at':
      if (isBotMentionKey(event, seg.user_id)) return ' ';
      return `@${seg.user_name ?? seg.name ?? ''}`;
    case 'code_block':
      return String(seg.text ?? '');
    default:
      return String(seg.text ?? '');
  }
}

/**
 * Decide whether a mention placeholder belongs to the bot.
 *
 * Text messages reference mentions by the `@_user_N` key; rich-text segments
 * carry the same key in `user_id`. Names are never compared: they are
 * display-only and change whenever someone renames a user or the bot.
 *
 * @param {object} event - inbound event.
 * @param {string} key - mention placeholder key.
 * @returns {boolean} whether the placeholder is the bot's own mention.
 */
function isBotMentionKey(event, key) {
  if (!key) return false;
  const mention = (event?.mentions ?? []).find((entry) => entry?.key === key);
  return mentionNamesBot(mention, event?.botOpenId);
}

/**
 * Compare one mention's identifiers with the bot's own open_id.
 *
 * The mention id may arrive as `{ open_id, user_id, union_id }` or, in a few
 * SDK paths, as a bare string, so both shapes are accepted. Names are never
 * consulted: they are display-only.
 *
 * @param {object} mention - one entry of `message.mentions`.
 * @param {string} botOpenId - the bot's resolved open_id.
 * @returns {boolean} whether the mention is the bot itself.
 */
function mentionNamesBot(mention, botOpenId) {
  const id = String(botOpenId ?? '');
  if (!id) return false;
  const mentionId = mention?.id ?? {};
  const candidates = [
    mentionId.open_id,
    mentionId.user_id,
    mentionId.union_id,
    typeof mentionId === 'string' ? mentionId : '',
  ];
  return candidates.some((value) => typeof value === 'string' && value !== '' && value === id);
}
