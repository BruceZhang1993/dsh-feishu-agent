/**
 * Conversation → agent lifecycle.
 *
 * One conversation owns at most one DSH agent. The hard parts this module
 * owns:
 *
 *  - **Identity.** A conversation's DSH session id is minted once and stored,
 *    so a restart resumes the same session (the DSH log is the context).
 *  - **Teardown.** The `AgentHandle` this module received is the only
 *    capability that can dispose that agent, so the handle — not the session
 *    id — is what gets tracked.
 *  - **Card wiring.** Every turn gets a `TurnView`, a CardKit card entity, and
 *    a throttled writer. Events are folded by session id, so a session bound
 *    to two cards (a turn plus a follow-up) still routes correctly.
 *
 * @module dsh-feishu-agent/session/manager
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CardController, TurnView, renderCard } from '../card/renderer.js';
import { resolveTemplate, templateNeedsFile } from '../card/template.js';

/** Cap on retained turn records, so a long-lived process cannot grow forever. */
const MAX_CONCURRENT_TURNS = 64;

/**
 * The official user-message factory, when the runtime exposes it.
 *
 * `createUserMessage` mints a stable id and freezes the message; a hand-built
 * literal works for dispatch but loses that identity discipline, so it is used
 * only as a fallback when the package cannot be resolved.
 *
 * @type {((input: object) => object) | null}
 */
let createUserMessageFactory = null;

/**
 * Name of the prompt section carrying the card reply convention.
 *
 * Scoped to this plugin's own agents: a global registration would instruct
 * every session in the deployment to end replies with a block only Feishu
 * renders.
 */
const PROMPT_SECTION = 'feishu-agent:reply-convention';

/** Name of the prompt section carrying the deployment-authored instructions. */
const PROMPT_CUSTOM_SECTION = 'feishu-agent:deployment-prompt';
try {
  const llm = await import('@deepseek-ai/dsh-llm');
  if (typeof llm.createUserMessage === 'function') createUserMessageFactory = llm.createUserMessage;
} catch {
  /* fall through to the literal builder */
}

/* Cap on retained turn records, so a long-lived process cannot grow forever. */

/**
 * Owns every live conversation and turn.
 */
export class ConversationManager {
  /**
   * @param {object} options - wiring.
   * @param {object} options.ctx - plugin context.
   * @param {object} options.config - live config refs.
   * @param {import('./registry.js').SessionRegistry} options.registry - binding store.
   * @param {string} options.storeDir - plugin data directory.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} options.log - logger.
   * @param {(message: string) => void} options.warn - warning sink.
   */
  constructor({ ctx, config, registry, storeDir, log, warn, replyConvention }) {
    this.ctx = ctx;
    this.config = config;
    this.registry = registry;
    this.storeDir = storeDir;
    this.log = log;
    this.warn = warn;

    /** @type {Map<string, { handle: object, agent: object }>} */
    this.live = new Map();
    /** sessionId → the last Feishu context handed to the model. */
    this.lastContext = new Map();
    /** chatId → { mode, name }, shared with the reply router. */
    this.chatInfoCache = new Map();
    /** @type {Map<string, object>} sessionId → active turn record */
    this.turns = new Map();
    /** @type {import('../approval/bridge.js').ApprovalBridge|null} */
    this.approvals = null;
    this.disposers = [];
    this.models = null;
  }

  /** Restore state that needs an await, then subscribe to agent events. */
  async load() {
    this.disposers.push(this.ctx.on('session/event', (session, event) => this.onSessionEvent(session, event)));
    this.disposers.push(this.ctx.on('agent/assistant-stream', ({ agent, frame }) => this.onStreamFrame(agent, frame)));
    this.disposers.push(this.ctx.on('agent/status', ({ agent, status }) => this.onAgentStatus(agent, status)));
    this.disposers.push(this.ctx.on('agent/error', ({ agent, error }) => this.onAgentError(agent, error)));
    // Backfill ownership for conversations created before this ran, without
    // making the connection wait on session-persistence reads.
    void this.attachStoredSessions();
  }

  /**
   * Attach the approval bridge so a waiting turn can be annotated.
   * @param {import('../approval/bridge.js').ApprovalBridge} bridge - approval bridge.
   */
  attachApprovals(bridge) {
    this.approvals = bridge;
  }

  /** Tear everything down. */
  async disposeAll() {
    for (const dispose of this.disposers) {
      try {
        dispose();
      } catch {
        /* ignore */
      }
    }
    this.disposers = [];
    for (const key of [...this.live.keys()]) {
      // Stop the agents, keep the mappings: the binding is the only record that
      // a chat owns a DSH session, and losing it on every plugin reload is what
      // detached conversations (and orphaned their sessions) before.
      await this.release(key, { dispose: true, quiet: true, keepBinding: true });
    }
    this.turns.clear();
  }

  // ── workspaces, models, presets ─────────────────────────────────────────

  /**
   * Default workspace for a new conversation.
   * @returns {string} absolute directory, or '' for the DSH default.
   */
  defaultWorkspace() {
    const configured = this.config.session.workspace.get();
    return typeof configured === 'string' && configured.length > 0 ? configured : '';
  }

  /**
   * Resolve the effective workspace for one conversation.
   * @param {{ workspace?: string }} binding - stored binding.
   * @returns {string} absolute directory, or '' for the DSH default.
   */
  workspaceFor(binding) {
    if (binding?.workspace) return binding.workspace;
    const configured = this.defaultWorkspace();
    if (configured) return configured;
    return this.ctx.workingDirectory?.defaultDirectory ?? process.cwd();
  }

