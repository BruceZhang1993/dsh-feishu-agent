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
   */
  constructor({ appId, appSecret, domain = 'feishu', logLevel = 'warn', log, sdk } = {}) {
    this.appId = appId;
    this.appSecret = appSecret;
    this.domain = domain;
    this.logLevel = logLevel;
    this.log = log ?? (() => {});
    this.sdk = sdk ?? null;

    /** @type {object|null} */
    this.client = null;
    /** @type {object|null} */
    this.wsClient = null;
    /** @type {object|null} */
    this.dispatcher = null;
    /** @type {{ connected: boolean, detail: string, lastEventAt: number|null }} */
    this.status = { connected: false, detail: 'starting', lastEventAt: null };
    /** Bot identity, resolved lazily from the first inbound event or /bot info. */
    this.botOpenId = '';
    this.botName = '';
    /** Per-card CardKit sequence counters (Feishu requires strictly increasing). */
    this.sequences = new Map();
    /** chatId → `p2p` | `group` | `topic`, learned once per chat. */
    this.chatModes = new Map();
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
   * Open the long connection.
   * @returns {Promise<void>} resolves once the socket is ready, rejects on a fatal start failure.
   */
  async connect() {
    if (this.disposed) return;
    if (!this.sdk) {
      this.sdk = await loadLarkSdk();
    }
    const sdk = this.sdk;
    const sdkLogLevel = sdk.LoggerLevel?.[this.logLevel] ?? sdk.LoggerLevel?.warn;

    this.client = new sdk.Client({
      appId: this.appId,
      appSecret: this.appSecret,
      domain: this.resolveDomain(),
      loggerLevel: sdkLogLevel,
    });

    this.dispatcher = new sdk.EventDispatcher({ loggerLevel: sdkLogLevel });

    this.dispatcher.register({
      'im.message.receive_v1': (data) => this.handleMessageEvent(data),
      'card.action.trigger': (data) => this.handleCardActionEvent(data),
    });

    await new Promise((resolve, reject) => {
      let settled = false;
      this.wsClient = new sdk.WSClient({
        appId: this.appId,
        appSecret: this.appSecret,
        domain: this.resolveDomain(),
        loggerLevel: sdkLogLevel,
        autoReconnect: true,
        onReady: () => {
          if (this.disposed) return;
          this.status = { connected: true, detail: 'long connection ready', lastEventAt: this.status.lastEventAt };
          this.log('info', 'feishu: long connection ready');
          if (!settled) {
            settled = true;
            resolve();
          }
        },
        onError: (error) => {
          if (this.disposed) return;
          this.status = { connected: false, detail: `ws error: ${error?.message ?? String(error)}`, lastEventAt: this.status.lastEventAt };
          this.log('error', `feishu: ${error?.message ?? String(error)}`);
          if (!settled) {
            settled = true;
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        },
        onReconnecting: () => {
          if (this.disposed) return;
          this.status = { ...this.status, connected: false, detail: 'reconnecting' };
          this.log('warn', 'feishu: reconnecting');
        },
        onReconnected: () => {
          if (this.disposed) return;
          this.status = { ...this.status, connected: true, detail: 'long connection ready' };
          this.log('info', 'feishu: reconnected');
        },
      });

      Promise.resolve(this.wsClient.start({ eventDispatcher: this.dispatcher })).catch((error) => {
        if (this.disposed) return;
        this.status = { connected: false, detail: `start failed: ${error?.message ?? String(error)}`, lastEventAt: this.status.lastEventAt };
        this.log('error', `feishu: start failed: ${error?.message ?? String(error)}`);
        if (!settled) {
          settled = true;
          reject(error instanceof Error ? error : new Error(String(error)));
        }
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

  /** Close the socket and drop state. */
  async dispose() {
    this.disposed = true;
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
    this.status = { connected: false, detail: 'disposed', lastEventAt: null };
  }

  // ── inbound ───────────────────────────────────────────────────────────────

  /**
   * Normalize one `im.message.receive_v1` payload and hand it to the message handler.
   * @param {object} data - raw event body.
   */
  handleMessageEvent(data) {
    const message = data?.message;
    if (!message) return;
    this.status = { ...this.status, lastEventAt: Date.now() };
    const sender = data?.sender ?? {};
    if (sender.sender_type === 'bot' || sender.sender_type === 'app') return;

    const senderOpenId = sender.sender_id?.open_id ?? sender.sender_id?.user_id ?? '';
    if (this.botOpenId && senderOpenId === this.botOpenId) return;

    const mentions = Array.isArray(message.mentions) ? message.mentions : [];
    const mentionedBot = this.botOpenId
      ? mentions.some((m) => (m?.id?.open_id ?? m?.id?.user_id) === this.botOpenId)
      : mentions.length > 0;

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
      resources: extractResources(message),
      raw: data,
    };
    event.text = extractText(event);
    this.log('debug', `feishu: inbound ${event.chatType} ${event.messageId} type=${event.messageType} mentionedBot=${mentionedBot}`);
    this.handlers.get('message')?.(event);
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
    const bodies = [parsed?.zh_cn, parsed?.en_us, parsed?.ja_jp, ...Object.values(parsed ?? {})].filter(
      (body) => body && typeof body === 'object' && Array.isArray(body.content),
    );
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
    return String(event.content ?? '');
  }
  switch (type) {
    case 'text': {
      let text = typeof parsed?.text === 'string' ? parsed.text : '';
      // Feishu encodes mentions as `@_user_1` placeholders inside the text.
      for (const mention of event.mentions ?? []) {
        if (!mention?.key) continue;
        text = text.split(mention.key).join(`@${mention.name ?? ''}`);
      }
      return stripBotMention(text, event);
    }
    case 'post': {
      const body = parsed?.zh_cn ?? parsed?.en_us ?? Object.values(parsed ?? {})[0] ?? {};
      const lines = Array.isArray(body?.content) ? body.content : [];
      return lines
        .map((row) => (Array.isArray(row) ? row.map((seg) => segmentText(seg)).join('') : ''))
        .join('\n')
        .trim();
    }
    case 'image':
      return '';
    case 'file':
      return '';
    default:
      return typeof parsed?.text === 'string' ? parsed.text : '';
  }
}

/**
 * Render one rich-text segment.
 * @param {object} seg - post segment.
 * @returns {string} plain text.
 */
function segmentText(seg) {
  if (!seg || typeof seg !== 'object') return '';
  switch (seg.tag) {
    case 'text':
      return String(seg.text ?? '');
    case 'a':
      return seg.href ? `${seg.text ?? ''} (${seg.href})` : String(seg.text ?? '');
    case 'at':
      return `@${seg.user_name ?? seg.name ?? ''}`;
    case 'code_block':
      return String(seg.text ?? '');
    default:
      return String(seg.text ?? '');
  }
}

/**
 * Remove the bot's own mention text so the agent sees the bare request.
 * @param {string} text - text with resolved mentions.
 * @param {object} event - inbound event carrying the mention list.
 * @returns {string} trimmed text.
 */
function stripBotMention(text, event) {
  let out = text;
  for (const mention of event.mentions ?? []) {
    const name = mention?.name;
    if (!name) continue;
    out = out.split(`@${name}`).join(' ');
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}
