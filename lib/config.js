/**
 * Plugin configuration schema.
 *
 * Every field the Settings page can change is `.volatile()`, so a write applies
 * in place instead of restarting the plugin (a restart would tear down the
 * Feishu long connection and every live session mapping).
 *
 * The Feishu connection itself is not configured here: it belongs to the
 * official connector (`@deepseek-ai/dsh-feishu`), which holds the account and the
 * `lark-cli` executable this plugin drives. See `connection.binDir`.
 *
 * @module dsh-feishu-agent/config
 */

import z from '@deepseek-ai/schemastery';

/** Where a new session's working directory comes from. */
const AccessConfig = z.object({
  /** `open` lets anyone reach the bot; `allowlist` only the listed keys. */
  mode: z.union(['open', 'allowlist']).default('open').volatile()
    .description('Who may trigger the bot: everyone, or only the listed users/chats.'),
  /** `feishu:<open_id>` entries; every sender (private or group) must be listed. */
  allowUsers: z.array(z.string()).default([]).volatile()
    .description('Allowed senders, as feishu:<open_id>. In allowlist mode a group @ from someone not listed here is ignored even when the group is listed.'),
  allowChats: z.array(z.string()).default([]).volatile()
    .description('Allowed group chats, as feishu:chat:<chat_id> or a bare chat id. A listed group also needs the sender in allowUsers.'),
  /** Groups not listed still work when open mode is on; this only tightens it. */
  requireMentionInGroup: z.boolean().default(true).volatile()
    .description('Only react to group messages that @ the bot. Turning this off needs the sensitive im:message.group_msg scope.'),
});

/** Session lifecycle limits. */
const SessionConfig = z.object({
  /** Idle minutes before a binding is released (its agent disposed). 0 keeps it forever. */
  idleTimeoutMin: z.natural().default(120).volatile()
    .description('Release a session after this many idle minutes. 0 keeps sessions until the process exits.'),
  /** Upper bound on concurrently live sessions. */
  maxSessions: z.natural().default(20).volatile()
    .description('Maximum concurrently live sessions; further work asks the user to /new or /stop an old one.'),
  /** Default working directory for new sessions; empty falls back to the DSH workspace. */
  workspace: z.string().default('').volatile()
    .description('Default workspace directory for new sessions. Empty uses the DSH default workspace.'),
  /** Default provider/model; empty follows the DSH agent default model. */
  provider: z.string().default('').volatile()
    .description('Default model provider for new sessions. Empty follows the DSH default model.'),
  model: z.string().default('').volatile()
    .description('Default model id for new sessions. Empty follows the DSH default model.'),
  /** Default reasoning effort; empty leaves the adapter default. */
  reasoningEffort: z.string().default('').volatile()
    .description('Default thinking effort for new sessions (low/high/max, depending on the model). Empty uses the adapter default.'),
  /** Agent preset id to compose new sessions from; empty uses the deployment default. */
  agentPreset: z.string().default('').volatile()
    .description('Agent preset to compose IM sessions from. Empty uses the deployment default preset. PTC presets expose run_code details.'),
  /** How a busy session treats a new message. */
  busyMode: z.union(['steer', 'queue', 'reject']).default('steer').volatile()
    .description('What a message does while the session is running: steer the current turn, queue the next turn, or reject it.'),
  /** Standing instructions that apply only to Agents this plugin creates. */
  prompt: z.string().default('').volatile()
    .description('Extra prompt injected only into Agents created by this plugin. Use it for calling conventions; it never reaches other DSH sessions.'),
  /** Treat `prompt` as the complete system prompt instead of an appended section. */
  promptOverride: z.boolean().default(false).volatile()
    .description('Replace the built-in DSH system prompt with the text above for Agents this plugin creates. Tool usage instructions (including the PTC run_code SDK), MCP instructions, file-reference guidance, the Feishu conversation context and the card reply convention are kept. Empty text falls back to appending.'),

  /** Context about the Feishu conversation injected into the session. */
  context: z.object({
    enabled: z.boolean().default(true).volatile()
      .description('Tell the agent which Feishu conversation it is answering: channel, chat type, chat, topic and sender.'),
    guidance: z.string().default('').volatile()
      .description('Extra standing instructions appended to the injected context, for this deployment only.'),
    quoted: z.boolean().default(true).volatile()
      .description('When a message quotes another message, include the quoted content as context so the agent knows what is being replied to.'),
    quotedMaxChars: z.natural().default(1200).volatile()
      .description('Maximum characters of the quoted message kept as context.'),
    forwardMaxChars: z.natural().default(6000).volatile()
      .description('Maximum characters of a merged-forward (chat record) message handed to the agent.'),
  }),
});

