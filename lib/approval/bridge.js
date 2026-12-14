/**
 * Approvals and questions, answered from Feishu.
 *
 * Two DSH waterfalls are claimed here, and only for agents this plugin owns:
 *
 *   `approval/request`        — a tool wants permission; the user taps 批准/拒绝.
 *   `user-questions/request`  — the agent asks a question; the user taps an option.
 *
 * Both are *waterfalls*: returning an outcome claims the request, calling
 * `next()` delegates. Claiming a request that belongs to a browser session
 * would silently rob that session's own answerer, so the first thing each
 * handler does is check whether the session is one of this plugin's
 * conversations.
 *
 * A request is answered by the *first* response, is cancellable, and fails
 * closed on timeout — an unanswered approval must never look like consent.
 *
 * @module dsh-feishu-agent/approval/bridge
 */

import { randomUUID } from 'node:crypto';

/** Callback payload actions carried by the buttons. */
const ACTION = {
  approve: 'approve',
  reject: 'reject',
  option: 'option',
  cancel: 'cancel',
};

/**
 * Build the approval answerer.
 */
export class ApprovalBridge {
  /**
   * @param {object} options - wiring.
   * @param {object} options.ctx - plugin context.
   * @param {object} options.config - live config refs.
   * @param {import('../session/registry.js').SessionRegistry} options.registry - conversation bindings.
   * @param {(chatId: string, card: object) => Promise<void>} options.send - card sender.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} options.log - logger.
   * @param {(message: string) => void} options.warn - warning sink.
   */
  constructor({ ctx, config, registry, send, log, warn }) {
    this.ctx = ctx;
    this.config = config;
    this.registry = registry;
    this.send = send;
    this.log = log;
    this.warn = warn;
    /** @type {Map<string, { resolve: (value: any) => void, chatId: string, sessionId: string, timer: any, kind: string }>} */
    this.pending = new Map();
    /** @type {Map<string, Map<string, { resolve: (option: string) => void }>>} */
    this.questions = new Map();
    this.disposers = [];
  }

  /**
   * Register the two waterfall listeners.
   *
   * Both are *prepended*: the Host's Remote-event bridge (`dsh-api-remotes`,
   * loaded with the Web app before any user bundle) forwards these same events
   * to every connected DSH browser and waits for its answer. Registered in
   * arrival order, that bridge would run first and every question of a Feishu
   * session would be claimed by the browser UI — the Feishu card would never be
   * posted. Running first and delegating with `next()` for sessions this
   * plugin does not own keeps browser sessions exactly as they were.
   */
  mount() {
    this.disposers.push(
      this.ctx.on('approval/request', (req, next) => this.onApproval(req, next), { prepend: true }),
    );
    this.disposers.push(
      this.ctx.on('user-questions/request', (req, next) => this.onQuestion(req, next), { prepend: true }),
    );
  }

  /** Unregister and fail every pending request closed. */
  dispose() {
    for (const dispose of this.disposers) {
      try {
        dispose();
      } catch {
        /* ignore */
      }
    }
    this.disposers = [];
    for (const [id, entry] of [...this.pending]) {
      clearTimeout(entry.timer);
      // A question must not answer with an option label; only approvals read
      // 'unavailable' as "no answer".
      entry.resolve(entry.kind === 'approval' ? 'unavailable' : '');
      this.pending.delete(id);
    }
    this.pending.clear();
    this.questions.clear();
  }

  /**
   * Find the conversation that owns one session id.
   * @param {string} sessionId - DSH session id.
   * @returns {object|undefined} the binding.
   */
  bindingForSession(sessionId) {
    return this.registry.list().find((binding) => binding.sessionId === sessionId);
  }

  /**
   * Whether this plugin owns the agent asking.
   * @param {object} agent - the asking agent.
   * @returns {object|undefined} the binding when owned.
   */
  ownedBinding(agent) {
    if (!agent?.id) return undefined;
    return this.bindingForSession(String(agent.id));
  }

  /**
   * Answer one tool-approval request from Feishu.
   *
   * @param {object} req - ApprovalRequestEvent.
   * @param {() => Promise<string>} next - the delegated answerer chain.
   * @returns {Promise<string>} the outcome.
   */
  async onApproval(req, next) {
    if (this.config.interaction.forwardApprovals.get() !== true) return next();
    const binding = this.ownedBinding(req?.agent);
    if (!binding) return next();

    const id = randomUUID().slice(0, 8);
    const card = approvalCard({
      id,
      toolName: String(req?.toolName ?? 'tool'),
      reason: String(req?.displayReason?.zh_cn ?? req?.displayReason?.en ?? req?.reason ?? ''),
      target: binding.chatId,
    });

    try {
      await this.send(binding.chatId, card);
    } catch (error) {
      this.warn(`feishu-agent: cannot post approval card (${error?.message ?? error}); delegating instead`);
      return next();
    }

    return await this.awaitAnswer({
      id,
      kind: 'approval',
      sessionId: binding.sessionId,
      chatId: binding.chatId,
      signal: req?.signal,
      fallback: 'unavailable',
    });
  }