  /**
   * List the models the deployment can route to.
   *
   * Reads the live registry rather than DSH's configured default so `/model`
   * shows what will actually dispatch; a provider whose adapter is missing is
   * skipped instead of offered and then failing.
   *
   * @returns {Promise<Array<{ index: number, label: string, provider: string, model: string }>>}
   */
  async availableModels() {
    if (this.models) return this.models;
    const llm = this.ctx.get?.('llm');
    const listed = [];
    if (llm && typeof llm.listProviders === 'function') {
      try {
        const providers = await llm.listProviders();
        for (const provider of providers ?? []) {
          const id = typeof provider === 'string' ? provider : provider?.id ?? provider?.name;
          if (!id) continue;
          try {
            const models = await llm.listModels(id);
            for (const model of models ?? []) {
              const modelId = typeof model === 'string' ? model : model?.id ?? model?.model;
              if (!modelId) continue;
              listed.push({ provider: id, model: modelId, label: `${id}/${modelId}` });
            }
          } catch {
            /* a provider that cannot enumerate is simply not offered */
          }
        }
      } catch (error) {
        this.warn(`feishu-agent: cannot enumerate models (${error?.message ?? error})`);
      }
    }
    this.models = listed.map((entry, index) => ({ ...entry, index: index + 1 }));
    return this.models;
  }

  /**
   * Resolve a `/model` argument to a concrete route.
   * @param {string} arg - index, `provider/model`, or bare model id.
   * @returns {Promise<{ provider: string, model: string } | null>} the route.
   */
  async resolveModelChoice(arg) {
    const value = String(arg ?? '').trim();
    if (value.length === 0) return null;
    const models = await this.availableModels();
    if (/^\d+$/.test(value)) {
      const entry = models.find((candidate) => candidate.index === Number(value));
      return entry ? { provider: entry.provider, model: entry.model } : null;
    }
    if (value.includes('/')) {
      const [provider, ...rest] = value.split('/');
      const model = rest.join('/');
      const exact = models.find((entry) => entry.provider === provider && entry.model === model);
      return exact ? { provider: exact.provider, model: exact.model } : { provider, model };
    }
    const byModel = models.find((entry) => entry.model === value);
    if (byModel) return { provider: byModel.provider, model: byModel.model };
    const current = this.ctx.get?.('agentDefaultModel')?.currentSelection?.();
    if (current?.provider) return { provider: current.provider, model: value };
    return null;
  }

  /**
   * List the agent presets available to this deployment.
   * @returns {Promise<Array<{ index: number, id: string, name: string }>>}
   */
  async availablePresets() {
    const presets = this.ctx.get?.('agentPresets');
    if (!presets || typeof presets.list !== 'function') return [];
    try {
      const list = await presets.list();
      return (list ?? []).map((preset, index) => ({ index: index + 1, id: preset.id, name: preset.name ?? '' }));
    } catch (error) {
      this.warn(`feishu-agent: cannot list presets (${error?.message ?? error})`);
      return [];
    }
  }

  /**
   * Resolve a `/preset` argument.
   * @param {string} arg - index or id.
   * @returns {Promise<string|null>} the preset id.
   */
  async resolvePresetChoice(arg) {
    const value = String(arg ?? '').trim();
    if (value.length === 0) return null;
    const presets = await this.availablePresets();
    if (/^\d+$/.test(value)) {
      const entry = presets.find((candidate) => candidate.index === Number(value));
      return entry ? entry.id : null;
    }
    return presets.some((entry) => entry.id === value) ? value : null;
  }

  // ── bindings ────────────────────────────────────────────────────────────

  /**
   * Create a fresh binding for one conversation, evicting when at capacity.
   * @param {object} event - inbound event.
   * @param {object} conversation - conversation identity.
   * @returns {object} the stored binding.
   */
  async createBinding(event, conversation) {
    const limit = this.config.session.maxSessions.get();
    if (this.registry.size >= limit) {
      const evicted = this.registry.evictOldest(conversation.key);
      if (evicted) await this.release(evicted.key, { dispose: true, quiet: true });
    }
    const now = Date.now();
    const binding = this.registry.set({
      key: conversation.key,
      sessionId: `session-${randomUUID()}`,
      kind: conversation.kind,
      chatId: conversation.chatId,
      threadId: conversation.threadId,
      ownerOpenId: conversation.ownerOpenId,
      workspace: this.defaultWorkspace(),
      provider: this.config.session.provider.get(),
      model: this.config.session.model.get(),
      reasoningEffort: this.config.session.reasoningEffort.get(),
      agentPreset: this.config.session.agentPreset.get(),
      verbose: true,
      createdAt: now,
      lastActiveAt: now,
      turnCount: 0,
    });
    return binding;
  }

  /**
   * Re-key a conversation onto the topic its first reply created.
   *
   * The first @ in a topic group has no thread id — the topic does not exist
   * yet — so it starts under the root-message key. Once the reply opens the
   * topic, later messages there carry `thread_id` and would otherwise look like
   * a brand new conversation. Moving the binding keeps one session across the
   * boundary; the root key stays as an alias so a reply that still names the
   * original message resolves too.
   *
   * @param {string} fromKey - the root-message conversation key.
   * @param {string} threadId - the topic the reply created.
   * @returns {void}
   */
  adoptTopic(fromKey, threadId) {
    const binding = this.registry.get(fromKey);
    if (!binding) return;
    const threadKey = `thread:${threadId}`;
    if (threadKey === fromKey) return;
    const existing = this.registry.get(threadKey);
    if (existing && existing.sessionId !== binding.sessionId) {
      // Another session already owns this topic; keep both rather than stealing.
      this.warn(`feishu-agent: topic ${threadId} already belongs to another conversation`);
      return;
    }
    const live = this.live.get(fromKey);
    this.registry.set({
      ...binding,
      key: threadKey,
      kind: 'thread',
      threadId,
      lastActiveAt: Date.now(),
    });
    if (live) {
      this.live.delete(fromKey);
      this.live.set(threadKey, live);
    }
    this.registry.delete(fromKey);
  }

