/**
 * The Feishu scopes this bridge needs, and the rule that compares them with
 * what the tenant has actually granted.
 *
 * Why a manifest instead of a hard-coded name list: Feishu documents most IM
 * capabilities as **any one of several scopes** (for example, reading a chat
 * accepts `im:chat`, `im:chat:read` or `im:chat:readonly`). Checking a single
 * name would report a perfectly working app as missing permissions, so each
 * requirement here is an any-of set.
 *
 * This module is shared by both halves of the plugin: the Host performs the
 * check against `GET /open-apis/application/v6/scopes`, and the Settings page
 * renders the same requirement list before the first check has run. It must
 * therefore stay free of Node builtins.
 *
 * Official endpoints used by the check/authorize flow:
 *  - `GET  /open-apis/application/v6/scopes`        query tenant authorization status
 *  - `POST /open-apis/application/v6/scopes/apply` request admin authorization
 *
 * Neither endpoint requires a scope of its own; `apply` is limited to ten
 * requests per app version and tenant, which is why the Host adds a cooldown.
 *
 * @module dsh-feishu-agent/permissions
 */

/**
 * @typedef {object} ScopeRequirement
 * @property {string} key - stable identifier used by the UI and for logging.
 * @property {string[]} anyOf - scopes of which one (or more) satisfies the requirement.
 * @property {number} level - Feishu permission level (1: no approval, 2: admin approval).
 * @property {{ zh: string, en: string }} label - what the requirement grants.
 * @property {{ zh: string, en: string }} purpose - why this bridge needs it.
 * @property {boolean} [optional] - never blocks a "complete" result.
 * @property {'attachments'|'groupAllMessages'|'quotedContext'} [feature] - feature flag that decides whether it is needed.
 */

