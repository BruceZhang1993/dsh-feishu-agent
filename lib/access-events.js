/**
 * Recent access refusals, kept so the Settings page can offer a one-click allow.
 *
 * In `allowlist` mode a refused message is silently dropped, which is right for
 * the room but leaves the administrator with nothing to act on: the person who
 * just @-ed the bot has no way to say who they are, and the log line scrolls
 * away. This store keeps the most recent refusals — who, where, and which list
 * refused them — next to the conversation store, so the Access section of the
 * Settings page can list them and add the missing entry with one click.
 *
 * One row per (chat, sender) pair rather than per message: a chatty stranger in
 * an unlisted group must not push everyone else out of a bounded list. A repeat
 * refusal bumps `count` and `lastAt` on the existing row.
 *
 * @module dsh-feishu-agent/access-events
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** File name of the refusal store under the plugin directory. */
export const ACCESS_EVENT_FILE = 'access-events.json';

/** How many distinct (chat, sender) refusals are remembered. */
export const ACCESS_EVENT_LIMIT = 50;

/** Characters of the refused message kept as a preview. */
export const ACCESS_EVENT_TEXT_CHARS = 120;

/**
 * Stable row id for one (chat, sender) pair.
 *
 * It is also the deduplication key: the same person asking again in the same
 * place is the same actionable fact, not a second one.
 *
 * @param {{ chatType?: string, chatId?: string, senderOpenId?: string }} event - refusal facts.
 * @returns {string} the row id.
 */
export function accessEventId(event) {
  return `${String(event?.chatType ?? 'p2p')}:${String(event?.chatId ?? '')}:${String(event?.senderOpenId ?? '')}`;
}

/**
 * Durable store of recent access refusals.
 *
 * Writes are atomic (temp file + rename) and serialized, so a crash can lose at
 * most the last write. The store holds no secrets: open ids, chat ids, display
 * names and a short text preview, all of which the administrator already sees in
 * Feishu.
 */
export class AccessEventStore {
  /**
   * @param {object} options - storage options.
   * @param {string} options.directory - plugin data directory.
   * @param {number} [options.limit] - remembered rows.
   * @param {() => number} [options.now] - clock, injectable for tests.
   * @param {(message: string) => void} [options.warn] - diagnostic sink.
   */
  constructor({ directory, limit = ACCESS_EVENT_LIMIT, now = Date.now, warn } = {}) {
    this.directory = directory;
    this.file = join(directory, ACCESS_EVENT_FILE);
    this.limit = limit;
    this.now = now;
    this.warn = warn ?? (() => {});
    /** @type {Map<string, object>} */
    this.entries = new Map();
    this.writeChain = Promise.resolve();
  }

  /** Load the store, tolerating a missing or corrupt file. */
  async load() {
    try {
      const raw = await readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      const entries = Array.isArray(parsed?.events) ? parsed.events : [];
      for (const entry of entries) {
        const stored = sanitize(entry);
        if (stored === null) continue;
        // A refusal recorded while the file was being read must survive the
        // load; it describes a newer message than anything on disk.
        if (this.entries.has(stored.id)) continue;
        this.entries.set(stored.id, stored);
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.warn(`feishu-agent: access event store unreadable (${error?.message ?? error}); starting empty`);
      }
    }
  }

  /**
   * Record one refused message.
   *
   * @param {{ chatType?: string, chatId?: string, chatName?: string, senderOpenId?: string, senderName?: string, messageId?: string, reason?: string, text?: string }} event - refusal facts.
   * @returns {object|null} the stored row, or null when the event names no chat or sender.
   */
  record(event) {
    const chatId = String(event?.chatId ?? '');
    const senderOpenId = String(event?.senderOpenId ?? '');
    if (chatId === '' || senderOpenId === '') return null;
    const now = this.now();
    const id = accessEventId({ chatType: event?.chatType, chatId, senderOpenId });
    const existing = this.entries.get(id);
    const row = sanitize({
      ...(existing ?? {}),
      id,
      at: existing?.at ?? now,
      lastAt: now,
      count: Number(existing?.count ?? 0) + 1,
      chatType: event?.chatType === 'group' ? 'group' : 'p2p',
      chatId,
      chatName: event?.chatName ?? existing?.chatName ?? '',
      senderOpenId,
      senderName: event?.senderName ?? existing?.senderName ?? '',
      messageId: String(event?.messageId ?? existing?.messageId ?? ''),
      reason: String(event?.reason ?? existing?.reason ?? ''),
      text: preview(event?.text ?? '') || String(existing?.text ?? ''),
    });
    if (row === null) return null;
    // Re-insert so the map's insertion order follows activity; the list is
    // sorted explicitly anyway, but this keeps eviction cheap and predictable.
    this.entries.delete(id);
    this.entries.set(id, row);
    this.trim();
    void this.save();
    return row;
  }

