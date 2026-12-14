/**
 * Turn tracking and card rendering.
 *
 * One inbound user message creates one {@link TurnView}: the per-turn state a
 * card renders from. `TurnView` folds agent events into that state; the
 * {@link CardController} renders it into a card and throttles the CardKit
 * writes.
 *
 * Event sources, all documented DSH surfaces:
 *   `agent/assistant-stream`  — live text and reasoning deltas
 *   `session/event`           — `tool/call`, `tool/result`,
 *                               `tool/ptc-dispatch-start`, `tool/ptc-dispatch`,
 *                               `turn/start`, `turn/end`, `assistant/message`
 *   `agent/status`            — idle/running transitions
 *
 * PTC detail: a `run_code` call's nested dispatches arrive as
 * `tool/ptc-dispatch-start` / `tool/ptc-dispatch`, keyed to the parent
 * `run_code` through `parentCallId`. When the agent runs a PTC preset the
 * tool panel nests them under their parent instead of listing them flat.
 *
 * @module dsh-feishu-agent/card/renderer
 */

import {
  activityMarkdown,
  cardBytes,
  extractTicket,
  fitCard,
  footerMarkdown,
  footerPlainText,
  progressMarkdown,
  renderTemplate,
  thinkingMarkdown,
  ticketMarkdown,
  toolsMarkdown,
} from './template.js';

/** Status glyphs keyed by turn status. */
const STATUS_ICON = {
  running: '⏳',
  completed: '✅',
  partial: '⚠️',
  failed: '❌',
  stopped: '⏹',
  queued: '🕒',
  waiting: '🙋',
};

/** Human status labels. */
const STATUS_LABEL = {
  running: '处理中',
  completed: '已完成',
  partial: '部分结论',
  failed: '失败',
  stopped: '已停止',
  queued: '排队中',
  waiting: '等待确认',
};

/**
 * The structured result block the agent is asked to end its answer with.
 * Parsed off the final assistant text and removed from the visible body.
 */
const RESULT_BLOCK = /```(?:result|feishu-result)\s*\n?(?<json>[\s\S]*?)```/g;

/**
 * One turn's renderable state.
 */
export class TurnView {
  /**
   * @param {object} options - turn identity.
   * @param {string} options.sessionId - DSH session id.
   * @param {string} options.requestText - the user's request text.
   * @param {string} [options.modelLabel] - model label for the footer.
   * @param {string} [options.workspaceLabel] - workspace label for the footer.
   * @param {Date} [options.startedAt] - turn start time.
   */
  constructor({ sessionId, requestText, modelLabel = '', workspaceLabel = '', startedAt = new Date() }) {
    this.sessionId = sessionId;
    this.requestText = requestText;
    this.modelLabel = modelLabel;
    this.workspaceLabel = workspaceLabel;
    this.startedAt = startedAt;
    this.finishedAt = 0;
    this.status = 'running';
    this.headline = '';
    /** @type {Array<{ icon: string, label: string, detail?: string }>} */
    this.steps = [];
    /** @type {Map<string, { name: string, args: string, icon: string, startedAt: number, endedAt: number, isError: boolean, detail: string, children: object[] }>} */
    this.calls = new Map();
    /** @type {string[]} insertion order of call ids so the panel keeps chronological order. */
    this.callOrder = [];
    this.reasoning = '';
    this.finalText = '';
    /**
     * What the model is doing between tool calls: `thinking` while reasoning
     * streams, `replying` while answer text streams. A running tool always
     * wins over this phase, so it only decides the line between tools.
     * @type {'thinking'|'replying'}
     */
    this.phase = 'thinking';
    this.result = null;
    this.ticket = extractTicket(requestText);
    /**
     * Provider usage samples for every billed attempt in this turn, keyed by
     * `${step}:${attempt}`. A streamed sample and the committed
     * `assistant/message` sample share a key, so the committed one replaces the
     * earlier one; `llm/retry-started` opens a new attempt so a retried step is
     * billed twice rather than overwritten.
     * @type {Map<string, object>}
     */
    this.usageSamples = new Map();
    this.turnNumber = 0;
    this.stepNumber = 0;
    this.attemptNumber = 0;
    this.notes = '';
  }

