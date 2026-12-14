/**
 * Inbound message gate: drop replayed history and redeliveries.
 *
 * The Feishu long connection can hand over messages that were created while
 * the bot was switched off (or while the socket was down) as soon as it comes
 * back up. Without a gate those messages run through the bridge again — the
 * user sees the bot answer an hours-old backlog, and a redelivery after a
 * reconnect can start a second turn for a message already handled.
 *
 * The gate keeps a connection-scoped floor: anything created before the
 * current connection came up is history. A small grace window absorbs the
 * normal delivery latency of a message sent right as the socket opened.
 *
 * @module dsh-feishu-agent/inbound-gate
 */

/** Message timestamps older than this at connect are treated as history. */
export const STALE_MESSAGE_GRACE_MS = 2 * 60_000;

/** How many recently accepted message ids are remembered for deduplication. */
export const SEEN_MESSAGE_LIMIT = 500;

/**
 * Create the gate for one bridge connection.
 *
 * @param {object} [options] - limits and clock, injectable for tests.
 * @param {number} [options.graceMs] - delivery-latency allowance.
 * @param {number} [options.limit] - remembered message ids.
 * @param {() => number} [options.now] - clock.
 * @returns {{ reset: (at?: number) => void, accept: (event: object) => boolean, floor: () => number }} the gate.
 */
export function createInboundGate({
  graceMs = STALE_MESSAGE_GRACE_MS,
  limit = SEEN_MESSAGE_LIMIT,
  now = Date.now,
} = {}) {
  let acceptSince = 0;
  const seen = new Map();

  return {
    /**
     * Open a new acceptance window; messages older than it are history.
     * @param {number} [at] - start time, defaults to now.
     * @returns {void}
     */
    reset(at = now()) {
      acceptSince = at;
      seen.clear();
    },

    /**
     * Decide whether one inbound message may run.
     * @param {{ messageId?: string, createTime?: number }} event - normalized inbound event.
     * @returns {boolean} whether the message is fresh and unseen.
     */
    accept(event) {
      const createTime = Number(event?.createTime);
      if (acceptSince > 0 && Number.isFinite(createTime) && createTime < acceptSince - graceMs) return false;
      const id = typeof event?.messageId === 'string' ? event.messageId : '';
      if (id.length === 0) return true;
      if (seen.has(id)) return false;
      seen.set(id, now());
      if (seen.size > limit) seen.delete(seen.keys().next().value);
      return true;
    },

    /**
     * Current acceptance floor in epoch milliseconds; 0 before the first reset.
     * @returns {number} floor.
     */
    floor: () => acceptSince,
  };
}
