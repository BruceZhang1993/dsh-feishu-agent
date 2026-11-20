/**
 * Per-message emoji reactions that report a task's progress.
 *
 * Why a separate module: the reaction lifecycle is the only bridge behaviour
 * that lives *on the user's own message* rather than on a card we own, and it
 * has a failure mode the rest of the plugin must never inherit — a reaction is
 * cosmetic, so it must never be able to fail, delay or duplicate a turn.
 *
 * The state machine per message is:
 *
 *   (nothing) --start()--> typing --finish(done)--> done
 *                                  --finish(failed)--> failed
 *                                  --clear()--> (nothing)
 *
 * Two Feishu facts shape the implementation:
 *
 *  - Add and remove are two different calls, and only the reaction *id*
 *    returned by the add identifies what to delete. Feishu refuses to delete
 *    somebody else's reaction, so the id must be remembered per message.
 *  - A bot can only hold one reaction of a given emoji on a message, so a
 *    duplicate add (two rapid turns on the same message) is a no-op error
 *    worth absorbing rather than reporting.
 *
 * @module dsh-feishu-agent/reaction
 */

/**
 * Normalize one configured emoji identifier.
 *
 * Feishu's catalogue mixes upper-case identifiers (`DONE`) with camel-case ones
 * (`Typing`), and users paste both the identifier and the emoji itself. The
 * set cannot be validated offline, so only the shape is checked: a non-empty
 * token with no whitespace. Anything else falls back to the default, because a
 * malformed emoji_type would make every reaction call fail with 231001 and the
 * user would lose the feature with no explanation.
 *
 * @param {unknown} value - configured value.
 * @param {string} fallback - identifier used when the value is unusable.
 * @returns {string} a usable emoji_type.
 */
export function normalizeEmojiType(value, fallback) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '' || /\s/.test(text)) return fallback;
  return text;
}

/**
 * Decide whether one turn ended successfully enough to earn the "done" mark.
 *
 * The turn-view vocabulary is the source of truth here: `completed` and
 * `partial` both mean the agent delivered something. `partial` is included on
 * purpose — a "查完了但只找到一部分" answer is a finished task, and marking it
 * as a failure would train users to ignore the mark.
 *
 * Everything else — a failure, a blocked turn, and a turn the user stopped —
 * ends without a delivered result, so it gets the "not finished" mark. A
 * stopped turn is deliberately in that group rather than being left blank: the
 * vocabulary stays three marks on screen, and "this did not produce an answer"
 * is exactly what a cancelled turn means.
 *
 * `queued` is the one ending that gets *no* mark. It means the message was
 * turned away before the agent ever ran (busyMode=reject: "the session is
 * still working on the previous task"). Painting 石化 there would report a
 * failure that never happened; the honest state is the same as before the
 * message was sent, with only the progress mark withdrawn. A *superseded* turn
 * takes the same path for a different reason — its work continues under the
 * newer card (see `supersedeTurn` in the session manager).
 *
 * @param {string} status - the turn view's final status.
 * @returns {'done'|'failed'|'clear'} the mark the message should end up with.
 */
export function terminalMarkFor(status) {
  if (status === 'completed' || status === 'partial') return 'done';
  if (status === 'queued') return 'clear';
  return 'failed';
}

/**
 * Owns the reactions this bridge has placed, one per triggering message.
 *
 * Every method is defensive: it resolves to a result object instead of
 * rejecting, and a failing Feishu call only produces a warning. The caller
 * therefore never has to wrap it in try/catch — which is the point, since the
 * one place it is called from is the middle of the turn lifecycle.
 */