  /**
   * Fold one `session/event` into this turn.
   * @param {object} event - SessionEvent.
   * @returns {boolean} whether anything renderable changed.
   */
  applySessionEvent(event) {
    switch (event?.type) {
      case 'turn/start':
        this.turnNumber = Number(event.data?.turn ?? 0);
        return false;
      case 'step/start':
        this.stepNumber = Number(event.data?.step ?? 0);
        this.attemptNumber = 0;
        return false;
      case 'llm/retry-started':
        // The failed attempt keeps its sample; the retry gets its own slot.
        this.attemptNumber += 1;
        return false;
      case 'tool/call':
        return this.applyToolCall(event.data);
      case 'tool/result':
        return this.applyToolResult(event.data);
      case 'tool/ptc-dispatch-start':
        return this.applyPtcStart(event.data);
      case 'tool/ptc-dispatch':
        return this.applyPtcResult(event.data);
      case 'assistant/message':
        return this.applyAssistantMessage(event.data);
      default:
        return false;
    }
  }

  /**
   * Fold one live assistant stream frame.
   * @param {object} frame - AssistantStreamFrame.
   * @returns {boolean} whether anything renderable changed.
   */
  applyStreamFrame(frame) {
    if (frame?.type !== 'chunk') return false;
    const chunk = frame.chunk;
    if (!chunk) return false;
    if (chunk.type === 'reasoning-delta' && chunk.text) {
      this.reasoning += chunk.text;
      this.phase = 'thinking';
      return true;
    }
    if (chunk.type === 'text-delta' && chunk.text) {
      this.finalText += chunk.text;
      this.phase = 'replying';
      return true;
    }
    if (chunk.type === 'usage' && chunk.usage) {
      this.recordUsage(chunk.usage);
      return true;
    }
    return false;
  }

  /**
   * Record a tool call starting.
   * @param {object} data - `tool/call` payload.
   * @returns {boolean} always true.
   */
  applyToolCall(data) {
    const callId = String(data?.callId ?? '');
    if (!callId) return false;
    const name = String(data?.name ?? 'tool');
    const args = parseToolArguments(data?.arguments);
    // The step list reports what the call is for, never what it returned: a
    // `run_code` result is a whole console log, and pasting its opening
    // characters made the progress rows unreadable. The result summary belongs
    // to the tools panel, which is collapsed by default.
    const brief = toolBrief(name, args);
    this.calls.set(callId, {
      name,
      args: typeof data?.arguments === 'string' ? data.arguments : JSON.stringify(data?.arguments ?? ''),
      title: toolTitle(name),
      brief,
      icon: iconForTool(name),
      startedAt: Date.now(),
      endedAt: 0,
      isError: false,
      detail: '',
      children: [],
    });
    this.callOrder.push(callId);
    this.pushStep({ icon: '🔧', label: `调用 ${name}`, detail: brief ? truncate(brief, 60) : '' });
    return true;
  }

  /**
   * Record a tool call settling.
   * @param {object} data - `tool/result` payload.
   * @returns {boolean} always true.
   */
  applyToolResult(data) {
    const callId = String(data?.message?.toolCallId ?? '');
    const call = callId ? this.calls.get(callId) : undefined;
    if (!call) return false;
    call.endedAt = Date.now();
    call.isError = data?.message?.isError === true;
    call.detail = summarizeResult(data?.message?.content, call.isError);
    // With the last tool settled the model takes over again, so the activity
    // line falls back to "thinking" until the next event proves otherwise.
    if (!this.hasRunningCall()) this.phase = 'thinking';
    const step = this.steps[this.steps.length - 1];
    if (step && step.label === `调用 ${call.name}`) {
      // Only the outcome glyph changes: the description was known when the call
      // started, and it stays the line's text. The result summary lives in the
      // tools panel (`call.detail`), not in the progress list.
      step.icon = call.isError ? '❌' : '✅';
    }
    return true;
  }

  /**
   * Record a `run_code` sub-dispatch starting (PTC mode).
   * @param {object} data - `tool/ptc-dispatch-start` payload.
   * @returns {boolean} whether a parent call was found.
   */
  applyPtcStart(data) {
    const parent = this.calls.get(String(data?.parentCallId ?? ''));
    if (!parent) return false;
    const name = String(data?.name ?? 'tool');
    parent.children.push({
      name,
      title: toolTitle(name),
      brief: toolBrief(name, parseToolArguments(data?.arguments)),
      icon: '·',
      detail: '',
      startedAt: Date.now(),
      endedAt: 0,
      subCallId: String(data?.subCallId ?? ''),
      isError: false,
    });
    return true;
  }

