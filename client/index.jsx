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

const h = React.createElement;

/** Host patch entry id owned by this bundle (also the settings namespace). */
const ENTRY_ID = 'feishu-agent';
/** Locale namespace for this page's strings. */
const NS = 'settings.feishu-agent';

const EN = {
  title: 'Feishu agent',
  description:
    'Connect Feishu over the long connection. Private chats and group @-mentions start sessions; every request gets a live progress card.',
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
  provider: 'Model provider',
  model: 'Model',
  modelHint: 'Empty follows the DSH default model.',
  reasoningEffort: 'Thinking effort',
  reasoningEffortHint: 'Empty uses the adapter default. Users can switch per session with /thinking.',
  agentPreset: 'Agent preset',
  agentPresetHint: 'Empty uses the deployment default. A PTC preset exposes run_code sub-calls in the card.',
  idleTimeoutMin: 'Release after (minutes idle)',
  idleTimeoutHint: '0 keeps conversations until the process exits.',
  maxSessions: 'Maximum live sessions',
  busyMode: 'When a message arrives mid-turn',
  busySteer: 'Insert into the running turn (steer)',
  busyQueue: 'Queue for the next turn',
  busyReject: 'Reject and tell the user',
  card: 'Card',
  showTools: 'Show the tool-call panel',
  showThinking: 'Show the thinking panel',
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
  templateInlineHint: 'When non-empty this overrides the named template. Sections: ticket, progress, thinking, tools, result, footer.',
  interaction: 'Approvals and questions',
  forwardApprovals: 'Ask for tool approval on a card',
  forwardQuestions: 'Ask questions on a card',
  answerTimeoutSec: 'Wait before failing closed (seconds)',
  attachments: 'Inbound attachments',
  attachmentsEnabled: 'Save inbound images and files into the workspace',
  attachmentsHint: 'Downloading attachments needs the im:resource scope, which requires administrator approval.',
  attachmentsDirectory: 'Inbox directory (workspace-relative)',
  maxBytes: 'Maximum attachment size (bytes)',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved',
  saveFailed: 'The Host rejected the change.',
  readOnly: 'This profile stores settings read-only.',
  loading: 'Loading…',
  unavailable: 'This plugin is not active in the current profile.',
  showAdvanced: 'Show advanced',
  hideAdvanced: 'Hide advanced',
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
};

const ZH = {
  title: '飞书 Agent',
  description:
    '通过长连接接入飞书。私聊与群聊 @ 都会开启会话，每条请求得到一张实时更新的进度卡片。',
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
  provider: '模型 Provider',
  model: '模型',
  modelHint: '留空跟随 DSH 默认模型。',
  reasoningEffort: '思考强度',
  reasoningEffortHint: '留空使用适配器默认。用户可用 /thinking 按会话切换。',
  agentPreset: 'Agent Preset',
  agentPresetHint: '留空使用部署默认。PTC 类 preset 会在卡片里展开 run_code 子调用。',
  idleTimeoutMin: '空闲释放（分钟）',
  idleTimeoutHint: '0 表示进程退出前不释放。',
  maxSessions: '最大并发会话数',
  busyMode: '执行中又收到消息时',
  busySteer: '插入当前任务（steer）',
  busyQueue: '排队到下一轮',
  busyReject: '拒收并提示',
  card: '卡片',
  showTools: '显示工具调用面板',
  showThinking: '显示思考摘要面板',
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
  templateInlineHint: '非空时覆盖上面的命名模板。可用区块：ticket、progress、thinking、tools、result、footer。',
  interaction: '审批与提问',
  forwardApprovals: '工具审批发卡片询问',
  forwardQuestions: '反问发卡片询问',
  answerTimeoutSec: '超时失败关闭（秒）',
  attachments: '入站附件',
  attachmentsEnabled: '把入站图片与文件保存到工作区',
  attachmentsHint: '下载附件需要 im:resource 权限，属于需要管理员审批的权限。',
  attachmentsDirectory: '收件目录（相对工作区）',
  maxBytes: '附件大小上限（字节）',
  save: '保存',
  saving: '保存中…',
  saved: '已保存',
  saveFailed: 'Host 拒绝了这次修改。',
  readOnly: '当前配置为只读。',
  loading: '加载中…',
  unavailable: '该插件未在当前 profile 中启用。',
  showAdvanced: '显示高级项',
  hideAdvanced: '收起高级项',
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
function FeishuAgentBody({ state, mutate, t }) {
  const [advanced, setAdvanced] = React.useState(false);
  const [draft, setDraft] = React.useState({});
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [savedAt, setSavedAt] = React.useState(0);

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

  const onSave = async () => {
    setBusy(true);
    setFailed(false);
    try {
      /** @type {Array<{op: string, path: string[], value?: unknown}>} */
      const ops = [];
      for (const [key, next] of Object.entries(draft)) {
        ops.push({ op: 'set', path: key.split('.'), value: next });
      }
      if (secretInput.length > 0) ops.push({ op: 'set', path: ['connection', 'appSecret'], value: secretInput });
      if (draft.clearSecret === true) ops.push({ op: 'set', path: ['connection', 'appSecret'], value: '' });
      if (ops.length === 0) {
        setSavedAt(Date.now());
        return;
      }
      const accepted = await mutate(ops);
      if (accepted) {
        setDraft({});
        setSavedAt(Date.now());
      } else {
        setFailed(true);
      }
    } catch {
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

    h(
      Section,
      { title: t('connection') },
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

    h(
      Section,
      { title: t('session') },
      textField(['session', 'workspace'], t('workspace'), t('workspaceHint'), { placeholder: '/home/me/Projects/foo' }),
      textField(['session', 'provider'], t('provider'), ''),
      textField(['session', 'model'], t('model'), t('modelHint')),
      selectField(['session', 'reasoningEffort'], t('reasoningEffort'), [
        ['', 'default'],
        ['low', 'low'],
        ['medium', 'medium'],
        ['high', 'high'],
        ['max', 'max'],
      ], t('reasoningEffortHint')),
      textField(['session', 'agentPreset'], t('agentPreset'), t('agentPresetHint')),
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
        ? h(
            'div',
            { style: { marginTop: 8 } },
            textField(['card', 'template'], t('template'), t('templateHint'), { placeholder: 'ticket' }),
            h(
              Field,
              { label: t('templateInline'), hint: t('templateInlineHint') },
              h('textarea', {
                value: String(current(['card', 'templateInline'], '') ?? ''),
                disabled,
                onChange: (event) => edit(['card', 'templateInline'], event.target.value),
                style: { ...textareaStyle, minHeight: 120, fontFamily: 'ui-monospace, monospace', fontSize: 12 },
              }),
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
        ? h('span', { role: 'alert', style: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary)' } }, t('saveFailed'))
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
  if (props.view === 'summary') {
    return h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, t('description'));
  }
  const form = props.form;
  if (!form) return null;
  return h(PageBoundary, null, h(FeishuAgentBody, { state: form.state, mutate: form.mutate, t }));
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
  const state = props.useConfig((snapshot) => snapshot);
  return h(PageBoundary, null, h(FeishuAgentBody, { state, mutate: props.mutate, t }));
}

export default {
  inject: ['slots', 'configForms', 'locale'],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'feishu-agent: settings dictionaries');

    const form = ctx.configForms.get(ENTRY_ID);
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
              },
              PluginRowConfigPage,
            ),
          ),
        ),
      'feishu-agent: plugin row config page',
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
                  hooks: { config: form },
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