export class TaskReactions {
  /**
   * @param {object} options - wiring.
   * @param {() => object|undefined} options.config - live reaction config refs (`enabled`/`typing`/`done`/`failed`).
   * @param {() => object|null|undefined} options.client - the connected Feishu client, or null while offline.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} [options.log] - logger.
   * @param {(message: string) => void} [options.warn] - warning sink.
   */
  constructor({ config, client, log, warn }) {
    this.config = config;
    this.client = client;
    this.log = log ?? (() => {});
    this.warn = warn ?? (() => {});
    /**
     * messageId -> the reaction this bridge placed on it.
     *
     * The id is what makes removal possible: Feishu deletes by reaction id and
     * refuses to touch a reaction somebody else added, so re-deriving it from
     * an emoji type would mean a list call on every turn.
     *
     * @type {Map<string, { emojiType: string, reactionId: string }>}
     */
    this.placed = new Map();
    /**
     * messageId -> tail of that message's operation chain.
     *
     * Reactions are placed fire-and-forget (so a slow API never delays a turn),
     * which means `start` can still be in flight when `finish` runs. Without
     * ordering, the terminal mark could be added before the progress mark is
     * removed, leaving the stale "typing" reaction on screen forever.
     *
     * @type {Map<string, Promise<unknown>>}
     */
    this.chains = new Map();
  }

  /** Whether the feature is switched on right now (read live, like every other setting). */
  enabled() {
    return this.readConfig('enabled') !== false;
  }

  /**
   * Read one configured emoji identifier.
   * @param {'typing'|'done'|'failed'} key - which mark.
   * @returns {string} the configured emoji_type.
   */
  emojiFor(key) {
    const fallback = key === 'typing' ? 'Typing' : key === 'done' ? 'DONE' : 'PETRIFIED';
    return normalizeEmojiType(this.readConfig(key), fallback);
  }

  /**
   * Run one operation after every earlier operation on the same message.
   *
   * @param {string} messageId - message the operation belongs to.
   * @param {() => Promise<T>} task - the operation.
   * @returns {Promise<T>} the operation's result.
   * @template T
   */
  enqueue(messageId, task) {
    const previous = this.chains.get(messageId) ?? Promise.resolve();
    const next = previous.then(task, task);
    // Keep the chain alive but self-cleaning: once this message settles and
    // nothing else queued behind it, the entry is dropped.
    const tracked = next.then(
      () => {
        if (this.chains.get(messageId) === tracked) this.chains.delete(messageId);
      },
      () => {
        if (this.chains.get(messageId) === tracked) this.chains.delete(messageId);
      },
    );
    this.chains.set(messageId, tracked);
    return next;
  }

  /**
   * Read one config value through the volatile-ref interface.
   * @param {string} key - field name.
   * @returns {unknown} the value, or undefined when the block is absent.
   */
  readConfig(key) {
    const ref = this.config?.[key];
    return typeof ref?.get === 'function' ? ref.get() : undefined;
  }

  /**
   * Mark a message as "being worked on".
   *
   * Called before the agent is dispatched, so the user gets feedback even while
   * the card is still being created. Resolves after the reaction lands (or
   * after it is skipped); never rejects.
   *
   * @param {string} messageId - the inbound message the task answers.
   * @returns {Promise<{ applied: boolean, emojiType: string, reason?: string }>} what happened.
   */
  async start(messageId) {
    const id = String(messageId ?? '');
    if (!id) return { applied: false, emojiType: '', reason: 'no-message' };
    if (!this.enabled()) return { applied: false, emojiType: '', reason: 'disabled' };
    // Two turns can share one message (a steer fold, a retry). The first start
    // owns the mark; a second one must not add a duplicate reaction. The check
    // runs inside the queue, so it sees the first call's outcome.
    return await this.enqueue(id, async () => {
      if (this.placed.has(id)) return { applied: false, emojiType: '', reason: 'already-placed' };
      const emojiType = this.emojiFor('typing');
      const reactionId = await this.addReaction(id, emojiType);
      if (!reactionId) return { applied: false, emojiType, reason: 'add-failed' };
      this.placed.set(id, { emojiType, reactionId });
      return { applied: true, emojiType };
    });
  }