  /**
   * Record a `run_code` sub-dispatch settling (PTC mode).
   * @param {object} data - `tool/ptc-dispatch` payload.
   * @returns {boolean} whether the child was found.
   */
  applyPtcResult(data) {
    const parent = this.calls.get(String(data?.parentCallId ?? ''));
    if (!parent) return false;
    const subCallId = String(data?.subCallId ?? '');
    const child = parent.children.find((entry) => entry.subCallId === subCallId);
    if (!child) return false;
    child.isError = data?.isError === true;
    child.icon = child.isError ? '❌' : '✅';
    child.endedAt = Date.now();
    child.detail = summarizeResult(data?.content, child.isError);
    return true;
  }

  /**
   * Fold a committed assistant message: its text is authoritative over the
   * streamed deltas, which are discarded on interruption.
   * @param {object} data - `assistant/message` payload.
   * @returns {boolean} whether the text or the footer usage changed.
   */
  applyAssistantMessage(data) {
    const text = contentText(data?.message?.content);
    if (text) this.finalText = text;
    // The committed sample supersedes the same attempt's streamed one.
    if (data?.usage) this.recordUsage(data.usage, Number(data.step ?? this.stepNumber));
    return Boolean(text) || Boolean(data?.usage);
  }

  /**
   * Fold one provider usage sample for the open step and retry attempt.
   * @param {object} usage - provider TokenUsage.
   * @param {number} [step] - the step the sample belongs to.
   * @returns {void}
   */
  recordUsage(usage, step = this.stepNumber) {
    if (!usage || typeof usage !== 'object') return;
    this.usageSamples.set(`${step}:${this.attemptNumber}`, usage);
  }

  /**
   * Sum every usage sample this turn folded in.
   * @returns {{ inputTokens: number, cacheReadTokens: number, cacheWriteTokens: number, outputTokens: number, billedInputTokens: number, totalTokens: number }} turn totals.
   */
  turnUsage() {
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let outputTokens = 0;
    for (const usage of this.usageSamples.values()) {
      inputTokens += tokenCount(usage.inputTokens);
      cacheReadTokens += tokenCount(usage.cacheReadTokens);
      cacheWriteTokens += tokenCount(usage.cacheWriteTokens);
      outputTokens += tokenCount(usage.outputTokens);
    }
    const billedInputTokens = inputTokens + cacheReadTokens + cacheWriteTokens;
    return {
      inputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
      billedInputTokens,
      totalTokens: billedInputTokens + outputTokens,
    };
  }

  /**
   * Whether any tool call is still in flight.
   * @returns {boolean} true while at least one call has not settled.
   */
  hasRunningCall() {
    return this.callOrder.some((id) => {
      const call = this.calls.get(id);
      return call && call.endedAt === 0;
    });
  }

  /**
   * The most recently started call that has not settled.
   *
   * "Most recent" is what the card should show: with parallel calls the reader
   * cares about the one just dispatched, and with PTC nesting the parent
   * `run_code` carries the human description while its child carries the step.
   *
   * @returns {object|undefined} the running call.
   */
  activeCall() {
    for (let index = this.callOrder.length - 1; index >= 0; index -= 1) {
      const call = this.calls.get(this.callOrder[index]);
      if (call && call.endedAt === 0) return call;
    }
    return undefined;
  }

  /**
   * Describe what the turn is doing right now, for the card's one-line
   * "current operation" row.
   *
   * @returns {{ kind: string, icon?: string, label?: string, detail?: string, child?: object|null }|null} activity, or null when the turn is not running.
   */
  currentActivity() {
    if (this.status !== 'running') return null;
    const call = this.activeCall();
    if (call) {
      // Stop at the call's own description: the nested PTC step and the shell
      // command behind it are implementation detail, not what the reader wants
      // to see on the card.
      return { kind: 'tool', icon: call.icon, label: call.title, detail: call.brief };
    }
    return { kind: this.phase };
  }

  /**
   * Append one progress line, merging a repeat of the same label.
   * @param {{ icon: string, label: string, detail?: string }} step - the step.
   */
  pushStep(step) {
    const last = this.steps[this.steps.length - 1];
    if (last && last.label === step.label && last.icon === step.icon) {
      last.detail = step.detail ?? last.detail;
      return;
    }
    this.steps.push(step);
    if (this.steps.length > 40) this.steps.splice(0, this.steps.length - 40);
  }