/** @type {ScopeRequirement[]} */
export const SCOPE_REQUIREMENTS = [
  {
    key: 'message.send',
    anyOf: ['im:message', 'im:message:send_as_bot', 'im:message:send'],
    level: 1,
    label: { zh: '收发单聊与群聊消息', en: 'Send and receive messages' },
    purpose: { zh: '发送进度卡片与文本回复', en: 'Send progress cards and text replies' },
  },
  {
    key: 'message.receive.p2p',
    anyOf: ['im:message.p2p_msg:readonly', 'im:message.p2p_msg'],
    level: 1,
    label: { zh: '接收单聊消息', en: 'Receive direct messages' },
    purpose: { zh: '私聊消息触发的会话', en: 'Start sessions from direct messages' },
  },
  {
    key: 'message.receive.groupAt',
    anyOf: ['im:message.group_at_msg:readonly', 'im:message.group_at_msg', 'im:message.group_at_msg.include_bot:readonly'],
    level: 1,
    label: { zh: '接收群里 @ 机器人的消息', en: 'Receive group @-mentions' },
    purpose: { zh: '群聊 @ 触发的会话', en: 'Start sessions from group @-mentions' },
  },
  {
    key: 'message.receive.groupAll',
    anyOf: ['im:message.group_msg', 'im:message.group_msg.include_bot:read'],
    level: 2,
    label: { zh: '接收群聊全部消息', en: 'Receive every group message' },
    purpose: {
      zh: '关闭"群里只响应 @"后才需要；不授权时请保持该开关打开',
      en: 'Only needed when "only react to @-mentions" is off',
    },
    feature: 'groupAllMessages',
  },
  {
    key: 'chat.read',
    anyOf: ['im:chat:readonly', 'im:chat:read', 'im:chat'],
    level: 1,
    label: { zh: '读群信息', en: 'Read chat information' },
    purpose: { zh: '判断会话是否为话题群，决定回复方式', en: 'Detect topic groups to route replies correctly' },
  },
  {
    key: 'card.write',
    anyOf: ['cardkit:card:write'],
    level: 1,
    label: { zh: '创建与更新卡片实体', en: 'Create and update card entities' },
    purpose: { zh: '实时更新的进度卡片的关键权限', en: 'Live-updating progress cards' },
  },
  {
    // The reaction API accepts either the broad message scope or its own
    // write-only scope. Both spellings are listed because a tenant may carry
    // only the narrow one, and reporting that as "missing" would be wrong.
    //
    // Optional on purpose: `im:message:send_as_bot` alone satisfies sending
    // but not reactions, so a tenant that works today would suddenly be
    // reported incomplete. Reactions are cosmetic and degrade to "no marks",
    // which is exactly the shape the other optional capabilities use.
    key: 'message.reaction',
    anyOf: ['im:message', 'im:message.reactions:write_only'],
    level: 1,
    optional: true,
    feature: 'reactions',
    label: { zh: '给消息添加表情回复', en: 'Add emoji reactions to messages' },
    purpose: {
      zh: '在触发任务的那条消息上标识执行中 / 完成 / 失败；未授权时没有表情回执，其它功能不受影响',
      en: 'Mark the triggering message as running / done / failed; without it there are no marks and nothing else changes',
    },
  },
  {
    key: 'resource.download',
    anyOf: ['im:resource'],
    level: 2,
    label: { zh: '下载消息中的图片与文件', en: 'Download message attachments' },
    purpose: {
      zh: '保存用户发来的附件；未授权时附件功能降级',
      en: 'Save inbound attachments; without it attachment handling degrades',
    },
    optional: true,
    feature: 'attachments',
  },
  {
    key: 'message.quoted.private',
    anyOf: ['im:message:readonly', 'im:message'],
    level: 1,
    optional: true,
    feature: 'quotedContext',
    label: { zh: '读取单聊里被引用消息的内容', en: 'Read quoted message content in direct messages' },
    purpose: { zh: '把被引用消息作为上下文交给 Agent', en: 'Pass the quoted message to the agent as context' },
  },
  // Feishu documents group-message reads for an app identity as a pair: the
  // direct-message read scope above *and* `im:message.group_msg`. Both entries
  // stay optional, so a tenant that never wanted quoted context can still be
  // reported complete.
  {
    key: 'message.quoted.group',
    anyOf: ['im:message.group_msg'],
    level: 2,
    optional: true,
    feature: 'quotedContext',
    label: { zh: '读取群聊里被引用消息的内容', en: 'Read quoted message content in groups' },
    purpose: {
      zh: '群聊中读取被引用消息需要该项；未授权时被引用内容降级为不可读提示',
      en: 'Needed to read quoted messages in groups; without it the quoted content degrades to an unavailable notice',
    },
  },
];

/**
 * The canonical scope selection a one-click app creation pre-fills.
 *
 * `addons` on Feishu's confirmation page is *additive* — it cannot remove
 * anything the base template already carries — so this list only has to name
 * one working spelling per requirement, and the broad ones it leaves out stay
 * untouched. Each entry is the narrowest alternative that satisfies its
 * requirement:
 *
 *  - `im:message:send_as_bot` instead of `im:message` (send only, not read all);
 *  - the readonly receive scopes instead of the read-write message scopes;
 *  - `im:message:readonly` for quoted context, `im:message.reactions:write_only`
 *    for reaction marks, `im:chat:readonly` for topic-group detection.
 *
 * The two level-2 entries are deliberate: `im:resource` is what makes inbound
 * attachments work, and `im:message.group_msg` is what lets the bridge read a
 * quoted message in a group. Both need a tenant administrator's approval, which
 * the Feishu confirmation page states explicitly; without that approval the
 * features degrade exactly as they do for a manually created app.
 *
 * @type {{ tenant: string[], user: string[] }}
 */
export const PROVISION_SCOPES = {
  tenant: [
    'im:message:send_as_bot',
    'im:message.p2p_msg:readonly',
    'im:message.group_at_msg:readonly',
    'im:message:readonly',
    'im:message:update',
    'im:message.group_msg',
    'im:message.reactions:write_only',
    'im:resource',
    'im:chat:readonly',
    'cardkit:card:write',
  ],
  // The bridge only ever calls the open platform with a tenant token; asking
  // for user-identity scopes would make the confirmation page scarier for no
  // capability at all.
  user: [],
};