  /**
   * Get the conversation's binding, creating one when absent.
   * @param {object} event - inbound event.
   * @param {object} conversation - conversation identity.
   * @returns {Promise<object>} the binding.
   */
  async ensureBinding(event, conversation) {
    return this.registry.get(conversation.key) ?? (await this.createBinding(event, conversation));
  }

  /**
   * Where a response should be threaded.
   *
   * `reply_in_thread` is only meaningful in a topic-capable group; in a direct
   * message it produces a surprising extra topic, and in an ordinary group it
   * is rejected. So the flag follows the conversation kind, and a group reply
   * quotes the triggering message instead.
   *
   * @param {object} event - inbound event.
   * @returns {Promise<{ replyTo: string, replyInThread: boolean }>} routing.
   */
  async replyRouting(event) {
    if (event.chatType === 'p2p') return { replyTo: '', replyInThread: false };
    // Already inside a topic: stay in it.
    if (event.threadId) return { replyTo: event.messageId, replyInThread: true };
    // A fresh @ in a group should open a topic, but only a topic-capable group
    // accepts `reply_in_thread`; an ordinary group rejects the flag outright,
    // so the mode decides and a plain quoting reply is the fallback.
    const mode = await this.feishu?.getChatMode?.(event.chatId);
    return { replyTo: event.messageId, replyInThread: mode === 'topic', opensTopic: mode === 'topic' };
  }

  // ── tasks ───────────────────────────────────────────────────────────────

  /**
   * Deliver one task to the conversation's agent, creating the agent and its
   * progress card when needed.
   *
   * @param {object} event - inbound event.
   * @param {object} conversation - conversation identity.
   * @param {string} text - the user's request.
   * @returns {Promise<void>}
   */
  async dispatchTask(event, conversation, text) {
    const binding = await this.ensureBinding(event, conversation);
    this.registry.update(binding.key, { lastActiveAt: Date.now(), turnCount: binding.turnCount + 1 });

    // One live card per session: a second message under `steer` joins the
    // running turn instead of orphaning a card that can never finish.
    this.supersedeTurn(binding.sessionId);

    const view = new TurnView({
      sessionId: binding.sessionId,
      requestText: text,
      modelLabel: labelFor(binding),
      workspaceLabel: this.workspaceFor(binding),
    });
    view.pushStep({ icon: '📨', label: '收到请求' });
    const template = await this.loadTemplate();

    let cardId = '';
    let messageId = '';
    let opening = null;
    try {
      const routing = await this.replyRouting(event);
      const card = await this.openCard(event, view, template, routing);
      cardId = card.cardId;
      messageId = card.messageId;
      opening = { routing, threadId: card.threadId };
    } catch (error) {
      this.warn(`feishu-agent: cannot open progress card (${error?.message ?? error}); the turn continues without one`);
    }
    // A reply that opened a topic makes later messages in it carry a thread id,
    // which is a different conversation key. Move the binding so the topic keeps
    // talking to the session the first @ started.
    if (opening?.routing?.opensTopic && opening.threadId) {
      this.adoptTopic(binding.key, opening.threadId);
    }

    const turn = {
      key: binding.key,
      chatId: event.chatId,
      threadId: event.threadId,
      messageId: event.messageId,
      sessionId: binding.sessionId,
      view,
      template,
      cardConfig: this.config.card,
      cardId,
      cardMessageId: messageId,
      controller: null,
      startedAt: Date.now(),
    };

    if (cardId) {
      turn.controller = new CardController({
        write: async (next) => {
          if (!this.feishu) return;
          await this.feishu.updateCardEntity(cardId, next);
        },
        onError: (error) => this.warn(`feishu-agent: card update failed (${error?.message ?? error})`),
        intervalMs: () => this.config.card.updateIntervalMs.get(),
      });
    }

    this.turns.set(binding.sessionId, turn);
    if (this.turns.size > MAX_CONCURRENT_TURNS) this.pruneFinishedTurns();
    if (turn.controller) turn.controller.schedule(renderCard(view, template, this.config.card));

    const entry = await this.ensureAgent(binding, text);
    if (!entry) {
      view.finish({ kind: 'error', error: { message: '无法创建 Agent，请检查 DSH 的模型配置。' } });
      this.finishTurn(turn);
      return;
    }

    const busyMode = this.config.session.busyMode.get();
    const running = entry.agent.status === 'running';
    if (running && busyMode === 'reject') {
      view.annotate('会话正在执行上一个任务，请稍候或发送 /stop', 'queued');
      this.finishTurn(turn);
      await this.postNote(event, '⏳ 当前会话正在执行上一个任务。等它结束、或发送 /stop 后重试。');
      return;
    }

    this.applyModelTo(binding, entry.agent);
    await this.refreshChatInfo(event.chatId);
    this.primeConversationContext(entry.agent, event, binding, entry);
    const message = createUserMessage(text);
    if (running && busyMode === 'steer') {
      entry.agent.steer(message);
      view.annotate('已插入当前任务（steer）', 'running');
      this.schedule(turn);
      return;
    }
    entry.agent.followup(message);
  }

  /**
   * Create the progress card entity and send it.
   * @param {object} event - inbound event.
   * @param {import('../card/renderer.js').TurnView} view - the turn the card renders.
   * @param {object} template - resolved card template.
   * @returns {Promise<{ cardId: string, messageId: string }>} card identity.
   */
  async openCard(event, view, template, routing = null) {
    if (!this.feishu) throw new Error('feishu: not connected');
    const card = renderCard(view, template, this.config.card);
    const cardId = await this.feishu.createCardEntity(card);
    routing = routing ?? (await this.replyRouting(event));
    const sent = await this.feishu.sendMessage(event.chatId, {
      cardId,
      replyTo: routing.replyTo,
      replyInThread: routing.replyInThread,
    });
    return { cardId, messageId: sent.messageId, threadId: sent.threadId ?? '' };
  }

