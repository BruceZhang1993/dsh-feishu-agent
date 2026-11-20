/**
 * dsh-feishu-agent — Client half.
 *
 * One configuration page in Plugins → Feishu agent: connection credentials,
 * access control, session defaults, card presentation and interaction policy.
 * It reads and writes the bundle's own Host Config entry through the settings
 * form service, so the running Host plugin sees each change live.
 *
 * Secrets: the app secret never round-trips through this page's value. The form
 * service reports secret fields by reference only, so the field starts empty and
 * a blank submit leaves the stored value untouched — clearing it is an explicit
 * action.
 *
 * @module dsh-feishu-agent/client
 */

import React from 'react';

import { FEISHU_LOGO_DATA_URI } from './feishu-logo.js';
import { buildSaveOps } from './save-ops.js';
import {
  ApiRequestError,
  applyPermissions,
  checkPermissions,
  fetchStatus,
  reconnectBridge,
} from './status-api.js';
import {
  PLACEHOLDER_DOCS,
  SECTION_DOCS,
  buildCardAgentPrompt,
  starterTemplateJson,
} from '../lib/card/guide.js';
import { maskAppId, requirementsFor, scopeConsoleUrl } from '../lib/permissions.js';
import { validateCardTemplate } from '../lib/card/validate.js';

const h = React.createElement;

/** Host patch entry id owned by this bundle (also the settings namespace). */
const ENTRY_ID = 'feishu-agent';
/** Locale namespace for this page's strings. */
const NS = 'settings.feishu-agent';

const EN = {
  title: 'Feishu agent',
  description:
    'Connect Feishu over the long connection. Private chats and group @-mentions start sessions; every request gets a live progress card. Check the connection and Feishu permissions right here.',
  connection: 'Connection',
  appId: 'App ID',
  appIdHint: 'From Feishu Open Platform → Credentials. `env:FEISHU_APP_ID` reads the environment.',
  appSecret: 'App secret',
  appSecretHint: 'Leave blank to keep the stored secret. Set it to replace, or clear it explicitly.',
  appSecretStored: 'A secret is stored.',
  appSecretClear: 'Clear stored secret',
  domain: 'Domain',
  domainFeishu: 'Feishu (China)',
  domainLark: 'Lark (international)',
  logLevel: 'SDK log level',
  debug: 'Log every event',
  access: 'Access',
  mode: 'Who may trigger',
  modeOpen: 'Anyone who can reach the bot',
  modeAllowlist: 'Only the listed users and chats',
  allowUsers: 'Allowed users',
  allowUsersHint: 'One open_id per line (ou_…). `feishu:` prefix is accepted.',
  allowChats: 'Allowed group chats',
  allowChatsHint: 'One chat id per line (oc_…). A listed chat admits every member.',
  requireMention: 'Only react to group @-mentions',
  session: 'New session defaults',
  workspace: 'Workspace',
  workspaceHint: 'Absolute directory. Empty uses the DSH default workspace.',
  model: 'Model',
  modelHint: 'Empty follows the DSH default model.',
  reasoningEffort: 'Thinking effort',
  reasoningEffortHint: 'Empty uses the adapter default. Users can switch per session with /thinking.',
  agentPreset: 'Agent preset',
  agentPresetHint: 'Empty uses the deployment default. A PTC preset exposes run_code sub-calls in the card.',
  followDefault: 'Follow the DSH default',
  loadingChoices: 'Loading choices…',
  catalogUnavailable:
    'The model catalog could not be read, so provider, model and preset are typed by hand.',
  notAvailable: 'not currently available',
  modelHintGrouped: 'Grouped by provider; choosing a model also records its provider.',
  reasoningEffortHintFallback: 'The selected model does not advertise a thinking level; the usual values are offered.',
  presetBroken: 'cannot compose a session',
  idleTimeoutMin: 'Release after (minutes idle)',
  idleTimeoutHint: '0 keeps conversations until the process exits.',
  maxSessions: 'Maximum live sessions',
  busyMode: 'When a message arrives mid-turn',
  busySteer: 'Insert into the running turn (steer)',
  busyQueue: 'Queue for the next turn',
  busyReject: 'Reject and tell the user',
  agentPromptSection: 'Feishu-only prompt',
  agentPrompt: 'Extra instructions',
  agentPromptHint: 'Appended only to Agents this plugin creates, never to other DSH sessions. Edits apply to the next turn. Use it for calling conventions.',
  card: 'Card',
  showTools: 'Show the tool-call panel',
  showThinking: 'Show the thinking panel',
  foldCodeBlocks: 'Fold code blocks in the conclusion',
  toolsExpanded: 'Open the tool panel expanded',
  thinkingExpanded: 'Open the thinking panel expanded',
  thinkingMaxChars: 'Thinking characters kept',
  toolMaxChars: 'Tool detail characters kept',
  updateIntervalMs: 'Minimum update interval (ms)',
  updateIntervalHint: 'Feishu rate-limits card writes; 900 ms is a safe floor.',
  showFooter: 'Show the duration and token footer',
  runningTemplate: 'Header colour while running',
  successTemplate: 'Header colour on success',
  partialTemplate: 'Header colour on a partial result',
  failedTemplate: 'Header colour on failure',
  stoppedTemplate: 'Header colour when stopped',
  template: 'Template',
  templateHint: 'A built-in name (`ticket`, `minimal`) or a JSON file path under the plugin directory.',
  templateInline: 'Inline template JSON',
  templateInlineHint: 'When non-empty this overrides the named template. Sections: activity, ticket, progress, thinking, tools, result, footer.',
  templateHelpTitle: 'Not comfortable writing template JSON?',
  templateHelpTeaser: 'Template JSON is hand-written:',
  templateHelpBody:
    'Let a DSH Agent draft it from your description, load the built-in template as a starting point, or copy the guidance prompt into any session.',
  templateHelpAgent: 'Ask an Agent to write it',
  templateHelpStarter: 'Load the built-in template',
  templateHelpCopy: 'Copy the guidance prompt',
  templateHelpCopied: 'Guidance prompt copied. Paste it into any DSH session.',
  templateHelpSession:
    'Opened a session with the guidance prompt filled in. Add your requirements, then send it.',
  templateHelpSessionFailed: 'Could not open a session, so the guidance prompt was copied instead.',
  templateHelpConfirmReplace: 'Replace the current template JSON with the built-in template?',
  templateHelpReference: 'Quick reference',
  templateHelpPlaceholders: 'Placeholders',
  templateHelpSections: 'Sections',
  templateHelpDocs:
    'Full tutorial: docs/card-template.md · Agent guide: docs/card-template-agent.md (both ship inside the plugin package).',
  templateInlineEmpty: 'Empty uses the named template above (ticket / minimal).',
  templateInlineValid: 'Template is valid',
  templateInlineInvalid: 'Template has errors',
  templateInlineWarnings: 'Warnings',
  interaction: 'Approvals and questions',
  forwardApprovals: 'Ask for tool approval on a card',
  forwardQuestions: 'Ask questions on a card',
  answerTimeoutSec: 'Wait before failing closed (seconds)',
  attachments: 'Inbound attachments',
  attachmentsEnabled: 'Save inbound images and files into the workspace',
  attachmentsHint: 'Downloading attachments needs the im:resource scope, which requires administrator approval.',
  attachmentsDirectory: 'Inbox directory (workspace-relative)',
  maxBytes: 'Maximum attachment size (bytes)',
  reaction: 'Message reactions',
  reactionEnabled: 'Add emoji reactions to the message that triggered the turn',
  reactionHint:
    'Feishu reactions take emoji_type identifiers, not Unicode emoji: Typing while the turn runs, then DONE on success or PETRIFIED on failure. Emoji catalogue: Feishu Open Platform → Message reactions.',
  reactionTyping: 'Running emoji_type',
  reactionTypingHint: 'Default Typing. Must be a Feishu emoji_type identifier, not a Unicode emoji.',
  reactionDone: 'Success emoji_type',
  reactionDoneHint: 'Default DONE. Must be a Feishu emoji_type identifier, not a Unicode emoji.',
  reactionFailed: 'Failure emoji_type',
  reactionFailedHint: 'Default PETRIFIED. Must be a Feishu emoji_type identifier, not a Unicode emoji.',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved',
  saveFailed: 'The Host rejected the change.',
  saveRejected: 'The Host rejected the change (no reason was reported).',
  readOnly: 'This profile stores settings read-only.',
  loading: 'Loading…',
  unavailable: 'This plugin is not active in the current profile.',
  showAdvanced: 'Show advanced',
  hideAdvanced: 'Hide advanced',
  settingsTabs: 'Settings groups',
  tabConnection: 'Connection',
  tabPermissions: 'Access & permissions',
  tabSession: 'Session',
  tabCard: 'Card',
  tabInteraction: 'Interaction',
  colorBlue: 'Blue',
  colorGreen: 'Green',
  colorOrange: 'Orange',
  colorRed: 'Red',
  colorGrey: 'Grey',
  colorYellow: 'Yellow',
  colorTurquoise: 'Turquoise',
  colorViolet: 'Violet',
  colorPurple: 'Purple',
  colorIndigo: 'Indigo',
  colorCarmine: 'Carmine',
  colorWathet: 'Wathet',
  statusLabel: 'Connection status',
  statusConnected: 'Connected',
  statusConnecting: 'Connecting',
  statusReconnecting: 'Reconnecting',
  statusDisconnected: 'Disconnected',
  statusError: 'Error',
  statusUnconfigured: 'Not configured',
  statusDetail: 'Detail',
  statusAppId: 'App',
  statusDomain: 'Domain',
  statusBot: 'Bot',
  statusLastEvent: 'Last event',
  statusConversations: 'Conversations',
  statusVersion: 'Version',
  statusRefresh: 'Refresh',
  statusReconnect: 'Reconnect',
  statusNever: 'Never',
  statusUnavailable: 'This Host does not serve the Settings page web API.',
  statusLoadFailed: 'Could not read the connection status.',
  permissionsTitle: 'Permissions',
  permissionsIntro:
    'The bridge needs the following Feishu app scopes. Check the tenant status here and request administrator authorization without leaving this page.',
  permissionsCheck: 'Check Feishu permissions',
  permissionsRecheck: 'Check again',
  permissionsApply: 'Request authorization',
  permissionsChecking: 'Checking permissions…',
  permissionsApplying: 'Requesting authorization…',
  permissionsComplete: 'All required permissions are granted.',
  permissionsIncomplete: 'Missing required permissions',
  permissionsOptionalMissing: 'Optional permissions are missing; the bridge keeps working with reduced features.',
  permissionsGranted: 'Granted',
  permissionsPending: 'Not granted yet',
  permissionsUndeclared: 'Not enabled for this app',
  permissionsRequiredBadge: 'Required',
  permissionsOptionalBadge: 'Optional',
  permissionsOpenConsole: 'Open developer console',
  permissionsApplied: 'Authorization requested. A tenant administrator still has to approve it.',
  permissionsApplyDuplicate: 'A request is already waiting for administrator approval.',
  permissionsApplyCooldown: 'The approval quota for this app version is exhausted; try again later.',
  permissionsApplyNoPending: 'There is nothing left to request.',
  permissionsApplyAlreadyComplete: 'Every required permission is already granted.',
  permissionsApplyNotApplicable: 'The current state cannot be requested through the API.',
  permissionsApplyOverLimit: 'The per-version approval quota is exhausted; enable the scope in the developer console.',
  permissionsApplySuperScope: 'This is a high-sensitivity scope; enable it in the developer console.',
  permissionsFailed: 'The permission operation failed.',
  permissionsNotConfigured: 'Fill in the credentials and save them before checking permissions.',
  permissionsUnavailable: 'Cannot check permissions: this Host does not serve the Settings page web API.',
  permissionsCheckedAt: 'Checked at',
  permissionsPendingScopes: 'Waiting for approval',
  permissionsUndeclaredScopes: 'Not enabled in the console',
  permissionsWaitingApproval: 'A tenant administrator can approve this request.',
  scopeMessageSend: 'Send and receive messages',
  scopeMessageReceiveP2p: 'Receive direct messages',
  scopeMessageReceiveGroupAt: 'Receive group @-mentions',
  scopeMessageReceiveGroupAll: 'Receive every group message',
  scopeChatRead: 'Read chat information',
  scopeCardWrite: 'Create and update cards',
  scopeMessageReaction: 'Add emoji reactions to messages',
  scopeResourceDownload: 'Download attachments',
  scopeMessageQuotedPrivate: 'Read quoted messages in direct messages',
  scopeMessageQuotedGroup: 'Read quoted messages in groups',
};