/**
 * Event subscriptions a one-click created app needs.
 *
 * The bridge runs entirely over the long connection, so it subscribes to the
 * inbound message event only; card button presses arrive as callbacks (below)
 * on the same connection.
 *
 * @type {string[]}
 */
export const PROVISION_EVENTS = ['im.message.receive_v1'];

/**
 * Card callbacks a one-click created app needs.
 *
 * `card.action.trigger` is the callback behind every button on the approval,
 * question and stop cards; without it a card renders but its buttons do
 * nothing.
 *
 * @type {string[]}
 */
export const PROVISION_CALLBACKS = ['card.action.trigger'];

/**
 * How each feature flag changes the requirement list, keyed by flag.
 *
 * One flag may gate several requirements (group and direct-message quoted
 * reads share `quotedContext`), so this is a table keyed by flag rather than
 * an if/else chain on the requirement. Each rule returns whether the feature
 * is switched on and whether its requirements are hard requirements: an
 * already *optional* requirement is never promoted, which keeps "complete"
 * reachable.
 *
 * @type {Record<string, (features: object, requirement: ScopeRequirement) => { needed: boolean, required: boolean }>}
 */
const FEATURE_GATES = {
  /** Receiving every group message only matters when @-mentions are not required. */
  groupAllMessages: (features) => {
    const needed = features.requireMentionInGroup === false;
    return { needed, required: needed };
  },
  attachments: (features, requirement) => ({
    needed: features.attachmentsEnabled !== false,
    required: requirement.optional !== true,
  }),
  /** Quoted context is on unless explicitly switched off; both scopes stay optional. */
  quotedContext: (features, requirement) => ({
    needed: features.quotedContext !== false,
    required: requirement.optional !== true,
  }),
  /** Reaction marks are on unless switched off, and are never a hard requirement. */
  reactions: (features, requirement) => ({
    needed: features.reactions !== false,
    required: requirement.optional !== true,
  }),
};

/**
 * Resolve the requirement list for the current configuration.
 *
 * The group-message, attachment and quoted-context features are optional, so
 * their requirements only appear when the feature they serve is actually
 * switched on; the attachment and quoted-context requirements never block
 * "complete" because the bridge is designed to run without `im:resource` and
 * without message-read scopes.
 *
 * @param {{ requireMentionInGroup?: boolean, attachmentsEnabled?: boolean, quotedContext?: boolean }} [features] - live feature flags.
 * @returns {Array<ScopeRequirement & { needed: boolean, required: boolean }>} the effective requirements.
 */
export function requirementsFor(features = {}) {
  const resolved = [];
  for (const requirement of SCOPE_REQUIREMENTS) {
    let needed = true;
    let required = requirement.optional !== true;
    const gate = requirement.feature ? FEATURE_GATES[requirement.feature] : undefined;
    if (gate) ({ needed, required } = gate(features, requirement));
    if (needed) resolved.push({ ...requirement, needed, required });
  }
  return resolved;
}

/**
 * Normalize the API payload into one record per scope name.
 *
 * The API returns `{ scope_name, grant_status, scope_type }`; accepting the
 * camelCase shape as well keeps tests and future callers simple. When a name
 * appears more than once, a granted tenant entry wins over a pending one, so a
 * scope granted for the app is never reported as missing.
 *
 * @param {Array<object>} listed - raw scope entries.
 * @returns {Map<string, { name: string, grantStatus: number, scopeType: string }>} scopes by name.
 */