  /**
   * Close out a still-open card for a session before a new one takes its place.
   *
   * Under `steer` a second message joins the running turn, so the previous
   * card would otherwise stay "running" forever with nobody driving it.
   *
   * @param {string} sessionId - the session whose previous card is superseded.
   */
  supersedeTurn(sessionId) {
    const previous = this.turns.get(sessionId);
    if (!previous) return;
    this.turns.delete(sessionId);
    if (!previous.controller) return;
    previous.view.annotate('已合并到新的卡片', 'stopped');
    const card = renderCard(previous.view, previous.template, this.config.card);
    void previous.controller.finish(card).catch(() => {});
  }

  /**
   * Resolve the card template to render from.
   *
   * Rendering is synchronous and runs on every card update, so a file template
   * is read once here and handed to the renderer as text. A read failure is a
   * warning, never a failed turn.
   *
   * @returns {Promise<object>} card template document.
   */
  async loadTemplate() {
    let text;
    if (templateNeedsFile(this.config.card)) {
      const name = this.config.card.template.get();
      const target = name.startsWith('/') ? name : join(this.storeDir, name);
      try {
        text = await readFile(target, 'utf8');
      } catch (error) {
        this.warn(`feishu-agent: cannot read card template "${name}" (${error?.message ?? error}); using the default template`);
        text = '';
      }
    }
    return resolveTemplate(this.config.card, (message) => this.warn(message), () => text ?? '');
  }

  /**
   * Send one short plain-text note into the conversation's thread.
   * @param {object} event - inbound event.
   * @param {string} text - note text.
   * @returns {Promise<void>}
   */
  async postNote(event, text) {
    if (!this.feishu) return;
    const routing = await this.replyRouting(event);
    try {
      await this.feishu.sendMessage(event.chatId, { text, replyTo: routing.replyTo, replyInThread: routing.replyInThread });
    } catch (error) {
      this.warn(`feishu-agent: note failed (${error?.message ?? error})`);
    }
  }

  // ── agent creation ──────────────────────────────────────────────────────

  /**
   * Get or create the live agent for one binding.
   *
   * Resuming a stored session keeps its whole history; creating a fresh agent
   * on the stored id is only correct when the log genuinely does not exist.
   *
   * @param {object} binding - stored binding.
   * @returns {Promise<{ handle: object, agent: object } | null>} the live entry.
   */
  async ensureAgent(binding, requestText = '') {
    const existing = this.live.get(binding.key);
    if (existing) return existing;

    const agents = this.ctx.agents;
    if (!agents?.create) {
      this.warn('feishu-agent: the agents service is unavailable');
      return null;
    }

    const cwd = this.workspaceFor(binding);
    // The sidebar groups Sessions by Workspace, so a Session created outside a
    // registered directory is invisible there even though it exists and runs.
    await this.ensureWorkspace(cwd);
    const meta = { cwd };
    const options = this.agentOptionsFor(binding);
    const preset = binding.agentPreset || this.config.session.agentPreset.get();
    const contextSlot = { text: '' };
    const setup = await this.setupFor(preset, contextSlot);

    let handle;
    try {
      handle = await agents.resume({ resumeSessionId: binding.sessionId, agentOptions: options, setup });
    } catch (error) {
      this.log('info', `feishu-agent: resume ${binding.sessionId} failed (${error?.message ?? error}); creating a fresh session`);
      try {
        handle = await agents.create({
          sessionId: binding.sessionId,
          agentOptions: options,
          meta: preset ? { ...meta, agentPreset: preset } : meta,
          setup,
        });
      } catch (createError) {
        this.warn(`feishu-agent: cannot create agent for ${binding.key} (${createError?.message ?? createError})`);
        return null;
      }
    }

    const entry = { handle, agent: handle.agent, contextSlot };
    this.applyTitle(entry.agent, requestText);
    // A Session created outside the Workspace browser is not accounted for in
    // any workspace, and the sidebar therefore files it under "Ungrouped".
    // Attaching is what puts it under the directory it actually ran in.
    await this.attachToWorkspace(entry.agent.id, cwd);
    this.live.set(binding.key, entry);
    return entry;
  }

  /**
   * Make sure the Session's directory is a registered Workspace.
   *
   * A Session created by this plugin only appears in the DSH sidebar when its
   * `cwd` matches a registered Workspace, because the browser groups by
   * Workspace. Registering the directory is therefore part of making the
   * Session reachable from the UI, not a cosmetic step.
   *
   * @param {string} cwd - absolute working directory.
   * @returns {Promise<void>}
   */
  async ensureWorkspace(cwd) {
    const registry = this.ctx.get?.('workspaceRegistry');
    if (!registry || typeof registry.create !== 'function' || !cwd) return;
    try {
      await mkdir(cwd, { recursive: true });
      const existing = typeof registry.resolveByPath === 'function' ? await registry.resolveByPath(cwd) : undefined;
      if (!existing) await registry.create(cwd);
    } catch (error) {
      // A missing/denied directory must not fail the turn; the Session simply
      // stays outside the sidebar grouping.
      this.warn(`feishu-agent: cannot register workspace "${cwd}" (${error?.message ?? error})`);
    }
  }

  /**
   * Account a Session under the Workspace that owns its directory.
   *
   * The registry keeps an explicit ownership list per workspace; the sidebar's
   * grouping reads that list, not the session header. A Session created by
   * anything other than the Workspace browser is missing from it, so it shows
   * up under "Ungrouped" (or not at all) even though its cwd is right.
   *
   * @param {string} sessionId - the session to account.
   * @param {string} cwd - its working directory.
   * @returns {Promise<void>}
   */
  async attachToWorkspace(sessionId, cwd) {
    const registry = this.ctx.get?.('workspaceRegistry');
    if (!registry || typeof registry.resolveByPath !== 'function' || !cwd) return;
    try {
      const workspace = await registry.resolveByPath(cwd);
      if (!workspace || typeof workspace.attachSession !== 'function') return;
      await workspace.attachSession(sessionId);
    } catch (error) {
      this.warn(`feishu-agent: cannot attach session ${sessionId} to workspace "${cwd}" (${error?.message ?? error})`);
    }
  }