const ZH = {
  title: '飞书 Agent',
  description:
    '通过长连接接入飞书。私聊与群聊 @ 都会开启会话，每条请求得到一张实时更新的进度卡片；这里可以查看连接状态并校验飞书权限。',
  connection: '连接',
  appId: 'App ID',
  appIdHint: '在飞书开放平台 → 凭证与基础信息 查看。填 `env:FEISHU_APP_ID` 表示读环境变量。',
  appSecret: 'App Secret',
  appSecretHint: '留空表示保持已保存的密钥；填写则替换，清空需显式操作。',
  appSecretStored: '已保存密钥。',
  appSecretClear: '清除已保存的密钥',
  domain: '域名',
  domainFeishu: '飞书（中国）',
  domainLark: 'Lark（国际）',
  logLevel: 'SDK 日志级别',
  debug: '记录每个事件',
  access: '访问控制',
  mode: '谁可以触发',
  modeOpen: '任何能用机器人的人',
  modeAllowlist: '仅白名单中的用户与群',
  allowUsers: '允许的用户',
  allowUsersHint: '每行一个 open_id（ou_…），也接受 `feishu:` 前缀。',
  allowChats: '允许的群',
  allowChatsHint: '每行一个 chat_id（oc_…）。列入的群对所有成员开放。',
  requireMention: '群里只响应 @ 机器人',
  session: '新会话默认值',
  workspace: '工作区',
  workspaceHint: '绝对路径。留空使用 DSH 默认工作区。',
  model: '模型',
  modelHint: '留空跟随 DSH 默认模型。',
  reasoningEffort: '思考强度',
  reasoningEffortHint: '留空使用适配器默认。用户可用 /thinking 按会话切换。',
  agentPreset: 'Agent Preset',
  agentPresetHint: '留空使用部署默认。PTC 类 preset 会在卡片里展开 run_code 子调用。',
  followDefault: '跟随 DSH 默认',
  loadingChoices: '正在加载可选项…',
  catalogUnavailable: '读不到模型目录，Provider / 模型 / Preset 改为手动填写',
  notAvailable: '当前不可用',
  modelHintGrouped: '按 Provider 分组；选中模型会同时记录它的 Provider。',
  reasoningEffortHintFallback: '所选模型没有声明思考档位，这里给出常见取值。',
  presetBroken: '无法组成会话',
  idleTimeoutMin: '空闲释放（分钟）',
  idleTimeoutHint: '0 表示进程退出前不释放。',
  maxSessions: '最大并发会话数',
  busyMode: '执行中又收到消息时',
  busySteer: '插入当前任务（steer）',
  busyQueue: '排队到下一轮',
  busyReject: '拒收并提示',
  agentPromptSection: '仅飞书 Agent 启用',
  agentPrompt: '附加提示词',
  agentPromptHint: '只注入到本插件创建的 Agent，不会影响 DSH 其他会话；修改后下一轮生效。适合写调用约定。',
  card: '卡片',
  showTools: '显示工具调用面板',
  showThinking: '显示思考摘要面板',
  foldCodeBlocks: '代码块折叠显示',
  toolsExpanded: '工具面板默认展开',
  thinkingExpanded: '思考面板默认展开',
  thinkingMaxChars: '保留的思考字符数',
  toolMaxChars: '保留的工具详情字符数',
  updateIntervalMs: '最小更新间隔（毫秒）',
  updateIntervalHint: '飞书对卡片写入有限流，900ms 是安全下限。',
  showFooter: '显示耗时与 token 页脚',
  runningTemplate: '执行中标题颜色',
  successTemplate: '成功标题颜色',
  partialTemplate: '部分结论标题颜色',
  failedTemplate: '失败标题颜色',
  stoppedTemplate: '停止标题颜色',
  template: '模板',
  templateHint: '内置名（`ticket`、`minimal`）或插件目录下的 JSON 文件路径。',
  templateInline: '内联模板 JSON',
  templateInlineHint: '非空时覆盖上面的命名模板。可用区块：activity、ticket、progress、thinking、tools、result、footer。',
  templateHelpTitle: '不会写模板 JSON？',
  templateHelpTeaser: '卡片模板需要手写 JSON：',
  templateHelpBody: '让 DSH Agent 按你的描述代写；或从内置模板开始改；也可以复制引导提示词，粘贴到任意 Agent 会话里。',
  templateHelpAgent: '让 Agent 帮我写',
  templateHelpStarter: '填入内置模板',
  templateHelpCopy: '复制引导提示词',
  templateHelpCopied: '引导提示词已复制，粘贴到任意 DSH 会话即可。',
  templateHelpSession: '已打开会话并填好引导提示词，补充你的需求后发送即可。',
  templateHelpSessionFailed: '没能打开新会话，已改为复制引导提示词。',
  templateHelpConfirmReplace: '用内置模板替换当前模板 JSON？',
  templateHelpReference: '速查表',
  templateHelpPlaceholders: '占位符',
  templateHelpSections: '区块',
  templateHelpDocs:
    '完整教程：docs/card-template.md · Agent 引导：docs/card-template-agent.md（都随插件包发布）。',
  templateInlineEmpty: '留空则使用上面的命名模板（ticket / minimal）。',
  templateInlineValid: '校验通过',
  templateInlineInvalid: '模板有错误',
  templateInlineWarnings: '提醒',
  interaction: '审批与提问',
  forwardApprovals: '工具审批发卡片询问',
  forwardQuestions: '反问发卡片询问',
  answerTimeoutSec: '超时失败关闭（秒）',
  attachments: '入站附件',
  attachmentsEnabled: '把入站图片与文件保存到工作区',
  attachmentsHint: '下载附件需要 im:resource 权限，属于需要管理员审批的权限。',
  attachmentsDirectory: '收件目录（相对工作区）',
  maxBytes: '附件大小上限（字节）',
  reaction: '消息表情回复',
  reactionEnabled: '给触发任务的消息加表情回复',
  reactionHint:
    '飞书的回复接口使用 emoji_type 表情标识（不是 Unicode emoji）：执行中「Typing」，完成后「DONE」，失败改「PETRIFIED」。表情清单见飞书开放平台的「消息表情回复」文档。',
  reactionTyping: '执行中的 emoji_type',
  reactionTypingHint: '默认 Typing。填飞书 emoji_type 标识，不是 Unicode emoji。',
  reactionDone: '完成时的 emoji_type',
  reactionDoneHint: '默认 DONE。填飞书 emoji_type 标识，不是 Unicode emoji。',
  reactionFailed: '失败时的 emoji_type',
  reactionFailedHint: '默认 PETRIFIED。填飞书 emoji_type 标识，不是 Unicode emoji。',
  save: '保存',
  saving: '保存中…',
  saved: '已保存',
  saveFailed: 'Host 拒绝了这次修改。',
  saveRejected: 'Host 拒绝了这次修改（未给出原因）。',
  readOnly: '当前配置为只读。',
  loading: '加载中…',
  unavailable: '该插件未在当前 profile 中启用。',
  showAdvanced: '显示高级项',
  hideAdvanced: '收起高级项',
  settingsTabs: '设置分组',
  tabConnection: '连接',
  tabPermissions: '权限与访问',
  tabSession: '会话',
  tabCard: '卡片',
  tabInteraction: '交互',
  colorBlue: '蓝色',
  colorGreen: '绿色',
  colorOrange: '橙色',
  colorRed: '红色',
  colorGrey: '灰色',
  colorYellow: '黄色',
  colorTurquoise: '青色',
  colorViolet: '紫罗兰',
  colorPurple: '紫色',
  colorIndigo: '靛蓝',
  colorCarmine: '洋红',
  colorWathet: '浅蓝',
  statusLabel: '连接状态',
  statusConnected: '已连接',
  statusConnecting: '连接中',
  statusReconnecting: '重连中',
  statusDisconnected: '未连接',
  statusError: '异常',
  statusUnconfigured: '未配置',
  statusDetail: '详情',
  statusAppId: '应用',
  statusDomain: '域名',
  statusBot: '机器人',
  statusLastEvent: '最近事件',
  statusConversations: '会话数',
  statusVersion: '版本',
  statusRefresh: '刷新',
  statusReconnect: '重新连接',
  statusNever: '从未',
  statusUnavailable: '当前宿主未提供设置页 Web API。',
  statusLoadFailed: '读取连接状态失败。',
  permissionsTitle: '权限',
  permissionsIntro: '机器人需要以下飞书应用权限。可在此校验租户授权状态，并直接发起管理员授权，无需离开本页。',
  permissionsCheck: '校验飞书权限',
  permissionsRecheck: '重新校验',
  permissionsApply: '发起授权申请',
  permissionsChecking: '正在校验权限…',
  permissionsApplying: '正在发起授权…',
  permissionsComplete: '必需权限已齐全。',
  permissionsIncomplete: '缺少必需权限',
  permissionsOptionalMissing: '部分可选权限未授权，机器人将以降级能力继续运行。',
  permissionsGranted: '已授权',
  permissionsPending: '尚未授权',
  permissionsUndeclared: '应用未开通',
  permissionsRequiredBadge: '必需',
  permissionsOptionalBadge: '可选',
  permissionsOpenConsole: '打开开发者后台',
  permissionsApplied: '已发起授权申请，仍需租户管理员审批。',
  permissionsApplyDuplicate: '已有申请在等待管理员审批。',
  permissionsApplyCooldown: '该应用版本的审批配额已用完，请稍后再试。',
  permissionsApplyNoPending: '没有待申请的权限。',
  permissionsApplyAlreadyComplete: '必需权限均已授权。',
  permissionsApplyNotApplicable: '当前状态无法通过 API 发起申请。',
  permissionsApplyOverLimit: '该应用版本的审批配额已用完，请在开发者后台开通。',
  permissionsApplySuperScope: '这是高敏感权限，只能在开发者后台开通。',
  permissionsFailed: '权限操作失败。',
  permissionsNotConfigured: '请先填写凭据并保存，再校验权限。',
  permissionsUnavailable: '无法校验（宿主未提供设置页 Web API）。',
  permissionsCheckedAt: '校验时间',
  permissionsPendingScopes: '等待审批',
  permissionsUndeclaredScopes: '后台未开通',
  permissionsWaitingApproval: '可由租户管理员审批该申请。',
  scopeMessageSend: '收发单聊与群聊消息',
  scopeMessageReceiveP2p: '接收单聊消息',
  scopeMessageReceiveGroupAt: '接收群里 @ 机器人的消息',
  scopeMessageReceiveGroupAll: '接收群聊全部消息',
  scopeChatRead: '读群信息',
  scopeCardWrite: '创建与更新卡片',
  scopeMessageReaction: '给消息添加表情回复',
  scopeResourceDownload: '下载消息附件',
  scopeMessageQuotedPrivate: '读取单聊里被引用消息的内容',
  scopeMessageQuotedGroup: '读取群聊里被引用消息的内容',
};

/** Header colours Feishu card 2.0 accepts. */
const TEMPLATE_COLORS = [
  ['blue', 'colorBlue'],
  ['green', 'colorGreen'],
  ['orange', 'colorOrange'],
  ['red', 'colorRed'],
  ['grey', 'colorGrey'],
  ['yellow', 'colorYellow'],
  ['turquoise', 'colorTurquoise'],
  ['violet', 'colorViolet'],
  ['purple', 'colorPurple'],
  ['indigo', 'colorIndigo'],
  ['carmine', 'colorCarmine'],
  ['wathet', 'colorWathet'],
];

/** Shared theme-token input styling. */
const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  height: 32,
  padding: '0 10px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-2)',
  color: 'var(--dsw-alias-label-primary)',
  font: 'inherit',
  fontSize: 13,
};

/** Textarea variant for multi-line values. */
const textareaStyle = { ...inputStyle, height: 'auto', minHeight: 64, padding: '8px 10px', resize: 'vertical', lineHeight: '20px' };

/** Secondary action button used by the template help block. */
const secondaryButtonStyle = {
  height: 30,
  padding: '0 12px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-1)',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: 12,
  cursor: 'pointer',
};