export function normalizeScopes(listed) {
  /** @type {Map<string, { name: string, grantStatus: number, scopeType: string }>} */
  const byName = new Map();
  for (const raw of Array.isArray(listed) ? listed : []) {
    const name = String(raw?.scope_name ?? raw?.name ?? '');
    if (name === '') continue;
    const entry = {
      name,
      grantStatus: Number(raw?.grant_status ?? raw?.grantStatus ?? 0),
      scopeType: String(raw?.scope_type ?? raw?.scopeType ?? ''),
    };
    const previous = byName.get(name);
    if (!previous || scoreEntry(entry) > scoreEntry(previous)) byName.set(name, entry);
  }
  return byName;
}

/**
 * Rank one duplicate scope entry so the most authoritative one is kept.
 * @param {{ grantStatus: number, scopeType: string }} entry - scope entry.
 * @returns {number} rank (higher wins).
 */
function scoreEntry(entry) {
  let score = 0;
  if (entry.scopeType === 'tenant') score += 4;
  else if (entry.scopeType === '') score += 1;
  if (entry.grantStatus === 1) score += 8;
  return score;
}

/**
 * Compare the tenant's granted scopes with the effective requirements.
 *
 * An entry is satisfied when any of its alternatives is listed with
 * `grant_status === 1`. Alternatives that are listed but not granted are
 * "pending" (the app has them, an admin has not approved them yet) and can be
 * requested through `scope.apply`; alternatives that are not listed at all are
 * "undeclared" and can only be enabled in the developer console.
 *
 * @param {Array<object>} listed - raw scope entries from the API.
 * @param {Array<ScopeRequirement & { needed: boolean, required: boolean }>} requirements - effective requirements.
 * @param {{ now?: number }} [options] - clock override for tests.
 * @returns {object} the check result, shaped for the Settings API and the HTTP layer.
 */
export function evaluateScopes(listed, requirements, options = {}) {
  const scopes = normalizeScopes(listed);
  const entries = [];
  const missingRequired = [];
  const missingOptional = [];
  const pendingScopes = new Set();
  const undeclaredScopes = new Set();

  for (const requirement of requirements) {
    const grantedAlternatives = [];
    const pendingAlternatives = [];
    const undeclaredAlternatives = [];
    for (const alternative of requirement.anyOf) {
      const entry = scopes.get(alternative);
      if (!entry) undeclaredAlternatives.push(alternative);
      else if (entry.grantStatus === 1) grantedAlternatives.push(alternative);
      else pendingAlternatives.push(alternative);
    }
    const satisfied = grantedAlternatives.length > 0;
    const entry = {
      key: requirement.key,
      anyOf: [...requirement.anyOf],
      level: requirement.level,
      required: requirement.required === true,
      needed: true,
      label: requirement.label,
      purpose: requirement.purpose,
      satisfied,
      grantedScope: grantedAlternatives[0] ?? null,
      grantedAlternatives,
      pendingAlternatives,
      undeclaredAlternatives,
    };
    entries.push(entry);
    if (satisfied) continue;
    if (entry.required) missingRequired.push(entry.key);
    else missingOptional.push(entry.key);
    for (const scope of pendingAlternatives) pendingScopes.add(scope);
    for (const scope of undeclaredAlternatives) undeclaredScopes.add(scope);
  }

  const requiredEntries = entries.filter((entry) => entry.required);
  const grantedRequired = requiredEntries.filter((entry) => entry.satisfied).length;
  return {
    checkedAt: options.now ?? Date.now(),
    complete: missingRequired.length === 0,
    requirements: entries,
    missingRequired,
    missingOptional,
    pendingScopes: [...pendingScopes],
    undeclaredScopes: [...undeclaredScopes],
    // A request only makes sense for scopes the app already carries; scopes
    // that were never enabled cannot be applied for through the API.
    canApply: requiredEntries.some((entry) => !entry.satisfied && entry.pendingAlternatives.length > 0),
    grantedRequired,
    totalRequired: requiredEntries.length,
  };
}