  /**
   * Close out a message: drop the progress mark, then place the terminal one.
   *
   * @param {string} messageId - the message the task answered.
   * @param {'done'|'failed'|'clear'} mark - the terminal mark; `clear` withdraws the progress mark and claims nothing.
   * @returns {Promise<{ applied: boolean, emojiType: string, reason?: string }>} what happened.
   */
  async finish(messageId, mark) {
    const id = String(messageId ?? '');
    if (!id) return { applied: false, emojiType: '', reason: 'no-message' };
    // A message that was never executed keeps neither mark, so only the
    // progress mark is withdrawn.
    if (mark === 'clear') {
      await this.clear(id);
      return { applied: false, emojiType: '', reason: 'not-run' };
    }
    // Queued behind the start: finishing before the progress mark has actually
    // landed would add the terminal mark and then have `start` re-add (or
    // overwrite) the typing one.
    return await this.enqueue(id, async () => {
      if (!this.enabled()) {
        await this.dropNow(id);
        return { applied: false, emojiType: '', reason: 'disabled' };
      }
      const emojiType = this.emojiFor(mark === 'done' ? 'done' : 'failed');
      await this.dropNow(id);
      const reactionId = await this.addReaction(id, emojiType);
      if (!reactionId) return { applied: false, emojiType, reason: 'add-failed' };
      this.placed.set(id, { emojiType, reactionId });
      return { applied: true, emojiType };
    });
  }

  /**
   * Remove this bridge's reaction from one message, without replacing it.
   *
   * Used when a turn is superseded (the work continues under a newer card) and
   * when the feature is switched off mid-turn: the honest state is "nothing
   * claimed", not a stale progress mark.
   *
   * @param {string} messageId - target message.
   * @returns {Promise<boolean>} whether a reaction was actually removed.
   */
  async clear(messageId) {
    const id = String(messageId ?? '');
    if (!id) return false;
    return await this.enqueue(id, () => this.dropNow(id));
  }

  /**
   * Remove the tracked reaction for one message, immediately.
   *
   * Internal: callers go through {@link clear} or {@link finish} so the removal
   * stays ordered with the rest of that message's operations.
   *
   * @param {string} id - target message.
   * @returns {Promise<boolean>} whether a reaction was actually removed.
   */
  async dropNow(id) {
    const current = this.placed.get(id);
    if (!current) return false;
    this.placed.delete(id);
    try {
      await this.removeReaction(id, current.reactionId);
      return true;
    } catch (error) {
      // The message may have been recalled, or the bot removed from the chat;
      // either way there is nothing left to undo.
      this.warn(`feishu-agent: cannot remove ${current.emojiType} reaction (${describe(error)})`);
      return false;
    }
  }

  /** Forget every tracked reaction (plugin teardown; no API calls). */
  reset() {
    this.placed.clear();
    this.chains.clear();
  }

  /**
   * Place one reaction, absorbing every failure mode.
   *
   * @param {string} messageId - target message.
   * @param {string} emojiType - emoji_type to add.
   * @returns {Promise<string>} the reaction id, or '' when it could not be added.
   */
  async addReaction(messageId, emojiType) {
    const client = this.client?.();
    if (!client || typeof client.addReaction !== 'function') {
      // Not an error: the bridge can be mid-reconnect, and a message that
      // arrives then simply gets no marks.
      this.log('debug', 'feishu-agent: no connected client for reactions');
      return '';
    }
    try {
      const reactionId = await client.addReaction(messageId, emojiType);
      return String(reactionId ?? '');
    } catch (error) {
      // 231001 (invalid emoji) and 231015 (duplicate in flight) are user and
      // race conditions, not bridge failures: log at debug so a misconfigured
      // emoji does not spam the log on every turn.
      this.log('debug', `feishu-agent: cannot add ${emojiType} reaction (${describe(error)})`);
      return '';
    }
  }

  /**
   * Delete one reaction by id.
   *
   * @param {string} messageId - target message.
   * @param {string} reactionId - id returned by the add call.
   * @returns {Promise<void>}
   */
  async removeReaction(messageId, reactionId) {
    const client = this.client?.();
    if (!client || typeof client.removeReaction !== 'function') return;
    await client.removeReaction(messageId, reactionId);
  }
}

/**
 * Describe a failure in one short line.
 * @param {unknown} error - the failure.
 * @returns {string} short cause.
 */
function describe(error) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.slice(0, 160) || 'unknown error';
}

export default TaskReactions;