  /**
   * Account every stored conversation's Session, for ones created before this
   * plugin attached them. Runs after startup so a reconnect does not wait on
   * session-persistence reads.
   *
   * @returns {Promise<void>}
   */
  async attachStoredSessions() {
    for (const binding of this.registry.list()) {
      const cwd = this.workspaceFor(binding);
      if (cwd) await this.attachToWorkspace(binding.sessionId, cwd);
    }
  }

  /**
   * Give the Session a durable, source-identifying title.
   *
   * A pinned title is what makes the row recognizable in the sidebar and in the
   * header, and the `飞书` prefix is the marker the client decorates the row
   * with. It is written once, on creation; renaming later is the user's call.
   *
   * @param {object} agent - the live agent.
   * @param {string} requestText - the first request, used as a title hint.
   * @returns {void}
   */
  applyTitle(agent, requestText) {
    const service = this.ctx.get?.('sessionTitle');
    if (!service || typeof service.rename !== 'function') return;
    if (typeof service.get === 'function' && service.get(agent.session)) return;
    try {
      service.rename(agent.session, sessionTitleFor(requestText));
    } catch (error) {
      this.warn(`feishu-agent: cannot set the session title (${error?.message ?? error})`);
    }
  }

  /**
   * Build the pre-publication setup that composes the agent preset.
   *
   * The preset must be joined inside `setup`, because only there is the scope
   * still unpublished, so a failed composition rolls the creation back.
   *
   * @param {string} presetId - preset id, or '' for the deployment default.
   * @returns {Promise<((agentCtx: object) => Promise<void>) | undefined>} setup callback.
   */
  async setupFor(presetId, contextSlot) {
    const presets = this.ctx.get?.('agentPresets');
    let resolved = '';
    if (presets && typeof presets.mount === 'function') {
      resolved = presetId;
      if (!resolved) {
        try {
          const fallback = await presets.resolve(undefined);
          resolved = fallback?.id ?? '';
        } catch {
          resolved = '';
        }
      }
    }
    return async (agentCtx) => {
      if (resolved) await presets.mount(agentCtx, resolved);
      this.registerContext(agentCtx, contextSlot);
    };
  }

  /**
   * Register the Feishu conversation facts as prompt context.
   *
   * Prompt context reaches the model without entering the transcript. Injecting
   * a background message instead put a visible user bubble in the conversation,
   * which is noise to a reader and would be replayed as if it were something
   * the user said.
   *
   * The provider reads a slot the bridge updates before each turn: the assembly
   * receives no Session identity, but this registration is scoped to exactly
   * one agent, so the closure is that agent's own context.
   *
   * @param {object} agentCtx - the agent's context.
   * @param {{ text: string }} contextSlot - mutable text holder for this agent.
   * @returns {void}
   */
  registerContext(agentCtx, contextSlot) {
    if (!contextSlot) return;
    const prompt = agentCtx.get?.('systemPrompt') ?? agentCtx.systemPrompt;
    if (!prompt || typeof prompt.context !== 'function') return;
    const base = typeof prompt.getContextOrder === 'function' ? prompt.getContextOrder('WEB_SURFACE') : 210;
    try {
      agentCtx.effect(
        () =>
          prompt.context({
            name: 'feishu-conversation',
            order: base + 1,
            text: () => contextSlot.text,
          }),
        'feishu-agent: conversation context',
      );
    } catch (error) {
      this.warn(`feishu-agent: cannot register conversation context (${error?.message ?? error})`);
    }
    // The reply convention belongs to this plugin's own agents only. Registering
    // it globally told every session in the deployment — including the ones in
    // the browser UI — to end each reply with a card block that only Feishu
    // renders, which is pure noise everywhere else.
    // Deployment-authored instructions, read live at assembly time so editing
    // them applies to the next turn rather than needing a new Agent.
    if (typeof prompt.section === 'function') {
      try {
        const customOrder =
          typeof prompt.getSectionOrder === 'function' ? prompt.getSectionOrder('STRUCTURED_OUTPUT') + 2 : 1001;
        agentCtx.effect(
          () =>
            prompt.section({
              name: PROMPT_CUSTOM_SECTION,
              order: customOrder,
              text: () => String(this.config.session.prompt.get() ?? '').trim(),
            }),
          'feishu-agent: deployment prompt',
        );
      } catch (error) {
        this.warn(`feishu-agent: cannot register the deployment prompt (${error?.message ?? error})`);
      }
    }
    if (!this.replyConvention || typeof prompt.section !== 'function') return;
    try {
      const convention = this.replyConvention();
      const order =
        typeof prompt.getSectionOrder === 'function' ? prompt.getSectionOrder('STRUCTURED_OUTPUT') + 1 : 1000;
      agentCtx.effect(
        () => prompt.section({ name: PROMPT_SECTION, order, text: convention }),
        'feishu-agent: reply convention',
      );
    } catch (error) {
      this.warn(`feishu-agent: cannot register the reply convention (${error?.message ?? error})`);
    }
  }

  /**
   * Options for one conversation's agent (route fallback at creation time).
   * @param {object} binding - stored binding.
   * @returns {object} agent options.
   */
  agentOptionsFor(binding) {
    const provider = binding.provider || this.config.session.provider.get();
    const model = binding.model || this.config.session.model.get();
    const effort = binding.reasoningEffort || this.config.session.reasoningEffort.get();
    const options = {};
    if (provider) options.provider = provider;
    if (model) options.model = model;
    if (effort) options.reasoningEffort = effort;
    return options;
  }