/** Panel that holds the template-authoring guidance. */
const helpPanelStyle = {
  marginBottom: 14,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px dashed var(--dsw-alias-border-l2)',
  background: 'var(--dsw-alias-bg-layer-2)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};

// ── live connection status and permission scopes ─────────────────────────
//
// Both panels below talk to the same-origin Settings API wrapper rather than
// the Feishu SDK: the page never holds a credential, and the Host remains the
// only half that talks to Feishu.

/** How often the connection card refreshes itself, in milliseconds. */
const STATUS_POLL_INTERVAL_MS = 5000;

/** Locale key of each bridge phase reported by `GET /status`. */
const STATUS_PHASE_KEYS = {
  connected: 'statusConnected',
  connecting: 'statusConnecting',
  reconnecting: 'statusReconnecting',
  disconnected: 'statusDisconnected',
  error: 'statusError',
  unconfigured: 'statusUnconfigured',
};

/** Dot colour of each bridge phase. */
const STATUS_PHASE_COLORS = {
  connected: 'var(--dsw-alias-state-success-primary)',
  connecting: 'var(--dsw-alias-state-warn-primary)',
  reconnecting: 'var(--dsw-alias-state-warn-primary)',
  disconnected: 'var(--dsw-alias-state-idle-primary)',
  error: 'var(--dsw-alias-state-error-primary)',
  unconfigured: 'var(--dsw-alias-label-secondary)',
};

/** Locale key of each requirement, keyed the same way `lib/permissions.js` does. */
const SCOPE_LABEL_KEYS = {
  'message.send': 'scopeMessageSend',
  'message.receive.p2p': 'scopeMessageReceiveP2p',
  'message.receive.groupAt': 'scopeMessageReceiveGroupAt',
  'message.receive.groupAll': 'scopeMessageReceiveGroupAll',
  'chat.read': 'scopeChatRead',
  'card.write': 'scopeCardWrite',
  'message.reaction': 'scopeMessageReaction',
  'resource.download': 'scopeResourceDownload',
  'message.quoted.private': 'scopeMessageQuotedPrivate',
  'message.quoted.group': 'scopeMessageQuotedGroup',
};

/** Locale key of each `permissions/apply` outcome code. */
const APPLY_CODE_KEYS = {
  applied: 'permissionsApplied',
  duplicate: 'permissionsApplyDuplicate',
  cooldown: 'permissionsApplyCooldown',
  'no-pending': 'permissionsApplyNoPending',
  'already-complete': 'permissionsApplyAlreadyComplete',
  'not-applicable': 'permissionsApplyNotApplicable',
  'over-limit': 'permissionsApplyOverLimit',
  'super-scope': 'permissionsApplySuperScope',
};

/** Locale key of each per-row scope state. */
const SCOPE_STATUS_LABEL_KEYS = {
  granted: 'permissionsGranted',
  pending: 'permissionsPending',
  undeclared: 'permissionsUndeclared',
};

/** Text colour of each per-row scope state. */
const SCOPE_STATUS_COLORS = {
  granted: 'var(--dsw-alias-state-success-primary)',
  pending: 'var(--dsw-alias-state-warn-primary)',
  undeclared: 'var(--dsw-alias-state-error-primary)',
  unknown: 'var(--dsw-alias-label-secondary)',
};

/** Card that carries the live bridge status above the credential fields. */
const statusCardStyle = {
  marginBottom: 16,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--dsw-alias-border-l1)',
  background: 'var(--dsw-alias-bg-layer-2)',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

/** Status headline: dot, caption and phase label. */
const statusHeadStyle = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };

/** Status dot. */
const statusDotStyle = { width: 8, height: 8, borderRadius: '50%', display: 'inline-block', flexShrink: 0 };

/** Multi-column metadata grid inside the status card. */
const statusGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '6px 14px' };

/** One metadata cell of the status card. */
const metaCellStyle = { display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 };

/** Metadata caption. */
const metaLabelStyle = { fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-secondary)' };

/** Metadata value. */
const metaValueStyle = { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-word' };

/** Metadata value in a monospace face, for ids, versions and tool names. */
const metaMonoStyle = { ...metaValueStyle, fontFamily: 'ui-monospace, monospace', fontSize: 11 };

/** Action row inside the status card. */
const statusActionsStyle = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };

/** Root of the permission panel. */
const permissionsPanelStyle = { display: 'flex', flexDirection: 'column', gap: 10 };

/** Introductory sentence of the permission panel. */
const permissionsIntroStyle = { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' };

/** One requirement row. */
const permissionRowStyle = {
  padding: '8px 10px',
  borderRadius: 8,
  background: 'var(--dsw-alias-bg-layer-2)',
  display: 'flex',
  flexDirection: 'column',
  gap: 3,
  minWidth: 0,
};

/** Small required/optional badge. */
const badgeStyle = {
  padding: '0 6px',
  borderRadius: 6,
  border: '1px solid var(--dsw-alias-border-l1)',
  fontSize: 10,
  lineHeight: '16px',
  color: 'var(--dsw-alias-label-secondary)',
  whiteSpace: 'nowrap',
};

/** Monospace list of the scope alternatives of one requirement. */
const permissionScopesStyle = {
  fontFamily: 'ui-monospace, monospace',
  fontSize: 10,
  lineHeight: '15px',
  color: 'var(--dsw-alias-label-secondary)',
  wordBreak: 'break-all',
};

/** Secondary line under a requirement row. */
const permissionDetailStyle = { fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-word' };

/** Developer-console deep link inside a requirement row. */
const permissionLinkStyle = { fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-brand-primary)', textDecoration: 'none' };

/** Result banners: success, warning and neutral. */
const permissionsBannerStyles = {
  complete: {
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-state-success-primary)',
    color: 'var(--dsw-alias-state-success-primary)',
    fontSize: 12,
    lineHeight: '18px',
  },
  incomplete: {
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-state-warn-primary)',
    color: 'var(--dsw-alias-state-warn-primary)',
    fontSize: 12,
    lineHeight: '18px',
  },
  neutral: {
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l1)',
    color: 'var(--dsw-alias-label-secondary)',
    fontSize: 12,
    lineHeight: '18px',
  },
};

/** Primary action of the permission panel. */
const permissionsPrimaryButtonStyle = {
  height: 30,
  padding: '0 14px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--dsw-alias-brand-primary)',
  color: '#fff',
  fontSize: 12,
  cursor: 'pointer',
};

/**
 * Format a millisecond timestamp for display, tolerating absent values.
 * @param {unknown} value - candidate timestamp.
 * @returns {string} localized timestamp, or '' when unusable.
 */
function formatTimestamp(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return '';
  }
}

/**
 * Mask an app id for display, keeping an id the Host already masked intact.
 * @param {unknown} raw - app id, possibly already masked.
 * @returns {string} display form.
 */
function maskDisplayAppId(raw) {
  const value = String(raw ?? '');
  if (value === '') return '';
  return value.includes('…') ? value : maskAppId(value);
}

/**
 * Fold a rejected status request into one renderable failure record.
 * @param {unknown} cause - thrown value.
 * @returns {{ code: string, status: number|null, message: string, unavailable: boolean }} failure facts.
 */
function statusFailureOf(cause) {
  if (cause instanceof ApiRequestError) {
    return {
      code: cause.code,
      status: cause.status,
      message: cause.message,
      // A 404 means the deployment has no Settings API at all; that is a
      // neutral state, not a red error the user should chase.
      unavailable: cause.status === 404,
    };
  }
  return {
    code: 'request-failed',
    status: null,
    message: cause instanceof Error ? cause.message : String(cause),
    unavailable: false,
  };
}

/**
 * Fold a rejected permission request into one renderable failure record.
 * @param {unknown} cause - thrown value.
 * @returns {{ kind: string, code: string, message: string, feishuCode: number|null }} failure facts.
 */
function permissionsFailureOf(cause) {
  const requestError = cause instanceof ApiRequestError ? cause : null;
  const message = requestError !== null ? requestError.message : cause instanceof Error ? cause.message : String(cause);
  if (requestError !== null && requestError.status === 404) {
    return { kind: 'unavailable', code: 'http-404', message, feishuCode: null };
  }
  const code = requestError !== null && typeof requestError.code === 'string' ? requestError.code : 'request-failed';
  const details = requestError !== null && requestError.details !== null && typeof requestError.details === 'object'
    ? requestError.details
    : null;
  const feishuCode = details !== null && Number.isFinite(Number(details.feishuCode)) ? Number(details.feishuCode) : null;
  if (code === 'not-configured') return { kind: 'not-configured', code, message, feishuCode: null };
  if (code === 'apply-failed' || code === 'feishu-error') return { kind: 'feishu', code, message, feishuCode };
  return { kind: 'failed', code, message, feishuCode: null };
}

/**
 * Classify one requirement row for rendering.
 *
 * Before the first check the Host has not answered yet, so no row claims a
 * state; after it, a row is granted, pending (requestable through the API) or
 * undeclared (console-only).
 *
 * @param {object} requirement - check entry or local requirement.
 * @returns {'granted'|'pending'|'undeclared'|'unknown'} the row state.
 */
function scopeStatusOf(requirement) {
  if (requirement === null || typeof requirement !== 'object') return 'unknown';
  if (requirement.satisfied === true) return 'granted';
  if (requirement.satisfied === false) {
    const pending = Array.isArray(requirement.pendingAlternatives) ? requirement.pendingAlternatives : [];
    return pending.length > 0 ? 'pending' : 'undeclared';
  }
  return 'unknown';
}

/**
 * Read one nested value out of a form snapshot without assuming its shape.
 * @param {unknown} section - the form value.
 * @param {string[]} path - nested keys.
 * @param {unknown} fallback - value when absent.
 * @returns {unknown} the value.
 */
function read(section, path, fallback) {
  let current = section;
  for (const key of path) {
    if (current === null || typeof current !== 'object') return fallback;
    current = current[key];
  }
  return current === undefined ? fallback : current;
}

/**
 * A labelled row with help text.
 * @param {object} props - row props.
 * @returns {object} React element.
 */
function Field({ label, hint, children }) {
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 } },
    h('div', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: 13, fontWeight: 500 } }, label),
    children,
    hint ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px' } }, hint) : null,
  );
}

/**
 * A boolean switch row.
 * @param {object} props - switch props.
 * @returns {object} React element.
 */
function Toggle({ label, checked, onChange, disabled }) {
  return h(
    'label',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 0',
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontSize: 13,
        color: 'var(--dsw-alias-label-primary)',
      },
    },
    h('input', {
      type: 'checkbox',
      checked: checked === true,
      disabled,
      onChange: (event) => onChange(event.target.checked),
      style: { width: 16, height: 16, accentColor: 'var(--dsw-alias-brand-primary)' },
    }),
    label,
  );
}

/**
 * A section heading.
 * @param {object} props - heading props.
 * @returns {object} React element.
 */
function Section({ title, children }) {
  return h(
    'section',
    { style: { marginBottom: 28 } },
    h(
      'h3',
      {
        style: {
          margin: '0 0 12px',
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--dsw-alias-label-primary)',
          paddingBottom: 8,
          borderBottom: '0.5px solid var(--dsw-alias-border-l2)',
        },
      },
      title,
    ),
    children,
  );
}

/** The settings groups, rendered as tabs; the connection tab is the default. */
const SETTINGS_TABS = [
  { key: 'connection', label: 'tabConnection' },
  { key: 'permissions', label: 'tabPermissions' },
  { key: 'session', label: 'tabSession' },
  { key: 'card', label: 'tabCard' },
  { key: 'interaction', label: 'tabInteraction' },
];

/** Tab bar above the settings groups: one row, wrapping in narrow panes. */
const tabBarStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 4,
  marginBottom: 18,
  borderBottom: '0.5px solid var(--dsw-alias-border-l2)',
};

/**
 * Style of one tab button.
 * @param {boolean} active - whether the tab is selected.
 * @returns {object} inline style.
 */
function tabButtonStyle(active) {
  return {
    padding: '8px 12px',
    marginBottom: -1,
    border: 'none',
    borderBottom: active ? '2px solid var(--dsw-alias-brand-primary)' : '2px solid transparent',
    borderRadius: '6px 6px 0 0',
    background: 'transparent',
    color: active ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
    fontSize: 13,
    fontWeight: active ? 600 : 500,
    cursor: 'pointer',
  };
}

/**
 * The tab bar above the settings groups.
 *
 * @param {object} props - bar props.
 * @param {string} props.active - selected tab key.
 * @param {(key: string) => void} props.onSelect - selection callback.
 * @param {(event: object) => void} props.onKeyDown - arrow-key navigation.
 * @param {(key: string) => string} props.t - locale lookup.
 * @param {string} props.uid - instance suffix keeping the ids unique per mount.
 * @returns {object} React element.
 */
function TabBar({ active, onSelect, onKeyDown, t, uid }) {
  return h(
    'div',
    { role: 'tablist', 'aria-label': t('settingsTabs'), style: tabBarStyle, onKeyDown },
    ...SETTINGS_TABS.map(({ key, label }) =>
      h(
        'button',
        {
          key,
          type: 'button',
          role: 'tab',
          id: 'feishu-agent-tab-' + key + '-' + uid,
          'aria-controls': 'feishu-agent-panel-' + key + '-' + uid,
          'aria-selected': active === key,
          tabIndex: active === key ? 0 : -1,
          onClick: () => onSelect(key),
          style: tabButtonStyle(active === key),
        },
        t(label),
      ),
    ),
  );
}

/**
 * One settings tab panel.
 *
 * Panels stay mounted while hidden so switching tabs keeps unsaved edits and
 * panel state; `hidden` removes them from layout, focus order and the
 * accessibility tree until their tab is selected.
 *
 * @param {object} props - panel props.
 * @param {string} props.tab - tab key.
 * @param {string} props.active - currently selected tab key.
 * @param {string} props.uid - instance suffix keeping the ids unique per mount.
 * @param {object} props.children - panel content.
 * @returns {object} React element.
 */