  /**
   * Answer one `ask_user_question` request from Feishu.
   *
   * @param {object} req - AskUserQuestionRequestEvent.
   * @param {() => Promise<object>} next - the delegated answerer chain.
   * @returns {Promise<object>} the answer.
   */
  async onQuestion(req, next) {
    if (this.config.interaction.forwardQuestions.get() !== true) return next();
    const binding = this.ownedBinding(req?.agent);
    if (!binding) return next();

    const questions = Array.isArray(req?.questions) ? req.questions : [];
    if (questions.length === 0) return next();

    const id = randomUUID().slice(0, 8);
    const card = questionCard({ id, questions, target: binding.chatId });
    try {
      await this.send(binding.chatId, card);
    } catch (error) {
      this.warn(`feishu-agent: cannot post question card (${error?.message ?? error}); delegating instead`);
      return next();
    }

    // Every question gets its slot before any answer is awaited: the card shows
    // the whole batch at once, so the user may tap the second question first,
    // and one shared deadline (all timers start in this tick) bounds the batch
    // instead of adding the timeout once per question.
    const settled = await Promise.all(questions.map(async (question) => ({
      question,
      answer: await this.awaitAnswer({
        id: `${id}:${question.id}`,
        kind: 'question',
        sessionId: binding.sessionId,
        chatId: binding.chatId,
        signal: req?.signal,
        fallback: '',
      }),
    })));
    return { answers: settled.map(({ question, answer }) => answerFor(question, answer)) };
  }

  /**
   * Take one typed chat message as the answer to a waiting question.
   *
   * The card offers buttons, but a question without options has no button to
   * press, and a user may prefer to type an answer (or a free-text "other"
   * for a question that did offer options). Only a question of this plugin's
   * own conversation is eligible, and only one slot — the oldest — takes the
   * text, so a batch keeps its remaining questions answerable.
   *
   * @param {{ chatId?: string, sessionId?: string, text?: string }} input - the inbound message.
   * @returns {boolean} whether the text was consumed as an answer.
   */
  answerWithText({ chatId, sessionId, text }) {
    const body = String(text ?? '').trim();
    if (!body || !chatId || !sessionId) return false;
    for (const entry of this.pending.values()) {
      if (entry.kind !== 'question') continue;
      if (entry.chatId !== chatId) continue;
      // The conversation binding, not the chat: one group holds several
      // conversations, and a reply in another one is a new instruction.
      if (entry.sessionId !== sessionId) continue;
      entry.resolve({ text: body });
      return true;
    }
    return false;
  }

  /**
   * Register one pending answer slot and wait for it.
   *
   * @param {object} options - pending request.
   * @param {string} options.id - callback id.
   * @param {string} options.kind - `approval` or `question`.
   * @param {string} options.sessionId - owning session.
   * @param {string} options.chatId - owning chat.
   * @param {AbortSignal} [options.signal] - cancellation.
   * @param {string} options.fallback - value used on timeout or cancellation.
   * @returns {Promise<any>} the answer.
   */
  async awaitAnswer({ id, kind, sessionId, chatId, signal, fallback }) {
    const timeoutSec = this.config.interaction.answerTimeoutSec.get();
    // A one-second floor keeps a mistyped tiny value from auto-rejecting every
    // approval instantly; the default is five minutes.
    const timeoutMs = Math.max(1, Number(timeoutSec) || 0) * 1000;
    return await new Promise((resolvePromise) => {
      const done = (value) => {
        const entry = this.pending.get(id);
        if (!entry) return;
        clearTimeout(entry.timer);
        entry.signal?.removeEventListener?.('abort', entry.onAbort);
        this.pending.delete(id);
        resolvePromise(value);
      };

      // Deliberately not unref'd: the timer is the request's lifetime, and a
      // waiter that silently stops counting would hang the tool call. Disposal
      // clears it explicitly.
      const timer = setTimeout(() => {
        this.log('info', `feishu-agent: ${kind} ${id} timed out after ${timeoutMs / 1000}s`);
        done(fallback);
      }, timeoutMs);

      const onAbort = () => done(fallback);
      signal?.addEventListener?.('abort', onAbort, { once: true });

      this.pending.set(id, { resolve: done, chatId, sessionId, timer, kind, signal, onAbort });
    });
  }

