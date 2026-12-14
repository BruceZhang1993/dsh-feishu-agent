/**
 * Conversation keying, access control and durable session bindings.
 *
 * A "conversation" is the unit that owns one DSH session:
 *  - private chat → the sender's open_id (one user, one conversation);
 *  - group chat   → the topic (`thread_id`) when the message is inside one,
 *                   otherwise the triggering root message. A fresh @ in a
 *                   group therefore starts a fresh conversation, and replies
 *                   inside the resulting topic continue it.
 *
 * `GET /im/v1/chat/get` reports `chat_mode`; `topic` groups are the ones where
 * `reply_in_thread` creates a real topic. Ordinary groups cannot thread, so the
 * caller falls back to quoting the original message.
 *
 * @module dsh-feishu-agent/session/registry
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** File name of the binding store under the plugin directory. */
const STORE_FILE = 'sessions.json';

/**
 * Build the conversation key for one inbound message.
 *
 * @param {{ chatType: 'p2p'|'group', chatId: string, senderOpenId: string, threadId?: string, rootId?: string, messageId?: string }} event - normalized inbound event.
 * @returns {{ key: string, kind: 'p2p'|'thread'|'root', chatId: string, threadId: string, ownerOpenId: string }} conversation identity.
 */
export function conversationKeyFor(event) {
  const chatId = String(event.chatId ?? '');
  if (event.chatType === 'p2p') {
    return {
      key: `p2p:${event.senderOpenId}`,
      kind: 'p2p',
      chatId,
      threadId: '',
      ownerOpenId: String(event.senderOpenId ?? ''),
    };
  }
  const threadId = String(event.threadId ?? '');
  if (threadId) {
    return { key: `thread:${threadId}`, kind: 'thread', chatId, threadId, ownerOpenId: String(event.senderOpenId ?? '') };
  }
  // A message replying inside a topic carries root_id but no thread_id only for
  // ordinary groups; there the root message is the conversation anchor.
  const anchor = String(event.rootId ?? '') || String(event.messageId ?? '');
  return { key: `root:${chatId}:${anchor}`, kind: 'root', chatId, threadId: '', ownerOpenId: String(event.senderOpenId ?? '') };
}

/**
 * Decide whether one sender may use the bot.
 *
 * Both lists are requirements, not alternatives. A group being listed says the
 * bot may answer there; it does not vouch for everyone in the room, because a
 * single @ comes from one person. So a listed group still needs the *sender* in
 * `allowUsers`, and a listed user still needs the group in `allowChats` —
 * otherwise either list alone would hand the bot to people it excludes.
 *
 * @param {{ mode: string, allowUsers?: string[], allowChats?: string[] }} access - live access config values.
 * @param {{ senderOpenId: string, chatId: string, chatType: string }} event - inbound event.
 * @returns {{ allowed: boolean, reason: string }} the verdict; `reason` names the list that refused.
 */
export function checkAccess(access, event) {
  const mode = access?.mode ?? 'open';
  if (mode === 'open') return { allowed: true, reason: '' };

  const users = new Set((access.allowUsers ?? []).map(normalizeUserKey));
  const chats = new Set((access.allowChats ?? []).map(normalizeChatKey));

  if (event.chatType === 'group') {
    if (!chats.has(String(event.chatId))) return { allowed: false, reason: 'chat-not-allowlisted' };
    if (!users.has(String(event.senderOpenId))) return { allowed: false, reason: 'sender-not-allowlisted' };
    return { allowed: true, reason: '' };
  }
  if (users.has(String(event.senderOpenId))) return { allowed: true, reason: '' };
  return { allowed: false, reason: 'not-allowlisted' };
}

/**
 * Normalize an allowlist user entry to a bare open_id.
 * @param {string} entry - configured entry.
 * @returns {string} open_id.
 */
function normalizeUserKey(entry) {
  const value = String(entry ?? '').trim();
  return value.startsWith('feishu:') ? value.slice('feishu:'.length) : value;
}