  /**
   * Close the turn.
   * @param {object} reason - TurnEndReason.
   * @returns {void}
   */
  finish(reason) {
    this.finishedAt = Date.now();
    const kind = reason?.kind ?? 'completed';
    const parsed = parseResultBlock(this.finalText);
    this.result = parsed.result;
    this.finalText = parsed.text;

    // The turn outcome decides failure/stop; the structured result refines a
    // turn that otherwise completed. `success` maps onto the display status
    // `completed` so the icon/label tables stay one vocabulary.
    if (kind === 'error') {
      this.status = 'failed';
      this.headline = truncate(reason?.error?.message ?? '执行失败', 120);
    } else if (kind === 'aborted' || kind === 'interrupted') {
      this.status = 'stopped';
      this.headline = '已停止';
    } else if (kind === 'blocked') {
      this.status = 'failed';
      this.headline = '被阻断';
    } else if (this.result?.status) {
      this.status = displayStatusFor(this.result.status);
      this.headline = this.result.summary ?? '';
    } else if (kind === 'max-tokens') {
      this.status = 'partial';
      this.headline = '达到输出上限';
    } else {
      this.status = 'completed';
      this.headline = '';
    }
    if (this.calls.size === 0 && this.steps.length === 0) {
      this.pushStep({ icon: '💬', label: '生成回复' });
    }
  }

  /**
   * Annotate the turn with a human note (stop reasons, steering, waiting).
   * @param {string} note - one-line note.
   * @param {string} [status] - status to force.
   */
  annotate(note, status) {
    this.notes = note;
    if (status) this.status = status;
  }

  /**
   * Elapsed milliseconds, frozen once the turn ends.
   * @returns {number} elapsed time.
   */
  elapsedMs() {
    return (this.finishedAt || Date.now()) - this.startedAt.getTime();
  }

  /**
   * Build the render model the template consumes.
   * @param {object} cardConfig - live card config refs.
   * @returns {object} render model.
   */
  toModel(cardConfig) {
    const icon = STATUS_ICON[this.status] ?? '⏳';
    const label = STATUS_LABEL[this.status] ?? this.status;
    const showTools = cardConfig?.showTools?.get?.() !== false;
    const showThinking = cardConfig?.showThinking?.get?.() !== false;
    const thinkingLimit = cardConfig?.thinkingMaxChars?.get?.() ?? 1200;
    const toolLimit = cardConfig?.toolMaxChars?.get?.() ?? 600;

    const calls = this.callOrder
      .map((id) => this.calls.get(id))
      .filter(Boolean)
      .map((call) => ({
        icon: call.icon,
        name: call.name,
        detail: call.detail,
        children: call.children.map((child) => ({
          icon: child.icon,
          name: child.name,
          detail: truncate(child.detail, Math.min(toolLimit, 200)),
        })),
      }));

    const title = this.headline && this.status !== 'running'
      ? `${icon} ${label} · ${truncate(this.headline, 60)}`
      : `${icon} ${label} · ${truncate(firstLine(this.requestText), 40)}`;

    return {
      title,
      status: label,
      statusIcon: icon,
      subtitle: this.notes || (this.status === 'running' ? `会话 ${shortId(this.sessionId)}` : ''),
      template: this.templateFor(cardConfig),
      activityMarkdown: activityMarkdown(this.currentActivity()),
      ticketMarkdown: ticketMarkdown(this.ticket),
      progressMarkdown: progressMarkdown(this.steps),
      thinkingMarkdown: showThinking ? thinkingMarkdown(this.reasoning, thinkingLimit) : '',
      toolsMarkdown: showTools ? toolsMarkdown(calls, 10, true) : '',
      resultMarkdown: this.resultMarkdown(),
      // The card body is the answer itself, so the conclusion section renders
      // it verbatim instead of folding its code into panels; it still folds a
      // card-only conclusion (an authored template with no answer behind it).
      resultPlainText: this.finalText,
      footerMarkdown: this.footer(cardConfig),
      footerPlain: this.footerPlain(cardConfig),
      showTools,
      showThinking,
      showFooter: cardConfig?.showFooter?.get?.() !== false,
      foldCodeBlocks: cardConfig?.foldCodeBlocks?.get?.() !== false,
      toolsExpanded: cardConfig?.toolsExpanded?.get?.() === true,
      thinkingExpanded: cardConfig?.thinkingExpanded?.get?.() === true,
      modelLabel: this.modelLabel,
      workspaceLabel: this.workspaceLabel,
      sessionShort: shortId(this.sessionId),
      elapsedLabel: formatDuration(this.elapsedMs()),
    };
  }

