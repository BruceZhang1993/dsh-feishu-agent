/**
 * Pure projections of Feishu message bodies.
 *
 * Transport lives in `lib/lark`: the official connector owns `lark-cli`, the
 * account and the app's event bus, and this plugin drives that executable for
 * both directions. What is left here is the part that has nothing to do with a
 * connection — turning a Feishu message document into the text a person would
 * read, and pulling the resource keys out of a body so attachments can be
 * found.
 *
 * Everything in this module is a pure function of its arguments: no network, no
 * client, no configuration. That is why the shapes it decodes can be pinned by
 * tests against real payloads, and why the same code serves a live event, a
 * quoted message and a forwarded record.
 *
 * Scope budget still applies and is documented in `lib/permissions.js`: the
 * bridge is designed for level-1 scopes only, so `im:resource` is optional and
 * attachment handling degrades with a clear notice rather than failing a turn.
 *
 * @module dsh-feishu-agent/feishu
 */

/** Characters of a forwarded chat record kept, when the caller does not say. */
export const FORWARD_MAX_CHARS = 6000;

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