/** Card rendering. */
const CardConfig = z.object({
  /** Show the tool-call panel. */
  showTools: z.boolean().default(true).volatile()
    .description('Show a collapsible tool-call panel on the progress card.'),
  /** Show the reasoning panel. */
  showThinking: z.boolean().default(true).volatile()
    .description('Show a collapsible thinking-summary panel on the progress card.'),
  /** Expand the tool panel by default. */
  toolsExpanded: z.boolean().default(false).volatile()
    .description('Open the tool panel expanded instead of collapsed.'),
  /** Expand the thinking panel by default. */
  thinkingExpanded: z.boolean().default(false).volatile()
    .description('Open the thinking panel expanded instead of collapsed.'),
  /** Characters of reasoning text kept for the panel. */
  thinkingMaxChars: z.natural().default(1200).volatile()
    .description('How many characters of thinking text the panel keeps (tail-truncated).'),
  /** Characters of each tool argument/result kept. */
  toolMaxChars: z.natural().default(600).volatile()
    .description('How many characters of each tool argument and result the panel keeps.'),
  /** Fold fenced code blocks in a card-only conclusion. */
  foldCodeBlocks: z.boolean().default(true).volatile()
    .description('Fold fenced code blocks in a card-only conclusion (a template-authored one); an agent answer always renders inline, exactly as in the transcript.'),
  /** Minimum milliseconds between two card updates. */
  updateIntervalMs: z.natural().default(900).volatile()
    .description('Minimum interval between card updates. Feishu rate-limits CardKit writes.'),
  /** Card header template while a turn runs. */
  runningTemplate: z.string().default('blue').volatile()
    .description('Header color while the turn is running.'),
  /** Card header template when the turn reports success. */
  successTemplate: z.string().default('green').volatile()
    .description('Header color when the structured result reports success.'),
  /** Card header template when the result is partial. */
  partialTemplate: z.string().default('orange').volatile()
    .description('Header color when the structured result reports a partial finding.'),
  /** Card header template when the turn fails. */
  failedTemplate: z.string().default('red').volatile()
    .description('Header color when the turn failed or reported failure.'),
  /** Card header template for a stopped turn. */
  stoppedTemplate: z.string().default('grey').volatile()
    .description('Header color when the user stopped the turn.'),
  /** Card template: a built-in name or an inline template object. */
  template: z.string().default('ticket').volatile()
    .description('Card template name (built-in) or a path to a JSON template file.'),
  /** Inline template override, used instead of `template` when non-empty. */
  templateInline: z.string().default('').volatile()
    .description('Inline card template JSON. When non-empty it overrides the named template.'),
  /** Footer line toggle. */
  showFooter: z.boolean().default(true).volatile()
    .description('Show the grey footer line with duration, turn token usage, and cache-hit rate.'),
});

/**
 * Emoji reactions on the message that triggered a turn.
 *
 * Feishu's reaction API takes an `emoji_type` identifier (not a Unicode emoji),
 * so the three states are configurable: the catalogue is large and tenants
 * often prefer a different mark. The defaults are the documented identifiers
 * `Typing` / `DONE` / `PETRIFIED`.
 */
const ReactionConfig = z.object({
  /** React to the triggering message: typing while it runs, then done or petrified. */
  enabled: z.boolean().default(true).volatile()
    .description('给触发任务的消息加表情回复：执行中「敲键盘」，完成后「完成」，失败改「石化」。'),
  typing: z.string().default('Typing').volatile()
    .description('执行中的 emoji_type（飞书表情标识，不是 Unicode emoji）。'),
  done: z.string().default('DONE').volatile()
    .description('执行完成时的 emoji_type。'),
  failed: z.string().default('PETRIFIED').volatile()
    .description('执行失败时的 emoji_type。'),
});

/** Approvals and questions. */
const InteractionConfig = z.object({
  /** Route tool approvals to a Feishu card. */
  forwardApprovals: z.boolean().default(true).volatile()
    .description('Ask for tool approval on a Feishu card instead of leaving the tool to fail closed.'),
  /** Route ask_user_question to a Feishu card. */
  forwardQuestions: z.boolean().default(true).volatile()
    .description('Ask ask_user_question prompts on a Feishu card.'),
  /** Seconds to wait for an answer before failing closed. */
  answerTimeoutSec: z.natural().default(300).volatile()
    .description('Seconds to wait for an approval or question answer before failing closed.'),
});

/** Inbound attachments. */
const AttachmentConfig = z.object({
  /** Save inbound images/files into the session workspace and tell the agent the paths. */
  enabled: z.boolean().default(true).volatile()
    .description('Save inbound images and files into the session workspace and pass their paths to the agent. Uploading files needs the im:resource scope.'),
  /** Inbox directory inside the workspace. */
  directory: z.string().default('.feishu-inbox').volatile()
    .description('Workspace-relative directory inbound attachments are saved to.'),
  /** Per-file byte cap. */
  maxBytes: z.natural().default(20 * 1024 * 1024).volatile()
    .description('Skip attachments larger than this many bytes.'),
});

/**
 * The bridge's switch and the official connector's CLI.
 *
 * There are no credentials here on purpose. The Feishu connection belongs to
 * `@deepseek-ai/dsh-feishu`, which owns the `lark-cli` executable, the account
 * the user linked on its plugin page, and the single event bus Feishu allows per
 * app. This plugin only decides whether to attach to that bus and which
 * executable to attach with, so a deployment cannot end up holding a second copy
 * of an App Secret or answering as an app the connector does not know.
 */
const ConnectionConfig = z.object({
  /** Global on/off switch for the bot. */
  enabled: z.boolean().default(true).volatile()
    .description('Global switch for the bot. When off, the bridge closes its event subscription and stops receiving or answering Feishu messages until it is switched back on. Settings stay editable.'),
  /**
   * Where `lark-cli` is.
   *
   * Empty means "find it": the official connector manages one installation, and
   * the profile's copy is the one it downloaded and keeps up to date. A pinned
   * directory is only needed when several installations exist and the bridge must
   * use a specific one.
   */
  binDir: z.string().default('').volatile()
    .description('Absolute directory holding the lark-cli executable. Empty finds the connector\'s installation on PATH or in the profile.'),
  /** Extra per-event diagnostics in the DSH log. */
  debug: z.boolean().default(false).volatile()
    .description('Log every inbound event and outbound call.'),
});

export const Config = z.object({
  connection: ConnectionConfig,
  access: AccessConfig,
  session: SessionConfig,
  card: CardConfig,
  reaction: ReactionConfig,
  interaction: InteractionConfig,
  attachments: AttachmentConfig,
});

export default Config;