  /**
   * The header color for the current status.
   * @param {object} cardConfig - live card config refs.
   * @returns {string} Feishu header template name.
   */
  templateFor(cardConfig) {
    const read = (key, fallback) => cardConfig?.[key]?.get?.() ?? fallback;
    switch (this.status) {
      case 'completed':
        return read('successTemplate', 'green');
      case 'partial':
        return read('partialTemplate', 'orange');
      case 'failed':
        return read('failedTemplate', 'red');
      case 'stopped':
        return read('stoppedTemplate', 'grey');
      default:
        return read('runningTemplate', 'blue');
    }
  }

  /**
   * Markdown for the conclusion section.
   * @returns {string} markdown body.
   */
  resultMarkdown() {
    if (this.status === 'running') {
      // Same text the answer will end up as, so a long turn does not appear to
      // shrink when it finishes.
      return this.finalText;
    }
    // The card shows the answer verbatim, so the DSH transcript and the card
    // say the same thing. The `result` block is card metadata: `status`
    // colours the header, `summary` titles it, and `advice` is appended only
    // when the answer does not already carry it (a model that repeats its
    // recommendation in prose must not get it printed twice).
    // No character cap here: the card must carry the answer, and the platform
    // ceiling (see `fitCard`) is the only limit worth enforcing.
    const body = this.finalText;
    const adviceText = this.result?.advice ?? '';
    const advice = adviceText && !body.includes(adviceText)
      ? `\n\n**处理建议**\n${adviceText}`
      : '';
    // Without any answer text the structured block is all there is, so fall
    // back to it rather than rendering an empty conclusion.
    const headline = this.result?.summary ? `${this.result.summary}` : '';
    return body || advice || headline ? `${body || headline}${advice}` : '';
  }

  /**
   * Grey footer content.
   * @param {object} cardConfig - live card config refs.
   * @returns {string} markdown.
   */
  footer(cardConfig) {
    if (cardConfig?.showFooter?.get?.() === false) return '';
    return footerMarkdown(this.footerFacts());
  }

  /**
   * Grey footer content as plain text, for the card 2.0 `div`/`plain_text` form.
   * @param {object} cardConfig - live card config refs.
   * @returns {string} plain text.
   */
  footerPlain(cardConfig) {
    if (cardConfig?.showFooter?.get?.() === false) return '';
    return footerPlainText(this.footerFacts());
  }

  /**
   * The facts the footer renders.
   * @returns {{ elapsedLabel: string, tokensLabel: string, cacheLabel: string|null, modelLabel: string, workspaceLabel: string }} footer facts.
   */
  footerFacts() {
    const usage = this.turnUsage();
    const tokens = usage.totalTokens > 0
      ? `↑${formatTokens(usage.billedInputTokens)} ↓${formatTokens(usage.outputTokens)} tok`
      : '';
    return {
      elapsedLabel: formatDuration(this.elapsedMs()),
      tokensLabel: tokens,
      cacheLabel: cacheHitLabel(usage),
      modelLabel: this.modelLabel,
      workspaceLabel: this.workspaceLabel,
    };
  }
}

/**
 * Map a structured result status onto the display status vocabulary.
 * @param {string} status - `success` | `partial` | `failed`.
 * @returns {string} display status.
 */
function displayStatusFor(status) {
  if (status === 'success') return 'completed';
  if (status === 'failed') return 'failed';
  return 'partial';
}

/**
 * Render one turn into a complete card document, sized for the platform.
 * @param {object} view - the turn view.
 * @param {object} template - resolved card template.
 * @param {object} cardConfig - live card config refs.
 * @returns {object} card document.
 */
export function renderCard(view, template, cardConfig) {
  const card = renderTemplate(template, view.toModel(cardConfig));
  if (cardBytes(card) > 28000) fitCard(card);
  return card;
}