/**
 * Normalize an allowlist chat entry to a bare chat_id.
 * @param {string} entry - configured entry.
 * @returns {string} chat_id.
 */
function normalizeChatKey(entry) {
  const value = String(entry ?? '').trim();
  if (value.startsWith('feishu:chat:')) return value.slice('feishu:chat:'.length);
  if (value.startsWith('feishu:')) return value.slice('feishu:'.length);
  return value;
}

/**
 * A durable binding between one conversation key and one DSH session.
 * @typedef {object} Binding
 * @property {string} key - conversation key.
 * @property {string} sessionId - DSH session id.
 * @property {'p2p'|'thread'|'root'} kind - conversation kind.
 * @property {string} chatId - Feishu chat id.
 * @property {string} threadId - Feishu thread id when the conversation is a topic.
 * @property {string} ownerOpenId - the user who started the conversation.
 * @property {string} workspace - working directory.
 * @property {string} provider - model provider.
 * @property {string} model - model id.
 * @property {string} reasoningEffort - thinking effort.
 * @property {string} agentPreset - agent preset id.
 * @property {boolean} verbose - whether the detail panels are shown for this conversation.
 * @property {number} lastActiveAt - epoch ms of the last activity.
 * @property {number} createdAt - epoch ms of creation.
 * @property {number} turnCount - turns started in this conversation.
 */

/**
 * Durable store of conversation bindings.
 *
 * Writes are atomic (temp file + rename) and serialized, so a crash can lose at
 * most the last write rather than corrupting the map. The store deliberately
 * keeps no DSH state: a resumed session is reconstructed from the DSH session
 * log by its id alone.
 */
export class SessionRegistry {
  /**
   * @param {object} options - storage options.
   * @param {string} options.directory - plugin data directory.
   * @param {(message: string) => void} [options.warn] - diagnostic sink.
   */
  constructor({ directory, warn }) {
    this.directory = directory;
    this.file = join(directory, STORE_FILE);
    this.warn = warn ?? (() => {});
    /** @type {Map<string, Binding>} */
    this.bindings = new Map();
    this.writeChain = Promise.resolve();
  }