function TabPanel({ tab, active, uid, children }) {
  const open = active === tab;
  return h(
    'div',
    {
      role: 'tabpanel',
      id: 'feishu-agent-panel-' + tab + '-' + uid,
      'aria-labelledby': 'feishu-agent-tab-' + tab + '-' + uid,
      hidden: !open,
      // The hidden attribute is enough in a browser reset, but an author rule
      // on the host page could outrank the UA style; the inline display keeps
      // it decisive.
      style: open ? undefined : { display: 'none' },
    },
    children,
  );
}

/**
 * Render one compact two-column reference table.
 *
 * @param {object} props - table props.
 * @param {string} props.title - table caption.
 * @param {Array<[string, string]>} props.rows - name/meaning pairs.
 * @returns {object} React element.
 */
function ReferenceTable({ title, rows }) {
  return h(
    'div',
    null,
    h('div', { style: { fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--dsw-alias-label-primary)' } }, title),
    h(
      'table',
      { style: { width: '100%', borderCollapse: 'collapse', fontSize: 11, lineHeight: '16px' } },
      h(
        'tbody',
        null,
        ...rows.map(([name, meaning]) =>
          h(
            'tr',
            { key: name },
            h(
              'td',
              {
                style: {
                  padding: '2px 8px 2px 0',
                  verticalAlign: 'top',
                  whiteSpace: 'nowrap',
                  fontFamily: 'ui-monospace, monospace',
                  color: 'var(--dsw-alias-label-primary)',
                },
              },
              name,
            ),
            h(
              'td',
              { style: { padding: '2px 0', verticalAlign: 'top', color: 'var(--dsw-alias-label-secondary)' } },
              meaning,
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * The slot seats deliver an entry's `inject` face inconsistently: the same
 * registration returns props on one surface and not on another. The page and
 * `apply` share one module instance, so the plugin keeps its own handles in
 * module scope and the component falls back to them. Props still win when they
 * arrive, so an injected store stays authoritative where the seat supports it.
 *
 * @type {{ form: object|null, catalog: { store: object, load: () => Promise<void> }|null, settings: object|null }}
 */
const pluginSources = { form: null, catalog: null, settings: null };

/**
 * Page actions that need the Client context; `apply` fills them in.
 *
 * Optional on purpose: the guided-session action is a convenience, and a seat
 * without the UI workspace service must keep the copy-the-prompt path working
 * instead of breaking the page.
 *
 * @type {{ openAgentSession: ((prompt: string) => boolean)|null }}
 */
const pluginActions = { openAgentSession: null };

/**
 * Copy text through the browser clipboard.
 * @param {string} text - text to copy.
 * @returns {Promise<boolean>} whether the browser accepted the write.
 */
async function copyText(text) {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Stable no-op store, so the snapshot hook is always called unconditionally. */
const EMPTY_STORE = { getSnapshot: () => null, subscribe: () => () => {} };

/**
 * Subscribe to any `{ getSnapshot, subscribe }` source.
 *
 * Deliberately plain React rather than the slot's synthesized `hooks`
 * compartment: the two configuration seats do not necessarily deliver that
 * compartment, and a page whose entire form depends on it would silently fall
 * back to raw text inputs. Both sources this page needs — the settings form and
 * the catalog — already expose exactly this interface.
 *
 * @param {{ getSnapshot: () => unknown, subscribe: (fn: () => void) => () => void } | null | undefined} store - the source.
 * @returns {unknown} the current snapshot.
 */
function useStoreSnapshot(store) {
  const source = store ?? EMPTY_STORE;
  // Bind through closures: a form's `subscribe` is a prototype method that
  // reads `this`, so handing React the bare reference would detach it. The
  // callbacks are keyed on the source, so subscription identity stays stable
  // for as long as the store does.
  const subscribe = React.useCallback((listener) => source.subscribe(listener), [source]);
  const getSnapshot = React.useCallback(() => source.getSnapshot(), [source]);
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Resolve the page's two data sources, whether or not the slot delivers
 * subscribable stores.
 *
 * The seats differ in what they hand a component, and an entry's `inject` face
 * is not guaranteed to arrive on every seat. Subscribing when a store exists
 * keeps the page live; falling back to a one-shot read keeps it correct rather
 * than blank or silently degraded to raw text inputs.
 *
 * @param {object} props - composed slot props.
 * @returns {{ state: object|null, catalog: object|null, refresh: () => void }} resolved sources.
 */
function usePageSources(props) {
  const configStore = props.configForm ?? pluginSources.form ?? null;
  const catalogStore = props.catalogStore ?? pluginSources.catalog?.store ?? null;
  const subscribedState = useStoreSnapshot(configStore);
  const subscribedCatalog = useStoreSnapshot(catalogStore);
  // Seeded lazily during render, so a seat that delivers no store still paints
  // real values on the first frame instead of an empty page.
  const [fallbackState, setFallbackState] = React.useState(() =>
    configStore ? null : typeof props.peekConfig === 'function' ? props.peekConfig() : null,
  );
  const [fallbackCatalog, setFallbackCatalog] = React.useState(() =>
    catalogStore ? null : typeof props.peekCatalog === 'function'
      ? props.peekCatalog()
      : pluginSources.catalog?.store.getSnapshot() ?? null,
  );

  React.useEffect(() => {
    if (configStore) return;
    if (typeof props.peekConfig === 'function') setFallbackState(props.peekConfig());
  }, [configStore]);

  const loadCatalog = typeof props.loadCatalog === 'function' ? props.loadCatalog : pluginSources.catalog?.load;
  const peekCatalog = typeof props.peekCatalog === 'function' ? props.peekCatalog : () => pluginSources.catalog?.store.getSnapshot() ?? null;

  React.useEffect(() => {
    if (typeof loadCatalog !== 'function') return;
    let cancelled = false;
    Promise.resolve(loadCatalog()).then(
      () => {
        if (!cancelled) setFallbackCatalog(peekCatalog());
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [catalogStore, loadCatalog]);

  const refresh = React.useCallback(() => {
    if (typeof props.peekConfig === 'function') setFallbackState(props.peekConfig());
  }, []);

  return {
    state: subscribedState ?? fallbackState,
    catalog: subscribedCatalog ?? fallbackCatalog,
    refresh,
  };
}

/**
 * Minimal snapshot store: the shape a slot `hooks` compartment expects.
 * @param {object} initial - initial snapshot.
 * @returns {{ getSnapshot: () => object, subscribe: (fn: () => void) => () => void, set: (next: object) => void }} store.
 */
function createStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      value = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

/**
 * Load the model and preset catalogs the form's selectors offer.
 *
 * Both are optional faces of the Client assembly: a deployment without them
 * still renders the page, with each selector degrading to a text field. A load
 * failure is surfaced in the snapshot rather than thrown, so one unavailable
 * catalog cannot blank the whole page.
 *
 * @param {{ remote?: object }} ctx - client context.
 * @returns {{ store: object, load: () => Promise<void>, snapshot: () => object }} catalog controller.
 */
function createCatalog({ models, presets }) {
  const store = createStore({ status: 'idle', models: null, presets: null, error: null });
  const faces = { models, presets };
  let inflight = null;

  /**
   * Call one Remote method on a namespace.
   *
   * The namespace is injected statically (see the plugin's `inject`), the way
   * the shipped model selector does it: these are per-namespace Cordis
   * services, so a runtime `ctx.inject` never resolves them and reading them
   * off the `remote` container throws.
   *
   * @param {'models'|'presets'} kind - which namespace to use.
   * @param {string} method - method name on that namespace.
   * @returns {Promise<{ ok: boolean, value?: unknown, reason?: string }>} the outcome.
   */
  const call = async (kind, method) => {
    try {
      const target = faces[kind];
      const fn = target?.[method];
      if (typeof fn !== 'function') return { ok: false, reason: `${kind} has no ${method}` };
      const response = await fn.call(target);
      if (response && response.ok === false) {
        return { ok: false, reason: `${response.error?.code ?? 'error'}: ${response.error?.message ?? ''}` };
      }
      return { ok: true, value: response?.value ?? response };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  };

  const load = () => {
    if (inflight) return inflight;
    if (store.getSnapshot().status === 'ready') return Promise.resolve();
    store.set({ ...store.getSnapshot(), status: 'loading', error: null });
    inflight = Promise.all([call('models', 'modelCatalog'), call('presets', 'list')])
      .then(([modelsResult, presetsResult]) => {
        const failures = [modelsResult, presetsResult].filter((entry) => !entry.ok).map((entry) => entry.reason);
        store.set({
          status: 'ready',
          models: modelsResult.ok ? modelsResult.value : null,
          presets: presetsResult.ok ? presetsResult.value?.presets ?? null : null,
          error: failures.length > 0 ? failures.join('; ') : null,
        });
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  };

  return { store, load };
}

/**
 * Contain a render failure inside this page instead of blanking the panel.
 */
class PageBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error !== null) {
      const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error);
      return h(
        'div',
        { role: 'alert', style: { padding: 16, color: 'var(--dsw-alias-state-error-primary)', fontSize: 12 } },
        `Feishu agent settings failed to render: ${message}`,
      );
    }
    return this.props.children;
  }
}

/**
 * Live bridge status card.
 *
 * Sits at the top of the Connection section so the page answers "is the bot
 * actually connected?" before asking for credentials. It polls the Host every
 * five seconds, offers a manual refresh and a reconnect action, and treats a
 * missing Settings API (HTTP 404) as a neutral "not served" note rather than an
 * error the user should chase.
 *
 * @param {object} props - card props.
 * @param {(key: string) => string} props.t - locale lookup.
 * @param {number} props.refreshToken - bumped by the page after a successful save.
 * @param {string} props.formAppId - app id in the form, used before the first status arrives.
 * @param {string} props.formDomain - domain in the form, used before the first status arrives.
 * @returns {object} React element.
 */
function BridgeStatusCard({ t, refreshToken, formAppId, formDomain }) {
  const [status, setStatus] = React.useState(null);
  const [failure, setFailure] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [reconnecting, setReconnecting] = React.useState(false);
  const disposed = React.useRef(false);
  const inflight = React.useRef(false);

  React.useEffect(() => () => {
    disposed.current = true;
  }, []);

  const load = React.useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    try {
      const value = await fetchStatus();
      if (disposed.current) return;
      setStatus(value === null || typeof value !== 'object' ? null : value);
      setFailure(null);
    } catch (cause) {
      if (disposed.current) return;
      setFailure(statusFailureOf(cause));
    } finally {
      inflight.current = false;
      if (!disposed.current) setLoading(false);
    }
  }, []);

  // Poll while mounted; the cleanup also stops the timer when the settings page
  // unmounts, so a hidden page never keeps calling the Host.
  React.useEffect(() => {
    load();
    const timer = setInterval(() => load(), STATUS_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // A successful save can change what "connected" means (new credentials, new
  // domain), so refresh once as soon as the page reports one.
  React.useEffect(() => {
    if (refreshToken > 0) load();
  }, [refreshToken, load]);

  const onReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      const value = await reconnectBridge();
      if (disposed.current) return;
      if (value !== null && typeof value === 'object' && value.status !== null && typeof value.status === 'object') {
        setStatus(value.status);
      } else {
        await load();
      }
      setFailure(null);
    } catch (cause) {
      if (!disposed.current) setFailure(statusFailureOf(cause));
    } finally {
      if (!disposed.current) setReconnecting(false);
    }
  };

  const phase = status !== null && typeof status.phase === 'string'
    ? status.phase
    : failure !== null
      ? 'error'
      : 'unknown';
  const phaseKey = STATUS_PHASE_KEYS[phase];
  const phaseLabel = failure !== null && status === null
    ? failure.unavailable
      ? t('statusUnavailable')
      : t('statusLoadFailed')
    : status === null
      ? t('loading')
      : phaseKey
        ? t(phaseKey)
        : t('statusLoadFailed');
  const neverLoaded = status === null;
  const dotColor = neverLoaded && failure !== null
    ? failure.unavailable
      ? 'var(--dsw-alias-label-secondary)'
      : 'var(--dsw-alias-state-error-primary)'
    : STATUS_PHASE_COLORS[phase] ?? 'var(--dsw-alias-label-secondary)';

  const hostedAppId = status !== null && typeof status.appId === 'string' ? status.appId : '';
  const appIdText = maskDisplayAppId(hostedAppId !== '' ? hostedAppId : formAppId) || '—';
  const hostedDomain = status !== null && typeof status.domain === 'string' && status.domain !== '' ? status.domain : '';
  const domainText = (hostedDomain !== '' ? hostedDomain : String(formDomain ?? 'feishu')) === 'lark'
    ? t('domainLark')
    : t('domainFeishu');
  const botName = status !== null && typeof status.botName === 'string' ? status.botName : '';
  const lastEventText = status !== null && typeof status.lastEventAt === 'number' && status.lastEventAt > 0
    ? formatTimestamp(status.lastEventAt) || t('statusNever')
    : t('statusNever');
  const conversationsText = status !== null && Number.isFinite(status.conversations) ? String(status.conversations) : '—';
  const versionText = status !== null && typeof status.version === 'string' && status.version !== '' ? status.version : '—';
  const detailText = status !== null && (status.phase === 'error' || status.phase === 'disconnected') && typeof status.detail === 'string'
    ? status.detail
    : '';

  const meta = [
    { key: 'app', label: t('statusAppId'), value: appIdText, mono: true },
    { key: 'domain', label: t('statusDomain'), value: domainText, mono: false },
  ];
  if (botName !== '') meta.push({ key: 'bot', label: t('statusBot'), value: botName, mono: false });
  meta.push(
    { key: 'lastEvent', label: t('statusLastEvent'), value: lastEventText, mono: false },
    { key: 'conversations', label: t('statusConversations'), value: conversationsText, mono: true },
    { key: 'version', label: t('statusVersion'), value: versionText, mono: true },
  );

  const failureText = failure === null
    ? ''
    : failure.unavailable
      ? t('statusUnavailable')
      : (t('statusLoadFailed') + ' ' + (failure.message !== '' ? failure.message : '')).trim();
  const reconnectDisabled = reconnecting || status === null || status.phase === 'unconfigured' || status.phase === 'connecting';

  return h(
    'div',
    { 'data-feishu-bridge-status': phase, style: statusCardStyle },
    h(
      'div',
      { style: statusHeadStyle },
      h('span', { style: { ...statusDotStyle, background: dotColor } }),
      h('span', { style: { fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, t('statusLabel')),
      h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, '· ' + phaseLabel),
    ),
    failureText !== ''
      ? h(
          'div',
          {
            role: 'status',
            style: {
              fontSize: 12,
              lineHeight: '18px',
              color: failure !== null && failure.unavailable
                ? 'var(--dsw-alias-label-secondary)'
                : 'var(--dsw-alias-state-error-primary)',
            },
          },
          failureText,
        )
      : null,
    detailText !== ''
      ? h('div', { style: permissionDetailStyle }, t('statusDetail') + ' · ' + detailText)
      : null,
    h(
      'div',
      { style: statusGridStyle },
      ...meta.map((entry) =>
        h(
          'div',
          { key: entry.key, style: metaCellStyle },
          h('span', { style: metaLabelStyle }, entry.label),
          h('span', { style: entry.mono ? metaMonoStyle : metaValueStyle }, entry.value),
        ),
      ),
    ),
    h(
      'div',
      { style: statusActionsStyle },
      h(
        'button',
        {
          type: 'button',
          disabled: loading,
          onClick: () => load(),
          style: { ...secondaryButtonStyle, opacity: loading ? 0.6 : 1, cursor: loading ? 'not-allowed' : 'pointer' },
        },
        t('statusRefresh'),
      ),
      h(
        'button',
        {
          type: 'button',
          disabled: reconnectDisabled,
          onClick: onReconnect,
          style: { ...secondaryButtonStyle, opacity: reconnectDisabled ? 0.6 : 1, cursor: reconnectDisabled ? 'not-allowed' : 'pointer' },
        },
        reconnecting ? t('statusReconnecting') : t('statusReconnect'),
      ),
    ),
  );
}

/**
 * Feishu permission panel.
 *
 * Renders the same requirement list the Host checks, so the page states what
 * the bridge needs before the first API call. One click checks the tenant state
 * and, when something can be requested, immediately files the authorization
 * request; the outcome is reported per requirement and in a result banner.
 *
 * @param {object} props - panel props.
 * @param {(key: string) => string} props.t - locale lookup.
 * @param {{ requireMentionInGroup?: boolean, attachmentsEnabled?: boolean, quotedContext?: boolean }} props.features - live form flags.
 * @returns {object} React element.
 */
function PermissionsPanel({ t, features }) {
  const [phase, setPhase] = React.useState('idle');
  const [checked, setChecked] = React.useState(null);
  const [applied, setApplied] = React.useState(null);
  const [failure, setFailure] = React.useState(null);
  const disposed = React.useRef(false);

  React.useEffect(() => () => {
    disposed.current = true;
  }, []);

  const performApply = React.useCallback(async () => {
    setPhase('applying');
    setFailure(null);
    try {
      const value = await applyPermissions();
      if (disposed.current) return;
      setApplied(value !== null && typeof value === 'object' ? value : null);
      if (value !== null && typeof value === 'object' && value.check !== null && typeof value.check === 'object') {
        setChecked(value.check);
      }
    } catch (cause) {
      if (!disposed.current) setFailure(permissionsFailureOf(cause));
    } finally {
      if (!disposed.current) setPhase('idle');
    }
  }, []);

  const runCheck = React.useCallback(async () => {
    if (phase !== 'idle') return;
    setPhase('checking');
    setFailure(null);
    setApplied(null);
    try {
      const value = await checkPermissions();
      if (disposed.current) return;
      setChecked(value !== null && typeof value === 'object' ? value : null);
      if (value !== null && typeof value === 'object' && value.complete === false && value.canApply === true) {
        // A check that found requestable scopes is followed by the request
        // itself: the user asked for one click, not two.
        await performApply();
      }
    } catch (cause) {
      if (!disposed.current) setFailure(permissionsFailureOf(cause));
    } finally {
      if (!disposed.current) setPhase('idle');
    }
  }, [phase, performApply]);

  const onApply = () => {
    if (phase !== 'idle') return;
    performApply();
  };

  const requirements = checked !== null && Array.isArray(checked.requirements)
    ? checked.requirements
    : requirementsFor(features);
  const consoleBase = checked !== null && typeof checked.consoleBase === 'string' ? checked.consoleBase : '';
  const missingRequired = checked !== null && Array.isArray(checked.missingRequired) ? checked.missingRequired : [];
  const missingOptional = checked !== null && Array.isArray(checked.missingOptional) ? checked.missingOptional : [];
  const pendingScopes = checked !== null && Array.isArray(checked.pendingScopes) ? checked.pendingScopes : [];
  const undeclaredScopes = checked !== null && Array.isArray(checked.undeclaredScopes) ? checked.undeclaredScopes : [];
  const busy = phase !== 'idle';
  const canApply = checked !== null && checked.complete === false && checked.canApply === true;

  /**
   * Render one requirement row.
   * @param {object} requirement - check entry or local requirement.
   * @returns {object} React element.
   */
  const scopeRow = (requirement) => {
    const state = scopeStatusOf(requirement);
    const alternatives = Array.isArray(requirement.anyOf) ? requirement.anyOf.map(String) : [];
    const labelKey = SCOPE_LABEL_KEYS[requirement.key];
    const label = labelKey
      ? t(labelKey)
      : String(requirement.label?.zh ?? requirement.label?.en ?? requirement.key ?? '');
    const stateLabelKey = SCOPE_STATUS_LABEL_KEYS[state];
    const stateLabel = stateLabelKey ? t(stateLabelKey) : '';
    const grantedScope = requirement.grantedScope === null || requirement.grantedScope === undefined
      ? ''
      : String(requirement.grantedScope);
    const undeclaredScope = Array.isArray(requirement.undeclaredAlternatives) && requirement.undeclaredAlternatives.length > 0
      ? String(requirement.undeclaredAlternatives[0])
      : alternatives[0] ?? '';
    const details = [];
    if (state === 'granted' && grantedScope !== '') {
      details.push(h('div', { key: 'granted', style: permissionDetailStyle }, '✓ ' + grantedScope));
    } else if (state === 'pending') {
      details.push(h('div', { key: 'pending', style: permissionDetailStyle }, t('permissionsWaitingApproval')));
    } else if (state === 'undeclared') {
      details.push(
        h(
          'div',
          { key: 'undeclared', style: permissionDetailStyle },
          consoleBase !== '' && undeclaredScope !== ''
            ? h(
                'a',
                {
                  href: scopeConsoleUrl(consoleBase, undeclaredScope),
                  target: '_blank',
                  rel: 'noreferrer',
                  style: permissionLinkStyle,
                },
                t('permissionsOpenConsole'),
              )
            : h('span', null, t('permissionsUndeclared')),
        ),
      );
    }
    return h(
      'div',
      { key: String(requirement.key ?? label), 'data-feishu-scope-status': state, style: permissionRowStyle },
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
        h(
          'span',
          { style: { fontSize: 12, lineHeight: '18px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)' } },
          label,
        ),
        h('span', { style: badgeStyle }, requirement.required ? t('permissionsRequiredBadge') : t('permissionsOptionalBadge')),
        stateLabel !== ''
          ? h(
              'span',
              { style: { marginLeft: 'auto', fontSize: 11, lineHeight: '16px', color: SCOPE_STATUS_COLORS[state] } },
              stateLabel,
            )
          : null,
      ),
      h('div', { style: permissionScopesStyle }, alternatives.join(' · ')),
      ...details,
    );
  };

  const banner = checked === null || typeof checked.complete !== 'boolean'
    ? null
    : h(
        'div',
        { role: 'status', style: checked.complete ? permissionsBannerStyles.complete : permissionsBannerStyles.incomplete },
        checked.complete
          ? t('permissionsComplete')
          : t('permissionsIncomplete') + ' · ' + missingRequired.length,
      );

  const metaNodes = [];
  if (checked !== null && typeof checked.checkedAt === 'number' && checked.checkedAt > 0) {
    metaNodes.push(
      h(
        'div',
        { key: 'checkedAt', style: permissionDetailStyle },
        t('permissionsCheckedAt') + ' · ' + (formatTimestamp(checked.checkedAt) || '—'),
      ),
    );
  }
  if (pendingScopes.length > 0) {
    metaNodes.push(
      h(
        'div',
        { key: 'pendingScopes', style: permissionDetailStyle },
        t('permissionsPendingScopes') + ' · ',
        h('span', { style: permissionScopesStyle }, pendingScopes.join(' · ')),
      ),
    );
  }
  if (undeclaredScopes.length > 0) {
    metaNodes.push(
      h(
        'div',
        { key: 'undeclaredScopes', style: permissionDetailStyle },
        t('permissionsUndeclaredScopes') + ' · ',
        h('span', { style: permissionScopesStyle }, undeclaredScopes.join(' · ')),
      ),
    );
  }

  let appliedNode = null;
  if (applied !== null) {
    const codeKey = APPLY_CODE_KEYS[applied.code];
    const appliedText = codeKey ? t(codeKey) : t('permissionsApplied');
    const message = typeof applied.message === 'string' && applied.message !== '' && applied.message !== appliedText
      ? applied.message
      : '';
    appliedNode = h(
      'div',
      { role: 'status', style: applied.code === 'applied' ? permissionsBannerStyles.complete : permissionsBannerStyles.neutral },
      message === '' ? appliedText : appliedText + ' · ' + message,
    );
  }

  let failureNode = null;
  if (failure !== null) {
    let text = '';
    let muted = false;
    if (failure.kind === 'unavailable') {
      text = t('permissionsUnavailable');
      muted = true;
    } else if (failure.kind === 'not-configured') {
      text = t('permissionsNotConfigured');
      muted = true;
    } else if (failure.kind === 'feishu') {
      const hint = failure.feishuCode === 212003
        ? t('permissionsApplyOverLimit')
        : failure.feishuCode === 212001
          ? t('permissionsApplySuperScope')
          : '';
      text = [failure.message, hint].filter((part) => typeof part === 'string' && part !== '').join(' · ');
    } else {
      text = (t('permissionsFailed') + ' ' + failure.message).trim();
    }
    failureNode = h(
      'div',
      {
        role: 'alert',
        style: {
          fontSize: 12,
          lineHeight: '18px',
          color: muted ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-state-error-primary)',
          wordBreak: 'break-word',
        },
      },
      text,
    );
  }

  const primaryLabel = phase === 'checking'
    ? t('permissionsChecking')
    : phase === 'applying'
      ? t('permissionsApplying')
      : checked !== null
        ? t('permissionsRecheck')
        : t('permissionsCheck');

  return h(
    'div',
    { 'data-feishu-permissions': phase, style: permissionsPanelStyle },
    h('p', { style: permissionsIntroStyle }, t('permissionsIntro')),
    banner,
    missingOptional.length > 0
      ? h('div', { style: permissionDetailStyle }, t('permissionsOptionalMissing') + ' · ' + missingOptional.length)
      : null,
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } }, ...requirements.map(scopeRow)),
    ...metaNodes,
    appliedNode,
    failureNode,
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
      h(
        'button',
        {
          type: 'button',
          disabled: busy,
          onClick: runCheck,
          style: {
            ...permissionsPrimaryButtonStyle,
            opacity: busy ? 0.6 : 1,
            cursor: busy ? 'not-allowed' : 'pointer',
          },
        },
        primaryLabel,
      ),
      canApply
        ? h(
            'button',
            {
              type: 'button',
              disabled: busy,
              onClick: onApply,
              style: {
                ...secondaryButtonStyle,
                opacity: busy ? 0.6 : 1,
                cursor: busy ? 'not-allowed' : 'pointer',
              },
            },
            t('permissionsApply'),
          )
        : null,
    ),
  );
}

/**
 * The configuration body, shared by both entry points.
 *
 * Two slots can show this page: the plugin row's own configuration page and a
 * top-level settings section. They differ only in how the Host form reaches the
 * component (a `form` prop versus a synthesized `useConfig` hook), so the body
 * takes the resolved snapshot and write function rather than the form object.
 *
 * @param {object} props - resolved page props.
 * @param {object} props.state - form snapshot.
 * @param {(ops: object[]) => Promise<boolean>} props.mutate - write function.
 * @param {(key: string) => string} props.t - locale lookup.
 * @returns {object|null} React element.
 */
function FeishuAgentBody({ state, mutate, t, catalog, loadCatalog, onSaved, settings }) {
  // `state`/`catalog` are resolved by the caller from plain store props.
  const [advanced, setAdvanced] = React.useState(false);
  const [draft, setDraft] = React.useState({});
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState(0);
  const [saveError, setSaveError] = React.useState('');
  const [helpNote, setHelpNote] = React.useState('');
  // Bumped after a successful save; the status card refreshes on the same tick
  // so new credentials or a new domain show their effect immediately.
  const [statusRefreshToken, setStatusRefreshToken] = React.useState(0);
  // Settings page tab. Panels stay mounted so unsaved edits survive switching.
  const [activeTab, setActiveTab] = React.useState('connection');
  // Scope the tab/panel ids to this instance: the settings page and the plugin
  // row page can both be mounted, and element ids must not collide.
  const tabUid = React.useId();

  React.useEffect(() => {
    if (typeof loadCatalog === 'function') loadCatalog();
  }, []);

  if (!state) return null;
  if (state.status === 'unavailable') {
    return h('div', { style: { padding: 16, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, t('unavailable'));
  }
  if (state.status === 'loading' || state.value === undefined) {
    return h('div', { style: { padding: 16, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, t('loading'));
  }

  const value = state.value ?? {};
  const writable = state.writable !== false;
  // A secret field is reported by reference, never by value: keep a local
  // override that only becomes a write when the user types something.
  const secretStored = read(value, ['connection', 'appSecret'], '') !== '';
  const secretInput = draft.secret ?? '';

  /**
   * Buffer one edit; the whole page submits together.
   * @param {string[]} path - nested field path.
   * @param {unknown} next - the new value.
   */
  const edit = (path, next) => {
    setDraft((current) => ({ ...current, [path.join('.')]: next }));
    setFailed(false);
  };

  /**
   * Read the buffered-or-stored value for one field.
   * @param {string[]} path - nested field path.
   * @param {unknown} fallback - value when absent.
   * @returns {unknown} the effective value.
   */
  const current = (path, fallback) => {
    const key = path.join('.');
    return key in draft ? draft[key] : read(value, path, fallback);
  };

  // ── card template authoring aids ─────────────────────────────────────────
  //
  // The template is the only raw-JSON field on this page, and a malformed one
  // is only discovered by the Host at render time (it logs and falls back to
  // the default). Three aids sit next to the editor: hand the job to an Agent,
  // start from the built-in template, and validate while typing.
  const inlineTemplate = String(current(['card', 'templateInline'], '') ?? '');
  const inlineReport = inlineTemplate.trim().length > 0 ? validateCardTemplate(inlineTemplate) : null;

  /** The prompt an Agent receives, including the template currently edited. */
  const templatePrompt = () => buildCardAgentPrompt(String(current(['card', 'templateInline'], '') ?? ''));

  /** Open a guided Agent session; fall back to the clipboard when unavailable. */
  const onOpenAgent = async () => {
    const prompt = templatePrompt();
    let opened = false;
    try {
      opened = pluginActions.openAgentSession?.(prompt) === true;
    } catch {
      opened = false;
    }
    if (opened) {
      setHelpNote(t('templateHelpSession'));
      return;
    }
    const copied = await copyText(prompt);
    setHelpNote(copied ? t('templateHelpCopied') : t('templateHelpSessionFailed'));
  };

  /** Copy the guidance prompt for pasting into any DSH session. */
  const onCopyPrompt = async () => {
    const copied = await copyText(templatePrompt());
    setHelpNote(copied ? t('templateHelpCopied') : t('templateHelpSessionFailed'));
  };

  /** Replace the editor with the built-in template, asking before a loss. */
  const onLoadStarter = () => {
    const existing = String(current(['card', 'templateInline'], '') ?? '');
    if (existing.trim().length > 0 && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm(t('templateHelpConfirmReplace'))) return;
    }
    edit(['card', 'templateInline'], starterTemplateJson());
    setHelpNote('');
  };

  /** Live validation state rendered under the template editor. */
  const templateStatus = () => {
    if (inlineReport === null) {
      return h(
        'div',
        { style: { marginTop: 6, fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
        t('templateInlineEmpty'),
      );
    }
    const stats = inlineReport.stats;
    const summaryText = `${stats.bytes} B · ${stats.elementCount} 元素 · ${stats.sections.length} 区块 · ${stats.placeholders.length} 占位符`;
    const rows = [];
    if (inlineReport.errors.length > 0) {
      rows.push(
        h(
          'div',
          { key: 'head', style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12 } },
          `${t('templateInlineInvalid')} · ${summaryText}`,
        ),
      );
      inlineReport.errors.slice(0, 4).forEach((issue, index) => {
        rows.push(
          h(
            'div',
            {
              key: `error-${index}`,
              style: {
                color: 'var(--dsw-alias-state-error-primary)',
                fontSize: 11,
                lineHeight: '16px',
              },
            },
            `${issue.code}${issue.path ? ` @ ${issue.path}` : ''}：${issue.message}`,
          ),
        );
      });
      if (inlineReport.errors.length > 4) {
        rows.push(
          h(
            'div',
            { key: 'error-more', style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
            `…还有 ${inlineReport.errors.length - 4} 条错误`,
          ),
        );
      }
    } else {
      rows.push(
        h(
          'div',
          { key: 'head', style: { color: 'var(--dsw-alias-state-success-primary)', fontSize: 12 } },
          `✓ ${t('templateInlineValid')} · ${summaryText}`,
        ),
      );
      inlineReport.warnings.slice(0, 4).forEach((issue, index) => {
        rows.push(
          h(
            'div',
            {
              key: `warning-${index}`,
              style: { color: 'var(--dsw-alias-state-warn-primary)', fontSize: 11, lineHeight: '16px' },
            },
            `${t('templateInlineWarnings')} · ${issue.code}${issue.path ? ` @ ${issue.path}` : ''}：${issue.message}`,
          ),
        );
      });
    }
    return h('div', { style: { marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 } }, ...rows);
  };

  const onSave = async () => {
    setBusy(true);
    setFailed(false);
    setSaveError('');
    try {
      const ops = buildSaveOps(draft, secretInput);
      if (ops.length === 0) {
        setSavedAt(Date.now());
        return;
      }

      // Prefer the settings Remote directly: it answers with the Host's own
      // refusal reason, which the form's boolean write result discards.
      if (settings && typeof settings.mutate === 'function') {
        const result = await settings.mutate(ENTRY_ID, ops, state.revision);
        if (result && result.ok === false) {
          setSaveError(`${result.error?.code ?? 'error'}：${result.error?.message ?? ''}`);
          setFailed(true);
          return;
        }
      } else {
        const accepted = await mutate(ops);
        if (!accepted) {
          setSaveError(t('saveRejected'));
          setFailed(true);
          return;
        }
      }
      setDraft({});
      setSavedAt(Date.now());
      setStatusRefreshToken((token) => token + 1);
      if (typeof onSaved === 'function') onSaved();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const disabled = busy || !writable;

  /**
   * Render a text input bound to one nested field.
   * @param {string[]} path - nested path.
   * @param {string} label - field label.
   * @param {string} [hint] - help text.
   * @param {object} [extra] - input overrides.
   * @returns {object} React element.
   */
  const textField = (path, label, hint, extra = {}) =>
    h(
      Field,
      { label, hint },
      h('input', {
        type: 'text',
        value: String(current(path, '') ?? ''),
        disabled,
        placeholder: extra.placeholder,
        onChange: (event) => edit(path, event.target.value),
        style: inputStyle,
      }),
    );

  /**
   * Render a multi-line text box bound to one nested field.
   *
   * @param {string[]} path - nested path.
   * @param {string} label - field label.
   * @param {string} [hint] - help text.
   * @param {number} [rows] - visible line count.
   * @returns {object} React element.
   */
  const textAreaField = (path, label, hint, rows = 4) =>
    h(
      Field,
      { label, hint },
      h('textarea', {
        value: String(current(path, '') ?? ''),
        disabled,
        rows,
        onChange: (event) => edit(path, event.target.value),
        style: { ...inputStyle, height: 'auto', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 },
      }),
    );

  /**
   * Render a numeric input bound to one nested field.
   * @param {string[]} path - nested path.
   * @param {string} label - field label.
   * @param {string} [hint] - help text.
   * @returns {object} React element.
   */
  const numberField = (path, label, hint) =>
    h(
      Field,
      { label, hint },
      h('input', {
        type: 'number',
        value: Number(current(path, 0) ?? 0),
        disabled,
        min: 0,
        onChange: (event) => edit(path, Number(event.target.value)),
        style: inputStyle,
      }),
    );

  /**
   * Render a line-list editor bound to one string-array field.
   * @param {string[]} path - nested path.
   * @param {string} label - field label.
   * @param {string} hint - help text.
   * @returns {object} React element.
   */
  const listField = (path, label, hint) =>
    h(
      Field,
      { label, hint },
      h('textarea', {
        value: (Array.isArray(current(path, [])) ? current(path, []) : []).join('\n'),
        disabled,
        placeholder: 'ou_xxxxxxxx',
        onChange: (event) =>
          edit(
            path,
            event.target.value
              .split('\n')
              .map((line) => line.trim())
              .filter((line) => line.length > 0),
          ),
        style: textareaStyle,
      }),
    );

  /**
   * Render a select bound to one nested field.
   * @param {string[]} path - nested path.
   * @param {string} label - field label.
   * @param {Array<[string, string]>} options - value/label pairs.
   * @param {string} [hint] - help text.
   * @returns {object} React element.
   */
  const selectField = (path, label, options, hint) =>
    h(
      Field,
      { label, hint },
      h(
        'select',
        {
          value: String(current(path, options[0][0]) ?? options[0][0]),
          disabled,
          onChange: (event) => edit(path, event.target.value),
          style: inputStyle,
        },
        ...options.map(([optionValue, optionLabel]) => h('option', { key: optionValue, value: optionValue }, t(optionLabel))),
      ),
    );

  // ── model / preset selectors ─────────────────────────────────────────────
  //
  // Choices come from the Host catalogs rather than free text, so a value that
  // cannot route is not offered in the first place. When a catalog is missing
  // (for example a deployment without the session Remote), each field degrades
  // to a plain text input instead of disappearing.

  // The catalog store's snapshot is `{ status, models, presets, error }` — the
  // Remote's payloads, not a settings-form snapshot with a `value` wrapper.
  const modelCatalog = catalog?.models ?? null;
  const presetRoster = catalog?.presets ?? null;
  // Three states matter: no catalog face at all (this seat did not receive the
  // hook, so fall back to text), a catalog that has not arrived yet (show a
  // disabled placeholder), and a loaded catalog (offer real choices).
  const hasCatalog = catalog !== null && catalog !== undefined;
  const catalogReady = !hasCatalog || catalog.status === 'ready';

  /**
   * A disabled selector standing in while a catalog loads, so the field never
   * flashes a text input and then turn into a menu.
   * @param {string} label - field label.
   * @param {string} [hint] - help text.
   * @returns {object} React element.
   */
  const loadingField = (label, hint) =>
    h(
      Field,
      { label, hint },
      h(
        'select',
        { disabled: true, style: inputStyle },
        h('option', { value: '' }, t('loadingChoices')),
      ),
    );
  const selectedProvider = String(current(['session', 'provider'], '') ?? '');
  const selectedModel = String(current(['session', 'model'], '') ?? '');
  const groups = Array.isArray(modelCatalog) ? [] : (modelCatalog?.groups ?? []);

  /**
   * Find one model entry across every provider group.
   * @param {string} provider - provider id, or '' to match any.
   * @param {string} model - model id.
   * @returns {{ provider: string, entry: object } | null} the match.
   */
  const findModel = (provider, model) => {
    for (const group of groups) {
      if (provider && group.id !== provider) continue;
      const entry = (group.models ?? []).find((candidate) => candidate.id === model);
      if (entry) return { provider: group.id, entry };
    }
    return null;
  };

  /**
   * The model selector: provider and model are one choice.
   *
   * A route is the pair, so offering two dropdowns let the page represent
   * combinations that do not exist. Grouping by provider keeps the list
   * navigable while a single pick records both fields.
   */
  const modelField = () => {
    if (!Array.isArray(modelCatalog?.groups)) {
      return catalogReady
        ? textField(['session', 'model'], t('model'), t('modelHint'))
        : loadingField(t('model'), t('modelHint'));
    }
    const SEP = '\u0000';
    /** @type {object[]} */
    const options = [h('option', { key: '__default', value: '' }, t('followDefault'))];

    for (const group of groups) {
      const models = group.models ?? [];
      if (models.length === 0) continue;
      options.push(
        h(
          'optgroup',
          { key: group.id, label: group.name || group.id },
          ...models.map((model) =>
            h('option', { key: `${group.id}:${model.id}`, value: `${group.id}${SEP}${model.id}` }, model.name || model.id),
          ),
        ),
      );
    }

    // The stored value may name a route this deployment no longer offers; show
    // it as selected rather than silently snapping the selection to empty.
    let value = '';
    if (selectedProvider && selectedModel) {
      value = `${selectedProvider}${SEP}${selectedModel}`;
      const known = groups.some(
        (group) => group.id === selectedProvider && (group.models ?? []).some((model) => model.id === selectedModel),
      );
      if (!known) {
        options.push(
          h('option', { key: '__stale', value }, `${selectedProvider} / ${selectedModel}（${t('notAvailable')}）`),
        );
      }
    } else if (selectedModel) {
      const match = findModel('', selectedModel);
      if (match) value = `${match.provider}${SEP}${selectedModel}`;
      else options.push(h('option', { key: '__stale', value: '' }, `${selectedModel}（${t('notAvailable')}）`));
    } else if (selectedProvider && !groups.some((group) => group.id === selectedProvider)) {
      // A provider selected without a model: surface it so the pick is not lost.
      options.push(h('option', { key: '__stale', value: '' }, `${selectedProvider} / —（${t('notAvailable')}）`));
    }

    const onChange = (event) => {
      const raw = event.target.value;
      if (raw === '') {
        setDraft((currentDraft) => ({ ...currentDraft, 'session.provider': '', 'session.model': '' }));
        setFailed(false);
        return;
      }
      const [provider, model] = raw.split(SEP);
      setDraft((currentDraft) => ({ ...currentDraft, 'session.provider': provider, 'session.model': model }));
      setFailed(false);
    };

    return h(
      Field,
      { label: t('model'), hint: t('modelHintGrouped') },
      h('select', { value, disabled, onChange, style: inputStyle }, ...options),
    );
  };

  /** Thinking effort: the selected model's own effort list, when it advertises one. */
  const effortField = () => {
    const match = findModel(selectedProvider, selectedModel);
    const advertised = match?.entry?.reasoning?.efforts;
    const options = [['', t('followDefault')]];
    if (Array.isArray(advertised) && advertised.length > 0) {
      for (const effort of advertised) options.push([effort.id, effort.name || effort.id]);
    } else {
      for (const id of ['low', 'medium', 'high', 'xhigh', 'max']) options.push([id, id]);
    }
    const currentEffort = String(current(['session', 'reasoningEffort'], '') ?? '');
    if (currentEffort && !options.some(([value]) => value === currentEffort)) {
      options.push([currentEffort, `${currentEffort}（${t('notAvailable')}）`]);
    }
    return h(
      Field,
      { label: t('reasoningEffort'), hint: Array.isArray(advertised) && advertised.length > 0 ? t('reasoningEffortHint') : t('reasoningEffortHintFallback') },
      h(
        'select',
        {
          value: currentEffort,
          disabled,
          onChange: (event) => edit(['session', 'reasoningEffort'], event.target.value),
          style: inputStyle,
        },
        ...options.map(([value, label]) => h('option', { key: value, value }, label)),
      ),
    );
  };

  /** Agent preset selector: the deployment's roster. */
  const presetField = () => {
    if (!Array.isArray(presetRoster)) {
      return catalogReady
        ? textField(['session', 'agentPreset'], t('agentPreset'), t('agentPresetHint'))
        : loadingField(t('agentPreset'), t('agentPresetHint'));
    }
    const options = [['', t('followDefault')]];
    for (const preset of presetRoster) {
      const label = preset.name && preset.name !== preset.id ? `${preset.name}（${preset.id}）` : preset.id;
      options.push([preset.id, preset.broken ? `${label} — ${t('presetBroken')}` : label]);
    }
    const currentPreset = String(current(['session', 'agentPreset'], '') ?? '');
    if (currentPreset && !presetRoster.some((preset) => preset.id === currentPreset)) {
      options.push([currentPreset, `${currentPreset}（${t('notAvailable')}）`]);
    }
    return h(
      Field,
      { label: t('agentPreset'), hint: t('agentPresetHint') },
      h(
        'select',
        {
          value: currentPreset,
          disabled,
          onChange: (event) => edit(['session', 'agentPreset'], event.target.value),
          style: inputStyle,
        },
        ...options.map(([value, label]) => h('option', { key: value, value }, label)),
      ),
    );
  };

  /**
   * Move the selected tab with the left/right arrow keys.
   * @param {object} event - keydown event from the tab list.
   */
  const onTabKeyDown = (event) => {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (offset === 0) return;
    event.preventDefault();
    const index = SETTINGS_TABS.findIndex((entry) => entry.key === activeTab);
    const next = SETTINGS_TABS[(index + offset + SETTINGS_TABS.length) % SETTINGS_TABS.length];
    setActiveTab(next.key);
    if (typeof document !== 'undefined') document.getElementById('feishu-agent-tab-' + next.key + '-' + tabUid)?.focus();
  };

  const colorOptions = TEMPLATE_COLORS.map(([color, key]) => [color, key]);

  return h(
    'div',
    { 'data-feishu-agent-page': '1', style: { padding: '4px 0 24px' } },
    h(
      'div',
      { style: { marginBottom: 20 } },
      h('h2', { style: { margin: '0 0 6px', fontSize: 16, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, t('title')),
      h('p', { style: { margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' } }, t('description')),
    ),

    h(TabBar, { active: activeTab, onSelect: setActiveTab, onKeyDown: onTabKeyDown, t, uid: tabUid }),

    h(TabPanel, { tab: 'connection', active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t('connection') },
        h(BridgeStatusCard, {
          t,
          refreshToken: statusRefreshToken,
          formAppId: String(current(['connection', 'appId'], '') ?? ''),
          formDomain: String(current(['connection', 'domain'], 'feishu') ?? 'feishu'),
        }),
        textField(['connection', 'appId'], t('appId'), t('appIdHint')),
        h(
          Field,
          { label: t('appSecret'), hint: t('appSecretHint') },
          h('input', {
            type: 'password',
            value: secretInput,
            disabled,
            placeholder: secretStored ? '••••••••（' + t('appSecretStored') + '）' : '',
            autoComplete: 'new-password',
            onChange: (event) => {
              setDraft((currentDraft) => ({ ...currentDraft, secret: event.target.value, clearSecret: false }));
              setFailed(false);
            },
            style: inputStyle,
          }),
          secretStored
            ? h(
                'label',
                { style: { display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
                h('input', {
                  type: 'checkbox',
                  checked: draft.clearSecret === true,
                  disabled,
                  onChange: (event) => {
                    setDraft((currentDraft) => ({ ...currentDraft, clearSecret: event.target.checked, secret: '' }));
                    setFailed(false);
                  },
                }),
                t('appSecretClear'),
              )
            : null,
        ),
        selectField(['connection', 'domain'], t('domain'), [
          ['feishu', 'domainFeishu'],
          ['lark', 'domainLark'],
        ]),
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 } },
          selectField(['connection', 'logLevel'], t('logLevel'), [
            ['error', 'error'],
            ['warn', 'warn'],
            ['info', 'info'],
            ['debug', 'debug'],
          ]),
          h(Toggle, {
            label: t('debug'),
            checked: current(['connection', 'debug'], false) === true,
            disabled,
            onChange: (next) => edit(['connection', 'debug'], next),
          }),
        ),
      ),
    ),

    h(TabPanel, { tab: 'permissions', active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t('permissionsTitle') },
        h(PermissionsPanel, {
          t,
          features: {
            requireMentionInGroup: current(['access', 'requireMentionInGroup'], true) === true,
            attachmentsEnabled: current(['attachments', 'enabled'], true) === true,
            quotedContext: current(['session', 'context', 'quoted'], true) !== false,
          },
        }),
      ),

      h(
        Section,
        { title: t('access') },
        selectField(['access', 'mode'], t('mode'), [
          ['open', 'modeOpen'],
          ['allowlist', 'modeAllowlist'],
        ]),
        String(current(['access', 'mode'], 'open')) === 'allowlist'
          ? h(
              'div',
              null,
              listField(['access', 'allowUsers'], t('allowUsers'), t('allowUsersHint')),
              listField(['access', 'allowChats'], t('allowChats'), t('allowChatsHint')),
            )
          : null,
        h(Toggle, {
          label: t('requireMention'),
          checked: current(['access', 'requireMentionInGroup'], true) === true,
          disabled,
          onChange: (next) => edit(['access', 'requireMentionInGroup'], next),
        }),
      ),
    ),

    h(TabPanel, { tab: 'session', active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t('session') },
        textField(['session', 'workspace'], t('workspace'), t('workspaceHint'), { placeholder: '/home/me/Projects/foo' }),
        modelField(),
        effortField(),
        presetField(),
        catalog?.error
          ? h(
              'div',
              {
                role: 'status',
                style: { marginBottom: 14, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
              },
              `${t('catalogUnavailable')}（${catalog.error}）`,
            )
          : null,
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 } },
          numberField(['session', 'idleTimeoutMin'], t('idleTimeoutMin'), t('idleTimeoutHint')),
          numberField(['session', 'maxSessions'], t('maxSessions')),
        ),
        selectField(['session', 'busyMode'], t('busyMode'), [
          ['steer', 'busySteer'],
          ['queue', 'busyQueue'],
          ['reject', 'busyReject'],
        ]),
      ),

      h(
        Section,
        { title: t('agentPromptSection') },
        textAreaField(['session', 'prompt'], t('agentPrompt'), t('agentPromptHint'), 5),
      ),
    ),

    h(TabPanel, { tab: 'card', active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t('card') },
        h(Toggle, {
          label: t('showTools'),
          checked: current(['card', 'showTools'], true) === true,
          disabled,
          onChange: (next) => edit(['card', 'showTools'], next),
        }),
        h(Toggle, {
          label: t('showThinking'),
          checked: current(['card', 'showThinking'], true) === true,
          disabled,
          onChange: (next) => edit(['card', 'showThinking'], next),
        }),
        h(Toggle, {
          label: t('foldCodeBlocks'),
          checked: current(['card', 'foldCodeBlocks'], true) === true,
          disabled,
          onChange: (next) => edit(['card', 'foldCodeBlocks'], next),
        }),
        h(Toggle, {
          label: t('showFooter'),
          checked: current(['card', 'showFooter'], true) === true,
          disabled,
          onChange: (next) => edit(['card', 'showFooter'], next),
        }),
        h(Toggle, {
          label: t('showAdvanced'),
          checked: advanced,
          onChange: setAdvanced,
        }),
        advanced
          ? null
          : h(
              'div',
              { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 4 } },
              h(
                'span',
                { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
                t('templateHelpTeaser'),
              ),
              h(
                'button',
                { type: 'button', disabled, onClick: onOpenAgent, style: secondaryButtonStyle },
                t('templateHelpAgent'),
              ),
            ),
        advanced
          ? h(
              'div',
              { style: { marginTop: 8 } },
              h(
                'div',
                { style: helpPanelStyle },
                h(
                  'div',
                  { style: { fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } },
                  t('templateHelpTitle'),
                ),
                h(
                  'p',
                  { style: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' } },
                  t('templateHelpBody'),
                ),
                h(
                  'div',
                  { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
                  h(
                    'button',
                    { type: 'button', disabled, onClick: onOpenAgent, style: secondaryButtonStyle },
                    t('templateHelpAgent'),
                  ),
                  h(
                    'button',
                    { type: 'button', disabled, onClick: onLoadStarter, style: secondaryButtonStyle },
                    t('templateHelpStarter'),
                  ),
                  h(
                    'button',
                    { type: 'button', disabled, onClick: onCopyPrompt, style: secondaryButtonStyle },
                    t('templateHelpCopy'),
                  ),
                ),
                helpNote
                  ? h(
                      'div',
                      { role: 'status', style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
                      helpNote,
                    )
                  : null,
                h(
                  'details',
                  null,
                  h(
                    'summary',
                    { style: { cursor: 'pointer', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
                    t('templateHelpReference'),
                  ),
                  h(
                    'div',
                    {
                      style: {
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                        gap: 16,
                        marginTop: 8,
                      },
                    },
                    h(ReferenceTable, {
                      title: t('templateHelpPlaceholders'),
                      rows: PLACEHOLDER_DOCS.map((entry) => [`{{${entry.name}}}`, entry.summary]),
                    }),
                    h(ReferenceTable, {
                      title: t('templateHelpSections'),
                      rows: SECTION_DOCS.map((entry) => [entry.name, entry.summary]),
                    }),
                  ),
                ),
                h(
                  'div',
                  { style: { fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-secondary)' } },
                  t('templateHelpDocs'),
                ),
              ),
              textField(['card', 'template'], t('template'), t('templateHint'), { placeholder: 'ticket' }),
              h(
                Field,
                { label: t('templateInline'), hint: t('templateInlineHint') },
                h('textarea', {
                  value: inlineTemplate,
                  disabled,
                  onChange: (event) => edit(['card', 'templateInline'], event.target.value),
                  style: { ...textareaStyle, minHeight: 120, fontFamily: 'ui-monospace, monospace', fontSize: 12 },
                }),
                templateStatus(),
              ),
              h(
                'div',
                { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 } },
                selectField(['card', 'runningTemplate'], t('runningTemplate'), colorOptions),
                selectField(['card', 'successTemplate'], t('successTemplate'), colorOptions),
                selectField(['card', 'partialTemplate'], t('partialTemplate'), colorOptions),
                selectField(['card', 'failedTemplate'], t('failedTemplate'), colorOptions),
                selectField(['card', 'stoppedTemplate'], t('stoppedTemplate'), colorOptions),
              ),
              h(Toggle, {
                label: t('toolsExpanded'),
                checked: current(['card', 'toolsExpanded'], false) === true,
                disabled,
                onChange: (next) => edit(['card', 'toolsExpanded'], next),
              }),
              h(Toggle, {
                label: t('thinkingExpanded'),
                checked: current(['card', 'thinkingExpanded'], false) === true,
                disabled,
                onChange: (next) => edit(['card', 'thinkingExpanded'], next),
              }),
              h(
                'div',
                { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 } },
                numberField(['card', 'thinkingMaxChars'], t('thinkingMaxChars')),
                numberField(['card', 'toolMaxChars'], t('toolMaxChars')),
                numberField(['card', 'updateIntervalMs'], t('updateIntervalMs'), t('updateIntervalHint')),
              ),
            )
          : null,
      ),
    ),

    h(TabPanel, { tab: 'interaction', active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t('interaction') },
        h(Toggle, {
          label: t('forwardApprovals'),
          checked: current(['interaction', 'forwardApprovals'], true) === true,
          disabled,
          onChange: (next) => edit(['interaction', 'forwardApprovals'], next),
        }),
        h(Toggle, {
          label: t('forwardQuestions'),
          checked: current(['interaction', 'forwardQuestions'], true) === true,
          disabled,
          onChange: (next) => edit(['interaction', 'forwardQuestions'], next),
        }),
        numberField(['interaction', 'answerTimeoutSec'], t('answerTimeoutSec')),
      ),

      h(
        Section,
        { title: t('attachments') },
        h(Toggle, {
          label: t('attachmentsEnabled'),
          checked: current(['attachments', 'enabled'], true) === true,
          disabled,
          onChange: (next) => edit(['attachments', 'enabled'], next),
        }),
        h('p', { style: { margin: '0 0 12px', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' } }, t('attachmentsHint')),
        textField(['attachments', 'directory'], t('attachmentsDirectory')),
        numberField(['attachments', 'maxBytes'], t('maxBytes')),
      ),

      h(
        Section,
        { title: t('reaction') },
        h(Toggle, {
          label: t('reactionEnabled'),
          checked: current(['reaction', 'enabled'], true) === true,
          disabled,
          onChange: (next) => edit(['reaction', 'enabled'], next),
        }),
        h('p', { style: { margin: '0 0 12px', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' } }, t('reactionHint')),
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 } },
          textField(['reaction', 'typing'], t('reactionTyping'), t('reactionTypingHint'), { placeholder: 'Typing' }),
          textField(['reaction', 'done'], t('reactionDone'), t('reactionDoneHint'), { placeholder: 'DONE' }),
          textField(['reaction', 'failed'], t('reactionFailed'), t('reactionFailedHint'), { placeholder: 'PETRIFIED' }),
        ),
      ),
    ),
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 } },
      h(
        'button',
        {
          type: 'button',
          disabled: disabled || Object.keys(draft).length === 0,
          onClick: onSave,
          style: {
            height: 32,
            padding: '0 16px',
            borderRadius: 8,
            border: 'none',
            background: 'var(--dsw-alias-brand-primary)',
            color: '#fff',
            fontSize: 13,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.6 : 1,
          },
        },
        busy ? t('saving') : t('save'),
      ),
      failed
        ? h(
            'span',
            { role: 'alert', style: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' } },
            saveError || t('saveFailed'),
          )
        : !writable
          ? h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('readOnly'))
          : savedAt > 0
            ? h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('saved'))
            : null,
    ),
  );
}

/**
 * Page rendered on the plugin row's own configuration page in Plugins.
 * @param {object} props - slot props carrying the Host form.
 * @returns {object|null} React element.
 */
function PluginRowConfigPage(props) {
  const t = typeof props.t === 'function' ? props.t : (key) => key;
  const form = props.form;
  const { state, catalog, refresh } = usePageSources(props);
  if (props.view === 'summary') {
    return h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('description'));
  }
  // Without the injected form, fall back to the owner-supplied snapshot pair.
  const resolvedState = state ?? (form ? form.state : null);
  const mutate = typeof props.mutate === 'function' ? props.mutate : form?.mutate ?? ((ops) => pluginSources.form?.mutate(ops));
  if (!resolvedState || typeof mutate !== 'function') {
    return h('div', { style: { padding: 16, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, t('unavailable'));
  }
  return h(PageBoundary, null, h(FeishuAgentBody, {
    state: resolvedState,
    mutate,
    t,
    catalog,
    loadCatalog: props.loadCatalog,
    onSaved: refresh,
    settings: pluginSources.settings,
  }));
}

/**
 * Page rendered as a top-level Settings section.
 *
 * This is the discoverable seat: Settings → Feishu agent. The section slot hands
 * a component the form through the injected hooks compartment, so the snapshot
 * arrives as `useConfig`.
 *
 * @param {object} props - section props.
 * @returns {object|null} React element.
 */
function SettingsSectionPage(props) {
  const t = typeof props.t === 'function' ? props.t : (key) => key;
  const { state, catalog, refresh } = usePageSources(props);
  const mutate = typeof props.mutate === 'function' ? props.mutate : (ops) => pluginSources.form?.mutate(ops);
  if (!state || typeof mutate !== 'function') {
    return h('div', { style: { padding: 16, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } }, t('unavailable'));
  }
  return h(PageBoundary, null, h(FeishuAgentBody, {
    state,
    mutate,
    t,
    catalog,
    loadCatalog: props.loadCatalog,
    onSaved: refresh,
    settings: pluginSources.settings,
  }));
}

/** Prefix the Host half pins onto every Session it creates. */
const TITLE_MARKER = '飞书';

/**
 * The Feishu mark shown in a Session row's leading cell.
 *
 * Rendered as an image rather than a hand-drawn path so the row carries the
 * real brand mark. The sidebar seat renders only while the row is idle, which
 * is exactly when a source glyph is useful: an activity dot outranks it
 * otherwise.
 *
 * @param {{ size?: number }} [props] - glyph size in CSS pixels.
 * @returns {object} React element.
 */
function FeishuGlyph({ size = 14 }) {
  return h('img', {
    src: FEISHU_LOGO_DATA_URI,
    width: size,
    height: size,
    alt: '',
    'aria-hidden': 'true',
    draggable: false,
    style: { display: 'block', objectFit: 'contain' },
  });
}

/**
 * Leading decoration of one Session row.
 *
 * Reads the row's title from the Session list and renders the Feishu mark when
 * the Host half pinned its marker. Nothing is bound or retained: the component
 * addresses the Session by the id it is handed.
 *
 * @param {object} props - row props plus the list selector hook.
 * @returns {object|null} React element.
 */
function SessionRowLeading(props) {
  const sessionId = props.sessionId;
  const title = props.useSessions(
    (list) => list?.byId?.[sessionId]?.title ?? list?.byId?.[sessionId]?.displayTitle ?? null,
  );
  if (typeof title !== 'string' || !title.startsWith(TITLE_MARKER)) return null;
  return h(FeishuGlyph);
}

export default {
  // `remote` and its two namespaces are separate Cordis services: the container
  // alone cannot read a namespace, and a runtime ctx.inject never resolves one.
  // Both namespaces ship with the web-app bundle, so they are static deps here.
  inject: ['slots', 'configForms', 'locale', 'remote', 'remote.session', 'remote.agentPresets', 'remote.settings'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'feishu-agent: settings dictionaries');

    // The guided-template action opens a normal DSH Session with a prefilled
    // prompt. Resolve the optional service when the button is used, not here:
    // the Client assembly may provide it after this plugin's `apply` runs.
    pluginActions.openAgentSession = (prompt) => {
      try {
        const service = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined;
        const uiWorkspace = service ?? ctx.uiWorkspace;
        if (!uiWorkspace || typeof uiWorkspace.startSession !== 'function') return false;
        // `append` keeps any unsent draft the user already has in that blank.
        uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' });
        return true;
      } catch {
        return false;
      }
    };

    const form = ctx.configForms.get(ENTRY_ID);
    // `remote` is only the container: each generated namespace is its own
    // Cordis service, so both are declared in this plugin's static `inject`
    // (the same way the shipped model selector does) and read here.
    const catalog = createCatalog({
      models: ctx.remote.session,
      presets: ctx.remote.agentPresets,
    });
    pluginSources.form = form;
    pluginSources.catalog = catalog;
    // Writing through the settings Remote answers with the Host's refusal
    // reason; the shared form's write path only reports a boolean.
    pluginSources.settings = ctx.remote.settings;
    // The row's own configuration page in Plugins, for anyone already there.
    ctx.effect(
      () =>
        ctx.configForms.whileServed([ENTRY_ID], () =>
          ctx.slots.inject('plugins.row.config', () =>
            ctx.slots.register(
              {
                name: 'plugins.row.config',
                key: `dsh-feishu-agent#${ENTRY_ID}`,
                locale: NS,
                inject: () => ({
                  configForm: form,
                  peekConfig: () => form.getSnapshot(),
                  catalogStore: catalog.store,
                  peekCatalog: () => catalog.store.getSnapshot(),
                  loadCatalog: catalog.load,
                  mutate: (ops) => form.mutate(ops),
                }),
              },
              PluginRowConfigPage,
            ),
          ),
        ),
      'feishu-agent: plugin row config page',
    );

    // Source decoration for the Session rows this plugin creates. Registered
    // unconditionally: the occupants decide per row from the pinned title, so
    // a deployment with no Feishu Sessions pays nothing.
    ctx.effect(
      () =>
        ctx.slots.inject('sidebar.session.row.leading', () =>
          ctx.slots.register(
            { name: 'sidebar.session.row.leading', id: 'feishu-agent-source', order: 10, locale: NS },
            SessionRowLeading,
          ),
        ),
      'feishu-agent: session row leading mark',
    );


    // A first-class Settings section, so the configuration is reachable from the
    // settings navigation instead of only from the plugin's own row.
    ctx.effect(
      () =>
        ctx.configForms.whileServed([ENTRY_ID], () =>
          ctx.slots.inject('settings.section', () =>
            ctx.slots.register(
              {
                name: 'settings.section',
                id: ENTRY_ID,
                order: 22,
                label: () => ctx.locale.resolveText({ zh: '飞书 Agent', en: 'Feishu agent' }),
                locale: NS,
                inject: () => ({
                  configForm: form,
                  peekConfig: () => form.getSnapshot(),
                  catalogStore: catalog.store,
                  peekCatalog: () => catalog.store.getSnapshot(),
                  loadCatalog: catalog.load,
                  mutate: (ops) => form.mutate(ops),
                }),
              },
              SettingsSectionPage,
            ),
          ),
        ),
      'feishu-agent: settings section',
    );
  },
};