/**
 * Coalesce card writes.
 *
 * CardKit rate-limits per card entity, so updates are merged: the newest state
 * always wins, and a burst produces at most one write per interval plus a
 * final flush. A failed write is reported, never retried blindly — a retry
 * storm is worse than a stale card, and the next scheduled write repairs it.
 */
export class CardController {
  /**
   * @param {object} options - wiring.
   * @param {(card: object) => Promise<void>} options.write - performs one card write.
   * @param {(error: unknown) => void} [options.onError] - write failure sink.
   * @param {() => number} [options.intervalMs] - current throttle interval.
   */
  constructor({ write, onError, intervalMs }) {
    this.write = write;
    this.onError = onError ?? (() => {});
    this.intervalMs = intervalMs ?? (() => 900);
    this.pending = null;
    this.timer = null;
    this.lastWriteAt = 0;
    this.writing = false;
    this.closed = false;
    this.sealed = false;
  }

  /**
   * Queue a card state; the latest queued state wins.
   * @param {object} card - card document.
   */
  schedule(card) {
    if (this.closed) return;
    this.pending = card;
    this.pump();
  }

  /**
   * Write the pending state immediately (used when a turn ends).
   * @param {object} card - card document.
   * @returns {Promise<void>}
   */
  async flush(card) {
    if (card) this.pending = card;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.drain();
  }

  /** Push the pending state when the throttle window allows it. */
  pump() {
    if (this.closed || this.sealed || this.writing || this.timer || this.pending === null) return;
    const wait = Math.max(0, this.lastWriteAt + this.intervalMs() - Date.now());
    if (wait === 0) {
      void this.drain();
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.drain();
    }, wait);
    this.timer.unref?.();
  }

  /** Perform at most one write for the newest pending state. */
  async drain() {
    if (this.closed || this.sealed || this.writing) return;
    const card = this.pending;
    this.pending = null;
    if (!card) return;
    this.writing = true;
    this.lastWriteAt = Date.now();
    try {
      await this.write(card);
    } catch (error) {
      this.onError(error);
    } finally {
      this.writing = false;
      if (this.pending !== null) this.pump();
    }
  }

  /**
   * Stop accepting new states and wait for the final write.
   *
   * `close()` alone would drop the very write that carries the finished card,
   * so teardown goes through here: the pending state is written first, then the
   * controller is sealed.
   *
   * @param {object} [card] - final state to write.
   * @returns {Promise<void>} settlement after the final write attempt.
   */
  async finish(card) {
    if (card) this.pending = card;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    // Seal only after the last write settles; `closed` also stops `pump()` from
    // starting a new timer while this flush is in flight.
    this.sealed = true;
    try {
      const last = this.pending;
      this.pending = null;
      if (last) {
        this.writing = true;
        this.lastWriteAt = Date.now();
        try {
          await this.write(last);
        } catch (error) {
          this.onError(error);
        } finally {
          this.writing = false;
        }
      }
    } finally {
      this.closed = true;
      this.pending = null;
    }
  }

  /** Stop accepting and drop the timer. */
  close() {
    this.closed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = null;
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

/**
 * Parse the structured conclusion block off the final answer.
 *
 * The plugin asks the model (through the prompt section) to end with:
 *
 * ```
 * ```result
 * {"status":"success","summary":"…","advice":"…","evidence":["…"]}
 * ```
 * ```
 *
 * Anything unparsable leaves the text untouched and yields no structure, so a
 * model that ignores the convention still produces a usable card.
 *
 * @param {string} text - final assistant text.
 * @returns {{ text: string, result: { status?: string, summary?: string, advice?: string, evidence?: string[] } | null }} stripped text and parsed result.
 */
export function parseResultBlock(text) {
  const source = String(text ?? '');
  if (source.length === 0) return { text: source, result: null };
  let result = null;
  const stripped = source.replace(RESULT_BLOCK, (whole, json) => {
    try {
      const parsed = JSON.parse(json);
      if (parsed && typeof parsed === 'object') result = normalizeResult(parsed);
      return '';
    } catch {
      return whole;
    }
  }).trim();
  return { text: stripped, result };
}

/**
 * Normalize a parsed result block.
 * @param {object} raw - parsed JSON.
 * @returns {{ status: string, summary: string, advice: string, evidence: string[] }} normalized result.
 */
function normalizeResult(raw) {
  const status = ['success', 'partial', 'failed'].includes(raw.status)
    ? raw.status
    : raw.status === 'ok' || raw.status === 'pass'
      ? 'success'
      : raw.status === 'error' || raw.status === 'fail'
        ? 'failed'
        : 'partial';
  return {
    status,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    advice: typeof raw.advice === 'string' ? raw.advice : typeof raw.recommendation === 'string' ? raw.recommendation : '',
    evidence: Array.isArray(raw.evidence) ? raw.evidence.map((item) => String(item)).slice(0, 12) : [],
  };
}

/**
 * Turn a tool result's content blocks into one short line.
 * @param {unknown} content - ContentBlock[] or a string.
 * @param {boolean} isError - whether the call failed.
 * @returns {string} one-line summary.
 */
function summarizeResult(content, isError) {
  const text = Array.isArray(content) ? contentText(content) : String(content ?? '');
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length === 0) return isError ? '失败' : '完成';
  return truncate(flat, 160);
}