  /**
   * Handle one card button press.
   *
   * @param {object} event - normalized card action.
   * @returns {Promise<void>}
   */
  async handleCallback(event) {
    const action = String(event?.action ?? '');
    const id = String(event?.id ?? '');
    const answer = String(event?.answer ?? '');
    if (!id) return;

    // Approval callbacks carry `approve:<id>` / `reject:<id>`; question
    // callbacks carry `option:<requestId>:<questionId>` with the label.
    const key = action === ACTION.option ? id.split(':').slice(0, 2).join(':') : id;
    const pending = this.pending.get(key) ?? this.pending.get(id);
    if (!pending) {
      this.log('info', `feishu-agent: card callback ${action}:${id} has no pending request (already answered or expired)`);
      return;
    }

    if (pending.chatId && event.chatId && pending.chatId !== event.chatId) {
      this.log('warn', `feishu-agent: card callback for ${id} came from another chat; ignored`);
      return;
    }

    if (action === ACTION.approve) pending.resolve('allowed-once');
    else if (action === ACTION.reject) pending.resolve('rejected');
    else if (action === ACTION.cancel) pending.resolve(pending.kind === 'approval' ? 'rejected' : '');
    else if (action === ACTION.option) pending.resolve(answer);
    else this.log('info', `feishu-agent: unknown card action ${action}`);
  }

  /**
   * Drop anything still waiting on a session that ended.
   *
   * Resolve before removing: the settle path is a no-op when the map no longer
   * holds the id, so deleting first would leave the tool call waiting forever.
   *
   * @param {string} sessionId - the session id.
   */
  settleTurn(sessionId) {
    for (const [id, entry] of [...this.pending]) {
      if (entry.sessionId !== sessionId) continue;
      clearTimeout(entry.timer);
      entry.resolve(entry.kind === 'approval' ? 'cancelled' : '');
      this.pending.delete(id);
    }
  }
}

/**
 * Turn one settled question slot into an answer item.
 *
 * A tapped option arrives as its label. A typed reply arrives as `{ text }`
 * and becomes the free-text `custom` answer instead of a choice, which is the
 * only form that can answer a question offering no options.
 *
 * @param {{ id: string }} question - the asked question.
 * @param {string|{ text: string }|undefined} answer - the settled slot value.
 * @returns {{ id: string, selected: string[], custom?: string }} one answer item.
 */
function answerFor(question, answer) {
  if (answer !== null && typeof answer === 'object') {
    return { id: question.id, selected: [], custom: String(answer.text ?? '') };
  }
  return { id: question.id, selected: answer ? [String(answer)] : [] };
}

/**
 * Build the approval card.
 * @param {{ id: string, toolName: string, reason: string, target: string }} input - card facts.
 * @returns {object} card document.
 */
export function approvalCard({ id, toolName, reason, target }) {
  void target;
  return {
    schema: '2.0',
    config: { update_multi: true, summary: { content: `需要确认：${toolName}` } },
    header: {
      title: { tag: 'plain_text', content: `🔐 需要确认：${toolName}` },
      template: 'yellow',
    },
    body: {
      elements: [
        {
          tag: 'markdown',
          content: reason ? `${reason}\n\n**将要执行** \`${toolName}\`` : `Agent 请求执行 \`${toolName}\`。`,
        },
        {
          tag: 'column_set',
          columns: [
            {
              tag: 'column',
              width: 'auto',
              elements: [
                {
                  tag: 'button',
                  text: { tag: 'plain_text', content: '✅ 批准' },
                  type: 'primary',
                  behaviors: [{ type: 'callback', value: { action: ACTION.approve, id } }],
                },
              ],
            },
            {
              tag: 'column',
              width: 'auto',
              elements: [
                {
                  tag: 'button',
                  text: { tag: 'plain_text', content: '❌ 拒绝' },
                  type: 'danger',
                  behaviors: [{ type: 'callback', value: { action: ACTION.reject, id } }],
                },
              ],
            },
          ],
        },
        { tag: 'markdown', content: '<font color="grey">超时未响应将按拒绝处理。</font>' },
      ],
    },
  };
}

/**
 * Build the question card.
 * @param {{ id: string, questions: object[] }} input - question facts.
 * @returns {object} card document.
 */
export function questionCard({ id, questions }) {
  const elements = [];
  for (const question of questions.slice(0, 4)) {
    elements.push({ tag: 'markdown', content: `**${question.header ? `${question.header}｜` : ''}${question.question}**` });
    if (question.detail) elements.push({ tag: 'markdown', content: String(question.detail).slice(0, 800) });
    const options = Array.isArray(question.options) ? question.options.slice(0, 6) : [];
    if (options.length === 0) {
      elements.push({ tag: 'markdown', content: '<font color="grey">请直接回复消息作答。</font>' });
      continue;
    }
    elements.push({
      tag: 'column_set',
      columns: options.map((option) => ({
        tag: 'column',
        width: 'auto',
        elements: [
          {
            tag: 'button',
            text: { tag: 'plain_text', content: String(option.label).slice(0, 24) },
            type: 'default',
            behaviors: [
              {
                type: 'callback',
                value: { action: ACTION.option, id: `${id}:${question.id}`, answer: option.label },
              },
            ],
          },
        ],
      })),
    });
  }
  return {
    schema: '2.0',
    config: { update_multi: true, summary: { content: 'Agent 有问题需要你确认' } },
    header: { title: { tag: 'plain_text', content: '🙋 Agent 提问' }, template: 'turquoise' },
    body: { elements },
  };
}

export default ApprovalBridge;