/**
 * Read the useful fields out of a Feishu SDK failure.
 *
 * The SDK rejects with an `AxiosError` whose `response.data` carries
 * `{ code, msg, error: { log_id, troubleshooter, helps } }`; other call sites
 * pass a plain Error. Both shapes are folded into one record here.
 *
 * @param {unknown} error - thrown value.
 * @returns {{ status: number|null, code: number|null, message: string, logId: string, troubleshooter: string, helps: Array<{url?: string, description?: string}> }} details.
 */
export function feishuErrorDetails(error) {
  const failure = /** @type {any} */ (error);
  const data = failure?.response?.data ?? failure?.data ?? {};
  const codeValue = data?.code ?? failure?.code;
  const code = Number.isFinite(Number(codeValue)) ? Number(codeValue) : null;
  const message = String(data?.msg ?? data?.message ?? failure?.message ?? '').trim();
  return {
    status: Number.isFinite(Number(failure?.response?.status)) ? Number(failure.response.status) : null,
    code,
    message: message === '' ? 'Feishu API call failed' : message,
    logId: String(data?.error?.log_id ?? data?.log_id ?? ''),
    troubleshooter: String(data?.error?.troubleshooter ?? ''),
    helps: Array.isArray(data?.error?.helps) ? data.error.helps : [],
  };
}

/**
 * Error codes `scope.apply` documents, with the outcome the caller can report.
 *
 * 212001: only high-sensitivity scopes remain, which cannot be requested
 *         through the API; 212002: nothing left to authorize; 212003: the
 *         per-version approval quota is exhausted; 212004: a request is
 *         already pending.
 */
export const APPLY_OUTCOMES = {
  212001: { code: 'super-scope', kind: 'manual' },
  212002: { code: 'no-pending', kind: 'done' },
  212003: { code: 'over-limit', kind: 'manual' },
  212004: { code: 'duplicate', kind: 'pending' },
};

/**
 * Turn a `scope.apply` failure into a result the HTTP layer can report.
 *
 * @param {unknown} error - thrown value.
 * @returns {{ handled: boolean, code: string, kind: string, message: string, details: ReturnType<typeof feishuErrorDetails> }} outcome.
 */
export function applyErrorOutcome(error) {
  const details = feishuErrorDetails(error);
  const known = details.code !== null ? APPLY_OUTCOMES[details.code] : undefined;
  if (!known) {
    return { handled: false, code: 'failed', kind: 'error', message: details.message, details };
  }
  return { handled: true, code: known.code, kind: known.kind, message: details.message, details };
}

/**
 * Developer-console URL of one app's permission page.
 *
 * @param {'feishu'|'lark'} domain - open-platform domain.
 * @param {string} appId - app id (not a secret; it appears in console URLs).
 * @returns {string} URL, or '' when no app id is known.
 */
export function consoleBaseUrl(domain, appId) {
  if (!appId) return '';
  const origin = domain === 'lark' ? 'https://open.larksuite.com' : 'https://open.feishu.cn';
  return `${origin}/app/${encodeURIComponent(appId)}/auth`;
}

/**
 * Deep link straight to one scope in the developer console.
 *
 * Feishu's own 99991672 errors use this exact `?q=<scope>&op_from=openapi`
 * form, so the link lands on the permission pre-filled.
 *
 * @param {string} consoleBase - result of {@link consoleBaseUrl}.
 * @param {string} scopeName - scope to pre-fill.
 * @returns {string} URL, or the unchanged base when either input is empty.
 */
export function scopeConsoleUrl(consoleBase, scopeName) {
  if (!consoleBase || !scopeName) return consoleBase || '';
  const separator = consoleBase.includes('?') ? '&' : '?';
  return `${consoleBase}${separator}q=${encodeURIComponent(scopeName)}&op_from=openapi`;
}

/**
 * Mask an app id for display: enough to recognize the app, never the whole id
 * in every support screenshot.
 *
 * @param {string} appId - app id.
 * @returns {string} masked id.
 */
export function maskAppId(appId) {
  const value = String(appId ?? '');
  if (value.length <= 10) return value;
  return `${value.slice(0, 9)}…${value.slice(-4)}`;
}