/**
 * Concatenate the text blocks of a content array.
 * @param {unknown} content - ContentBlock[].
 * @returns {string} concatenated text.
 */
function contentText(content) {
  if (!Array.isArray(content)) return '';
  return content
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n');
}

/**
 * Pick a glyph for a tool name.
 * @param {string} name - tool name.
 * @returns {string} emoji.
 */
function iconForTool(name) {
  if (name === 'run_code') return '📦';
  if (name === 'bash' || name === 'pwsh' || name === 'terminal') return '💻';
  if (name.startsWith('read')) return '📖';
  if (name.startsWith('write') || name === 'edit' || name === 'apply_patch') return '✏️';
  if (name === 'grep' || name === 'glob') return '🔍';
  if (name.startsWith('web_')) return '🌐';
  if (name === 'todo_write') return '📋';
  if (name === 'ask_user_question') return '🙋';
  if (name === 'subagent' || name === 'spawn_teammate') return '🤝';
  if (name === 'workflow') return '🧭';
  return '🔧';
}

/**
 * Chinese display names for the tools the card reports.
 *
 * Mirrors the vocabulary the DSH client itself uses (`代码`, `运行命令`, …), so
 * the card and the conversation view describe the same step with the same
 * words. Unknown tools keep their raw name rather than a bland "tool call".
 */
const TOOL_TITLES = {
  run_code: '代码',
  bash: '运行命令',
  pwsh: '运行命令',
  terminal: '终端',
  read: '读取文件',
  read_image: '读取图片',
  write: '写入文件',
  edit: '编辑文件',
  apply_patch: '编辑文件',
  grep: '搜索代码',
  glob: '搜索文件',
  web_search: '搜索网页',
  web_fetch: '访问网页',
  todo_write: '更新计划',
  ask_user_question: '询问用户',
  skill: '加载技能',
  workflow: '工作流',
  subagent: '子智能体',
  subagent_codex: '子智能体',
  spawn_teammate: '子智能体',
  schedule_create: '创建定时任务',
  schedule_edit: '修改定时任务',
  working_directory: '切换目录',
  mnemon_recall: '检索记忆',
  mnemon_remember: '保存记忆',
  mnemon_document_search: '检索文档',
  mnemon_document_create: '写入文档',
  dshm_search: '搜索插件',
  dshm_install: '安装插件',
};

/**
 * The card's label for one tool.
 * @param {string} name - tool name.
 * @returns {string} display label.
 */
function toolTitle(name) {
  return TOOL_TITLES[name] ?? name;
}

/**
 * Parse a tool call's `arguments`: the session event carries JSON text, while
 * a PTC dispatch carries the already parsed object.
 * @param {unknown} raw - raw arguments.
 * @returns {object} a plain object, never null.
 */