  /**
   * Re-apply the conversation's route to a live agent.
   *
   * `agent.model.select()` records the choice durably, so a resumed session
   * continues with the same model instead of silently reverting.
   *
   * @param {object} binding - stored binding.
   * @param {object} agent - live agent.
   */
  applyModelTo(binding, agent) {
    const provider = binding.provider || this.config.session.provider.get();
    const model = binding.model || this.config.session.model.get();
    if (!provider || !model) return;
    const effort = binding.reasoningEffort || this.config.session.reasoningEffort.get();
    const current = agent.model?.current?.();
    if (current && current.provider === provider && current.model === model && (current.reasoningEffort ?? '') === (effort ?? '')) {
      return;
    }
    try {
      agent.model?.select?.({
        provider,
        model,
        ...(effort ? { reasoningEffort: effort } : {}),
      });
    } catch (error) {
      this.warn(`feishu-agent: cannot select model (${error?.message ?? error})`);
    }
  }

  /**
   * Switch one conversation's stored model and apply it to the live agent.
   * @param {string} key - conversation key.
   * @param {{ provider: string, model: string }} choice - resolved route.
   * @returns {Promise<void>}
   */
  async applyModel(key, choice) {
    this.registry.update(key, { provider: choice.provider, model: choice.model });
    const entry = this.live.get(key);
    if (entry) this.applyModelTo(this.registry.get(key), entry.agent);
  }

  /**
   * Switch one conversation's thinking effort.
   * @param {string} key - conversation key.
   * @param {string} effort - reasoning effort id, or '' for the adapter default.
   * @returns {Promise<void>}
   */
  async applyReasoning(key, effort) {
    this.registry.update(key, { reasoningEffort: effort });
    const entry = this.live.get(key);
    if (entry) this.applyModelTo(this.registry.get(key), entry.agent);
  }

  /**
   * Switch one conversation's workspace.
   *
   * A DSH session's `cwd` is fixed at creation, so this only succeeds while
   * the conversation has not started a turn; otherwise the honest answer is
   * "open a new conversation".
   *
   * @param {string} key - conversation key.
   * @param {string} path - absolute directory.
   * @returns {Promise<boolean>} whether the switch was applied.
   */
  async applyWorkspace(key, path) {
    const binding = this.registry.get(key);
    if (!binding) return false;
    try {
      const info = await stat(path);
      if (!info.isDirectory()) return false;
    } catch {
      return false;
    }
    if (binding.turnCount > 0 && this.live.has(key)) return false;
    this.registry.update(key, { workspace: path });
    return true;
  }

  // ── event folding ───────────────────────────────────────────────────────

  /**
   * Tell the agent which Feishu conversation it is answering.
   *
   * A session started from a chat otherwise has no idea it is on Feishu, who is
   * asking, or whether other people can see the reply — which changes how much
   * detail is safe to write. The context is injected as model-facing background
   * rather than prepended to the request, so the user's own message stays
   * exactly what they typed.
   *
   * Injected only when it changed: the same chat and sender across consecutive
   * turns would otherwise add the same paragraph every time.
   *
   * @param {object} agent - the live agent.
   * @param {object} event - the inbound event.
   * @param {object} binding - the conversation binding.
   * @returns {Promise<void>}
   */
  /**
   * Refresh the cached facts about a chat before the turn is assembled.
   *
   * The reply router already reads them, but it runs after the card is opened;
   * the prompt context needs them before the turn starts. The client caches, so
   * this is one call per chat, not per turn.
   *
   * @param {string} chatId - target chat.
   * @returns {Promise<void>}
   */
  async refreshChatInfo(chatId) {
    if (!chatId || this.chatInfoCache.has(chatId)) return;
    try {
      const info = await this.feishu?.getChatInfo?.(chatId);
      if (info) this.chatInfoCache.set(chatId, info);
    } catch (error) {
      this.warn(`feishu-agent: cannot read chat info for ${chatId} (${error?.message ?? error})`);
    }
  }

  primeConversationContext(agent, event, binding, entry) {
    if (this.config.session.context.enabled.get() !== true) return;
    const slot = entry?.contextSlot;
    if (!slot) return;
    const info = this.chatInfoCache.get(event.chatId);
    const text = feishuContextText({
      event,
      chatName: info?.name ?? '',
      chatMode: info?.mode ?? '',
      guidance: this.config.session.context.guidance.get(),
      botName: this.feishu?.botName ?? '',
    });
    // Re-read at assembly time, so the model always sees the conversation the
    // current turn came from, including a different sender in the same topic.
    slot.text = text;
    this.lastContext.set(binding.sessionId, { at: Date.now(), fingerprint: text });
  }


  /**
   * Whether this conversation still holds a live agent.
   * @param {string} key - conversation key.
   * @returns {boolean} live state.
   */
  isLive(key) {
    return this.live.has(key);
  }

  /**
   * Whether one conversation currently runs a turn.
   * @param {string} key - conversation key.
   * @returns {boolean} running state.
   */
  isRunning(key) {
    const binding = this.registry.get(key);
    if (!binding) return false;
    const entry = this.live.get(key);
    return entry?.agent?.status === 'running';
  }

  /**
   * Stop the conversation's active turn.
   * @param {string} key - conversation key.
   * @returns {Promise<boolean>} whether anything was stopped.
   */
  async stop(key) {
    const entry = this.live.get(key);
    if (!entry) return false;
    const binding = this.registry.get(key);
    const turn = binding ? this.turns.get(binding.sessionId) : undefined;
    if (entry.agent.status !== 'running') {
      if (turn) {
        turn.view.annotate('已停止', 'stopped');
        this.schedule(turn);
      }
      return false;
    }
    try {
      entry.agent.cancel({ kind: 'user' });
    } catch (error) {
      this.warn(`feishu-agent: cancel failed (${error?.message ?? error})`);
      return false;
    }
    if (turn) {
      turn.view.annotate('用户已停止', 'stopped');
      this.schedule(turn);
    }
    return true;
  }