  /**
   * Attach the display names resolved after the refusal was recorded.
   *
   * @param {string} id - row id.
   * @param {{ senderName?: string, chatName?: string }} patch - names to fill in.
   * @returns {object|undefined} the updated row, or undefined when it is gone.
   */
  enrich(id, patch) {
    const existing = this.entries.get(String(id ?? ''));
    if (!existing) return undefined;
    const next = sanitize({
      ...existing,
      senderName: patch?.senderName || existing.senderName,
      chatName: patch?.chatName || existing.chatName,
    });
    if (next === null) return undefined;
    this.entries.set(next.id, next);
    void this.save();
    return next;
  }

  /**
   * List the remembered refusals, most recent first.
   * @returns {object[]} rows.
   */
  list() {
    return [...this.entries.values()].sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
  }

  /** Number of remembered refusals. @returns {number} count. */
  get size() {
    return this.entries.size;
  }

  /**
   * Forget one row.
   * @param {string} id - row id.
   * @returns {object|undefined} the removed row.
   */
  remove(id) {
    const key = String(id ?? '');
    const existing = this.entries.get(key);
    if (!existing) return undefined;
    this.entries.delete(key);
    void this.save();
    return existing;
  }

  /**
   * Forget every row.
   * @returns {number} how many were removed.
   */
  clear() {
    const removed = this.entries.size;
    this.entries.clear();
    void this.save();
    return removed;
  }

  /** Drop the least recently seen rows past the limit. */
  trim() {
    if (this.entries.size <= this.limit) return;
    const ordered = [...this.entries.values()].sort((a, b) => (a.lastAt ?? 0) - (b.lastAt ?? 0));
    for (const row of ordered.slice(0, this.entries.size - this.limit)) this.entries.delete(row.id);
  }

  /** Persist atomically; concurrent callers serialize on one chain. */
  save() {
    const snapshot = JSON.stringify({ version: 1, events: this.list() }, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      try {
        await mkdir(dirname(this.file), { recursive: true });
        const temporary = `${this.file}.${process.pid}.tmp`;
        await writeFile(temporary, snapshot, 'utf8');
        await rename(temporary, this.file);
      } catch (error) {
        this.warn(`feishu-agent: cannot persist access event store (${error?.message ?? error})`);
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
 * Clamp one refused message to a single-line preview.
 * @param {unknown} value - message text.
 * @returns {string} the preview.
 */
function preview(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > ACCESS_EVENT_TEXT_CHARS ? `${text.slice(0, ACCESS_EVENT_TEXT_CHARS)}…` : text;
}

/**
 * Coerce one stored record into a complete row.
 * @param {Partial<object>} entry - stored or partial row.
 * @returns {object|null} complete row, or null when it cannot be identified.
 */
function sanitize(entry) {
  const id = String(entry?.id ?? '');
  const chatId = String(entry?.chatId ?? '');
  const senderOpenId = String(entry?.senderOpenId ?? '');
  if (id === '' || chatId === '' || senderOpenId === '') return null;
  return {
    id,
    at: Number(entry?.at ?? 0),
    lastAt: Number(entry?.lastAt ?? entry?.at ?? 0),
    count: Math.max(1, Number(entry?.count ?? 1)),
    chatType: entry?.chatType === 'group' ? 'group' : 'p2p',
    chatId,
    chatName: String(entry?.chatName ?? ''),
    senderOpenId,
    senderName: String(entry?.senderName ?? ''),
    messageId: String(entry?.messageId ?? ''),
    reason: String(entry?.reason ?? ''),
    text: String(entry?.text ?? ''),
  };
}

export default AccessEventStore;