function parseToolArguments(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string' || raw.trim().length === 0) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * The one-line description of a running tool call.
 *
 * The agent's `description` argument is the best summary by far — it is written
 * for a human reader — so it wins whenever the tool takes one. Otherwise the
 * call's most telling argument stands in (the command, the file, the pattern),
 * which is what the DSH conversation view shows too.
 *
 * @param {string} name - tool name.
 * @param {object} args - parsed arguments.
 * @returns {string} one-line description, possibly ''.
 */
function toolBrief(name, args) {
  const description = typeof args?.description === 'string' ? args.description.trim() : '';
  if (description) return description;
  const pick = (...values) => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim().length > 0) return value.trim();
      if (Array.isArray(value) && typeof value[0] === 'string' && value[0].trim().length > 0) return value[0].trim();
    }
    return '';
  };
  switch (name) {
    case 'run_code':
    case 'bash':
    case 'pwsh':
      // Only the agent's description is shown for code and shell calls: the
      // concrete command or snippet is implementation detail the card omits.
      return '';
    case 'read':
    case 'read_image':
    case 'write':
    case 'edit':
    case 'apply_patch':
      return pick(args?.file_path, args?.path);
    case 'grep':
    case 'glob':
      return pick(args?.pattern);
    case 'web_search':
      return pick(args?.queries, args?.query);
    case 'web_fetch':
      return pick(args?.url);
    case 'skill':
      return pick(args?.name);
    case 'ask_user_question':
      return pick(args?.questions?.[0]?.header, args?.questions?.[0]?.question);
    case 'subagent':
    case 'subagent_codex':
      return pick(args?.description, args?.prompt);
    case 'mnemon_recall':
    case 'mnemon_document_search':
    case 'dshm_search':
      return pick(args?.query);
    case 'working_directory':
      return pick(args?.cd);
    case 'schedule_create':
    case 'schedule_edit':
      return pick(args?.title);
    case 'todo_write':
      return Array.isArray(args?.todos) ? `${args.todos.length} 项` : '';
    default:
      return '';
  }
}

/**
 * First non-empty line of a text.
 * @param {string} text - source.
 * @returns {string} first line.
 */
function firstLine(text) {
  return String(text ?? '').split('\n').find((line) => line.trim().length > 0)?.trim() ?? '';
}

/**
 * Truncate with an ellipsis.
 * @param {string} text - source.
 * @param {number} limit - maximum characters.
 * @returns {string} possibly truncated text.
 */
function truncate(text, limit) {
  const value = String(text ?? '');
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

/**
 * Short form of a session id for display.
 * @param {string} sessionId - full id.
 * @returns {string} last 8 characters.
 */
export function shortId(sessionId) {
  const value = String(sessionId ?? '');
  return value.length <= 12 ? value : value.slice(-12);
}

/**
 * Format a duration for humans.
 * @param {number} ms - milliseconds.
 * @returns {string} e.g. `1m 12s`.
 */
export function formatDuration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

/**
 * Count a provider token field, treating absent or malformed values as zero.
 * @param {number|undefined} value - reported count.
 * @returns {number} a non-negative integer.
 */
function tokenCount(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/**
 * Format a token count compactly.
 * @param {number} count - tokens.
 * @returns {string} e.g. `999`, `12.3k`, `3.2M`.
 */
export function formatTokens(count) {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count < 1000) return String(Math.round(count));
  // Rounding at the top of a unit may carry into the next one (999.96k → 1.0M).
  const kilo = count / 1000;
  if (kilo < 999.5) return `${scaledUnit(kilo)}k`;
  const mega = count / 1_000_000;
  if (mega < 999.5) return `${scaledUnit(mega)}M`;
  return `${scaledUnit(count / 1_000_000_000)}B`;
}

/**
 * One decimal below 100 units, integer above — the same compact rule the DSH
 * Web usage pills use, so a card number can be cross-checked against them.
 * @param {number} value - count in the chosen unit.
 * @returns {string} formatted value without its unit.
 */
function scaledUnit(value) {
  return value >= 100 ? String(Math.round(value)) : String(Math.round(value * 10) / 10);
}

/**
 * Cache-hit share of a turn's billed prompt input, as footer text.
 *
 * A partial hit never rounds up to 100%: when integer rounding would read 100,
 * the label keeps one decimal instead (e.g. `99.9%`).
 * @param {{ billedInputTokens: number, cacheReadTokens: number }} usage - turn totals.
 * @returns {string|null} e.g. `缓存 96%`, or null when the turn read no prompt.
 */
export function cacheHitLabel(usage) {
  if (!usage || usage.billedInputTokens <= 0) return null;
  if (usage.cacheReadTokens >= usage.billedInputTokens) return '缓存 100%';
  const percent = (usage.cacheReadTokens / usage.billedInputTokens) * 100;
  const rounded = Math.round(percent);
  const text = rounded < 100 ? String(rounded) : (Math.floor(percent * 10) / 10).toFixed(1);
  return `缓存 ${text}%`;
}

export default CardController;