  /**
   * Release one conversation: dispose its agent and forget the turn.
   * @param {string} key - conversation key.
   * @param {{ dispose?: boolean, quiet?: boolean, keepBinding?: boolean }} [options] - teardown options.
   * @returns {Promise<void>}
   */
  async release(key, options = {}) {
    const entry = this.live.get(key);
    this.live.delete(key);
    const binding = this.registry.get(key);
    if (binding) {
      const turn = this.turns.get(binding.sessionId);
      if (turn) {
        this.turns.delete(binding.sessionId);
        if (turn.controller) {
          turn.view.annotate('会话已释放', 'stopped');
          const card = renderCard(turn.view, turn.template, this.config.card);
          void turn.controller.finish(card).catch(() => {});
        }
      }
    }
    // `keepBinding` reclaims the agent but keeps the conversation → session
    // link, so the chat resumes the same session later.
    if (options.dispose !== false && options.keepBinding !== true) this.registry.delete(key);
    if (!entry || options.quiet === true) return;
    try {
      await entry.handle.dispose();
    } catch (error) {
      this.warn(`feishu-agent: dispose of ${key} failed (${error?.message ?? error})`);
    }
  }

  /**
   * Resolve the turn record for a session id.
   * @param {string} sessionId - DSH session id.
   * @returns {object|undefined} the turn record.
   */
  turnFor(sessionId) {
    return this.turns.get(sessionId);
  }

  /**
   * Fold one `session/event` into the owning turn.
   * @param {object} session - the session.
   * @param {object} event - the event.
   */
  onSessionEvent(session, event) {
    const turn = this.turns.get(String(session?.id ?? ''));
    if (!turn) return;
    if (event?.type === 'turn/end') {
      turn.view.finish(event.data?.reason);
      this.finishTurn(turn);
      return;
    }
    if (turn.view.applySessionEvent(event)) this.schedule(turn);
  }

  /**
   * Fold one live assistant stream frame into the owning turn.
   * @param {object} agent - the agent.
   * @param {object} frame - stream frame.
   */
  onStreamFrame(agent, frame) {
    const turn = this.turns.get(String(agent?.id ?? ''));
    if (!turn) return;
    if (turn.view.applyStreamFrame(frame)) this.schedule(turn);
  }

  /**
   * Mirror the agent's running state onto the card.
   * @param {object} agent - the agent.
   * @param {string} status - `running` or `idle`.
   */
  onAgentStatus(agent, status) {
    const turn = this.turns.get(String(agent?.id ?? ''));
    if (!turn) return;
    if (status === 'running' && turn.view.status === 'queued') {
      turn.view.status = 'running';
      this.schedule(turn);
    }
  }

  /**
   * Surface an agent error on the card.
   * @param {object} agent - the agent.
   * @param {unknown} error - the failure.
   */
  onAgentError(agent, error) {
    const turn = this.turns.get(String(agent?.id ?? ''));
    if (!turn) return;
    const message = error instanceof Error ? error.message : String(error);
    turn.view.annotate(`执行出错：${message.slice(0, 120)}`, 'failed');
    this.schedule(turn);
  }

  /**
   * Render and queue one turn's card.
   * @param {object} turn - turn record.
   */
  schedule(turn) {
    if (!turn?.controller) return;
    turn.controller.schedule(renderCard(turn.view, turn.template, this.config.card));
  }

  /**
   * Write the final card and retire the controller.
   * @param {object} turn - turn record.
   */
  finishTurn(turn) {
    const card = renderCard(turn.view, turn.template, this.config.card);
    const controller = turn.controller;
    turn.controller = null;
    // Await the final write before dropping the controller: closing first would
    // discard the card state that carries the outcome.
    if (controller) {
      void controller.finish(card).catch(() => {});
    }
    this.approvals?.settleTurn?.(turn.sessionId);
  }

  /** Drop settled turn records so the map cannot grow forever. */
  pruneFinishedTurns() {
    for (const [sessionId, turn] of this.turns) {
      if (turn.controller === null && !this.liveRunning(sessionId)) this.turns.delete(sessionId);
      if (this.turns.size <= MAX_CONCURRENT_TURNS / 2) break;
    }
  }

  /**
   * Whether the session's agent is still running.
   * @param {string} sessionId - session id.
   * @returns {boolean} running state.
   */
  liveRunning(sessionId) {
    const agent = this.ctx.agents?.get?.(sessionId);
    return agent?.status === 'running';
  }