  /** Load the store, tolerating a missing or corrupt file. */
  async load() {
    try {
      const raw = await readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      const entries = Array.isArray(parsed?.bindings) ? parsed.bindings : [];
      for (const entry of entries) {
        if (typeof entry?.key === 'string' && typeof entry?.sessionId === 'string') {
          this.bindings.set(entry.key, sanitize(entry));
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.warn(`feishu-agent: session store unreadable (${error?.message ?? error}); starting empty`);
      }
    }
  }

  /**
   * Read one binding.
   * @param {string} key - conversation key.
   * @returns {Binding|undefined} the binding.
   */
  get(key) {
    return this.bindings.get(key);
  }

  /**
   * List every binding.
   * @returns {Binding[]} all bindings.
   */
  list() {
    return [...this.bindings.values()];
  }

  /**
   * Number of live bindings.
   * @returns {number} count.
   */
  get size() {
    return this.bindings.size;
  }

  /**
   * Insert or replace a binding.
   * @param {Binding} binding - complete binding.
   * @returns {Binding} the stored binding.
   */
  set(binding) {
    const stored = sanitize(binding);
    this.bindings.set(stored.key, stored);
    void this.save();
    return stored;
  }

  /**
   * Remove one binding.
   * @param {string} key - conversation key.
   * @returns {Binding|undefined} the removed binding.
   */
  delete(key) {
    const existing = this.bindings.get(key);
    if (!existing) return undefined;
    this.bindings.delete(key);
    void this.save();
    return existing;
  }

  /**
   * Update one binding in place.
   * @param {string} key - conversation key.
   * @param {Partial<Binding>} patch - fields to change.
   * @returns {Binding|undefined} the updated binding.
   */
  update(key, patch) {
    const existing = this.bindings.get(key);
    if (!existing) return undefined;
    const next = sanitize({ ...existing, ...patch, key });
    this.bindings.set(key, next);
    void this.save();
    return next;
  }

  /**
   * Drop bindings idle past the limit.
   * @param {number} idleTimeoutMin - idle minutes; 0 disables the sweep.
   * @param {number} [now] - reference time.
   * @returns {Binding[]} the dropped bindings (callers dispose their agents).
   */
  sweep(idleTimeoutMin, now = Date.now()) {
    const dropped = this.idleBindings(idleTimeoutMin, now);
    for (const binding of dropped) this.bindings.delete(binding.key);
    if (dropped.length > 0) void this.save();
    return dropped;
  }

  /**
   * List bindings idle past the limit without forgetting them.
   *
   * A binding is the only record that a Feishu conversation owns a DSH
   * session. Dropping it silently loses that link: the next message in the same
   * chat starts a brand new session, and the old one is orphaned in the UI. So
   * reclaiming resources reads this list and frees the agent, keeping the
   * mapping; only an explicit `/new` replaces it.
   *
   * @param {number} idleTimeoutMin - idle minutes; 0 disables the sweep.
   * @param {number} [now] - reference time.
   * @returns {Binding[]} the idle bindings.
   */
  idleBindings(idleTimeoutMin, now = Date.now()) {
    if (!Number.isFinite(idleTimeoutMin) || idleTimeoutMin <= 0) return [];
    const limit = idleTimeoutMin * 60_000;
    const idle = [];
    for (const binding of this.bindings.values()) {
      if (now - binding.lastActiveAt > limit) idle.push(binding);
    }
    return idle;
  }

  /**
   * Evict the least recently active binding, freeing a slot.
   * @param {string} [exceptKey] - a key to keep.
   * @returns {Binding|undefined} the evicted binding.
   */
  evictOldest(exceptKey) {
    let oldest;
    for (const binding of this.bindings.values()) {
      if (binding.key === exceptKey) continue;
      if (!oldest || binding.lastActiveAt < oldest.lastActiveAt) oldest = binding;
    }
    if (!oldest) return undefined;
    this.bindings.delete(oldest.key);
    void this.save();
    return oldest;
  }

  /** Persist atomically; concurrent callers serialize on one chain. */
  save() {
    const snapshot = JSON.stringify({ version: 1, bindings: [...this.bindings.values()] }, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      try {
        await mkdir(dirname(this.file), { recursive: true });
        const temporary = `${this.file}.${process.pid}.tmp`;
        await writeFile(temporary, snapshot, 'utf8');
        await rename(temporary, this.file);
      } catch (error) {
        this.warn(`feishu-agent: cannot persist session store (${error?.message ?? error})`);
      }
    });
    return this.writeChain;
  }

  /** Await every queued write (shutdown and tests). */
  async flush() {
    await this.writeChain;
  }
}

/**
 * Coerce one stored record into a complete binding.
 * @param {Partial<Binding>} entry - stored or partial record.
 * @returns {Binding} complete binding.
 */
function sanitize(entry) {
  return {
    key: String(entry.key ?? ''),
    sessionId: String(entry.sessionId ?? ''),
    kind: entry.kind === 'thread' || entry.kind === 'root' ? entry.kind : 'p2p',
    chatId: String(entry.chatId ?? ''),
    threadId: String(entry.threadId ?? ''),
    ownerOpenId: String(entry.ownerOpenId ?? ''),
    workspace: String(entry.workspace ?? ''),
    provider: String(entry.provider ?? ''),
    model: String(entry.model ?? ''),
    reasoningEffort: String(entry.reasoningEffort ?? ''),
    agentPreset: String(entry.agentPreset ?? ''),
    verbose: entry.verbose !== false,
    lastActiveAt: Number(entry.lastActiveAt ?? Date.now()),
    createdAt: Number(entry.createdAt ?? Date.now()),
    turnCount: Number(entry.turnCount ?? 0),
  };
}

export default SessionRegistry;
