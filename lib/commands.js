/**
 * Chat command parsing.
 *
 * Commands are plain text (`/new`, `/stop`, …) so they work in every client
 * and need no card callback. Text that does not start with a known command is
 * a task, never a swallowed command, so a shell snippet beginning with a slash
 * still reaches the agent.
 *
 * @module dsh-feishu-agent/commands
 */

/** Command ids the plugin understands. */
export const COMMAND_NAMES = ['new', 'reset', 'stop', 'model', 'thinking', 'workspace', 'status', 'verbose', 'help', 'preset'];

/**
 * Parse one inbound text into a command call.
 *
 * @param {string} text - the user's message.
 * @returns {{ name: string, args: string[] } | null} the parsed command, or null when the text is a task.
 */
export function parseCommand(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed.startsWith('/')) return null;
  const match = trimmed.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)\s*([\s\S]*)$/);
  if (!match) return null;
  const name = match[1].toLowerCase();
  if (!COMMAND_NAMES.includes(name)) return null;
  const rest = match[2].trim();
  return { name, args: rest.length > 0 ? rest.split(/\s+/) : [] };
}

/**
 * Render the command help.
 * @param {{ provider: string, model: string, effort: string }} defaults - the configured defaults.
 * @returns {string} help text.
 */
export function helpText(defaults = { provider: '', model: '', effort: '' }) {
  const modelLine = defaults.provider && defaults.model ? `${defaults.provider}/${defaults.model}` : '跟随 DSH 默认';
  return [
    '**命令**',
    '/new — 开启新会话（群里会自动开新话题语境）',
    '/stop — 停止当前任务',
    '/model — 查看可用模型；`/model <编号或模型 id>` 切换本会话模型',
    '/thinking — 查看思考强度；`/thinking <low|high|max|off>` 切换',
    '/workspace — 查看工作区；`/workspace <绝对路径>` 切换本会话工作区',
    '/preset — 查看 Agent Preset；`/preset <编号>` 切换（下一次 /new 生效）',
    '/status — 会话状态、模型、工作区、运行中与否',
    '/verbose — 开关卡片里的工具调用与思考摘要面板',
    '/help — 本帮助',
    '',
    `默认模型：${modelLine}${defaults.effort ? `（思考强度 ${defaults.effort}）` : ''}`,
    '',
    '直接发消息即为派活；群里需要 @ 机器人。',
  ].join('\n');
}

/**
 * Render the status report.
 * @param {object} state - current conversation state.
 * @param {object[]} models - available model entries.
 * @param {boolean} running - whether the turn is running.
 * @returns {string} markdown.
 */
export function statusText(state, models, running) {
  const lines = [
    `**会话** \`${state.sessionId || '(未创建)'}\``,
    `**状态** ${running ? '⏳ 运行中' : '💤 空闲'}`,
    `**模型** ${state.provider && state.model ? `${state.provider}/${state.model}` : '跟随 DSH 默认'}${
      state.reasoningEffort ? `（思考 ${state.reasoningEffort}）` : ''
    }`,
    `**工作区** ${state.workspace || '(DSH 默认)'}`,
    `**Preset** ${state.agentPreset || '(部署默认)'}`,
    `**卡片面板** ${state.verbose ? '工具 ✓ 思考 ✓' : '已隐藏'}`,
    `**轮次** ${state.turnCount ?? 0}`,
  ];
  if (Array.isArray(models) && models.length > 0) {
    lines.push('', '**可用模型**', ...models.map((entry) => `${entry.index}. ${entry.label}`));
  }
  return lines.join('\n');
}

export default parseCommand;