  /**
   * Save inbound message resources into the workspace inbox.
   *
   * `im:resource` is a level-2 (approval-required) scope, so this is opt-in and
   * degrades with a clear report instead of throwing: an image or file without
   * that scope cannot be downloaded at all, and the user is told so rather
   * than the turn silently losing their attachment.
   *
   * @param {object} event - inbound event.
   * @param {object} conversation - conversation identity.
   * @returns {Promise<{ saved: string[], skipped: string[], detail: string }>} what happened.
   */
  async saveAttachments(event, conversation) {
    const result = { saved: [], skipped: [], detail: '' };
    if (this.config.attachments.enabled.get() !== true) {
      result.detail = '附件接收已关闭（attachments.enabled=false）。';
      return result;
    }
    if (!this.feishu?.downloadResource) {
      result.detail = '当前未连接飞书，附件未保存。';
      return result;
    }

    const binding = this.registry.get(conversation.key);
    const workspace = binding ? this.workspaceFor(binding) : this.defaultWorkspace();
    if (!workspace) {
      result.detail = '当前会话没有可用工作区，附件未保存。';
      return result;
    }
    const directory = join(workspace, this.config.attachments.directory.get());
    try {
      await mkdir(directory, { recursive: true });
    } catch (error) {
      result.detail = `无法创建工作区收件目录：${error?.message ?? error}`;
      return result;
    }

    const limit = this.config.attachments.maxBytes.get();
    for (const resource of event.resources ?? []) {
      const fileKey = resource?.fileKey;
      if (!fileKey) continue;
      const name = safeFileName(resource.fileName ?? `${resource.type}-${fileKey.slice(0, 8)}`);
      try {
        const data = await this.feishu.downloadResource(fileKey, resource.type === 'image' ? 'image' : 'file');
        if (!data || data.length === 0) continue;
        if (data.length > limit) {
          result.skipped.push(`${name}（超过 ${Math.round(limit / 1024 / 1024)}MB）`);
          continue;
        }
        const target = join(directory, `${Date.now()}-${name}`);
        await writeFile(target, data);
        result.saved.push(target);
      } catch (error) {
        result.skipped.push(`${name}（${describeResourceError(error)}）`);
      }
    }

    if (result.saved.length === 0 && result.skipped.length > 0) {
      result.detail =
        '下载附件需要飞书权限 im:resource（属于需要管理员审批的权限）。' +
        '若你的应用未开通，请改为把内容贴成文本发送。';
    }
    return result;
  }

  /**
   * Attach the connected Feishu client, so turns can create and update cards.
   * @param {object} client - the Feishu client.
   */
  attachFeishu(client) {
    this.feishu = client;
  }
}

/**
 * Describe the Feishu conversation a turn arrived in.
 *
 * Only facts the bridge actually has are stated; an unknown name or mode is
 * omitted rather than guessed, because a wrong chat name is worse than none.
 *
 * @param {object} input - context facts.
 * @param {object} input.event - the inbound event.
 * @param {string} [input.chatName] - chat display name, when readable.
 * @param {string} [input.chatMode] - `p2p` | `group` | `topic`.
 * @param {string} [input.guidance] - deployment-specific standing instructions.
 * @param {string} [input.botName] - the bot's own display name.
 * @returns {string} the context block.
 */
export function feishuContextText({ event, chatName = '', chatMode = '', guidance = '', botName = '' }) {
  const lines = ['<feishu-conversation>', '这条消息来自飞书机器人对话。'];
  if (botName) lines.push(`机器人：${botName}`);
  const type = event?.chatType === 'p2p'
    ? '私聊'
    : chatMode === 'topic'
      ? '群聊（话题）'
      : '群聊';
  lines.push(`会话类型：${type}`);
  if (chatName) lines.push(`会话名称：${chatName}`);
  lines.push(`会话 ID：${event?.chatId ?? ''}`);
  if (event?.threadId) lines.push(`话题 ID：${event.threadId}`);
  if (event?.senderOpenId) lines.push(`发送者 open_id：${event.senderOpenId}`);
  if (event?.chatType !== 'p2p' && !event?.threadId) {
    // Where the reply lands determines how much context carries over, and the
    // agent cannot infer that from the message itself.
    if (chatMode === 'topic') {
      lines.push('本次 @ 会开启一个新话题，你的回复是该话题的首条内容；此后该话题内的消息属于同一个会话。');
    } else if (chatMode === 'group') {
      lines.push('该群不是话题群，没有话题上下文；每次 @ 都是独立的对话起点。');
    }
  }
  if (event?.chatType !== 'p2p') {
    lines.push('注意：群聊里的回复其他成员可见，不要把只适合提问人看的内容写进回复。');
  }
  const trimmed = String(guidance ?? '').trim();
  if (trimmed) lines.push('', trimmed);
  lines.push('</feishu-conversation>');
  return lines.join('\n');
}

/**
 * The session title for one conversation.
 *
 * The leading `飞书` is both the human-facing source label and the marker the
 * Client half keys on to draw the row glyph, so the two halves name the same
 * fact once.
 *
 * @param {string} requestText - the opening request.
 * @returns {string} a bounded title.
 */
export function sessionTitleFor(requestText) {
  const firstLine = String(requestText ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0) ?? '';
  const summary = firstLine.replace(/\s+/g, ' ').slice(0, 40);
  return summary ? `飞书 · ${summary}` : '飞书会话';
}

/**
 * Label one conversation's model for display.
 * @param {object} binding - stored binding.
 * @returns {string} model label.
 */
function labelFor(binding) {
  if (binding?.model) return binding.model;
  return '';
}

/**
 * Make an attachment name safe for the filesystem.
 * @param {string} name - the sender's file name.
 * @returns {string} a safe basename.
 */
function safeFileName(name) {
  return String(name ?? 'attachment')
    .replaceAll('\\', '/')
    .split('/')
    .at(-1)
    .replace(/[\u0000-\u001f<>:"|?*]/g, '')
    .trim()
    .slice(0, 120) || 'attachment';
}

/**
 * Describe why one resource could not be downloaded.
 * @param {unknown} error - the failure.
 * @returns {string} short cause.
 */
function describeResourceError(error) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/permission|scope|forbidden|403/i.test(message)) return '缺少 im:resource 权限';
  if (/size|too large/i.test(message)) return '文件过大';
  if (/not.?found|404/i.test(message)) return '资源已失效';
  return message.slice(0, 80) || '下载失败';
}

/**
 * Build one user message in the harness's own vocabulary.
 * @param {string} text - the prompt text.
 * @returns {object} user message.
 */
function createUserMessage(text) {
  const input = { content: [{ type: 'text', text }], source: { kind: 'user' } };
  if (createUserMessageFactory) return createUserMessageFactory(input);
  return { role: 'user', ...input };
}

export default ConversationManager;
