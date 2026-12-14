/**
 * Card-template authoring guidance.
 *
 * The card template is the one part of this plugin a user edits as raw JSON, so
 * the Settings page offers three low-friction ways out of hand-writing it:
 * prefill a prompt that turns any DSH Agent into a template author, drop the
 * built-in template into the editor, and validate the draft inline. Keeping the
 * prompt and the reference tables here — rather than only in the Markdown
 * docs — means the docs, the Settings page and the prompt all derive from one
 * source, and the Client bundle can import the same values the Host renders
 * with.
 *
 * This module deliberately uses no Node APIs: both halves of the plugin load it.
 *
 * @module dsh-feishu-agent/card/guide
 */

import { defaultTemplate } from './template.js';

/**
 * One placeholder's meaning, for the Settings page reference and the docs.
 *
 * @typedef {{ name: string, summary: string, example: string }} PlaceholderDoc
 */

/** @type {PlaceholderDoc[]} */
export const PLACEHOLDER_DOCS = [
  {
    name: 'title',
    summary: '标题：状态图标 + 状态词 + 摘要（运行中是请求首行，结束后是结论摘要）',
    example: '✅ 已完成 · 支付回调超时排查',
  },
  {
    name: 'status',
    summary: '状态词',
    example: '已完成',
  },
  {
    name: 'statusIcon',
    summary: '状态图标',
    example: '✅',
  },
  {
    name: 'subtitle',
    summary: '副标题：运行中是会话短 ID，结束后是附注（如停止原因），多数时候为空',
    example: '会话 a1b2c3d4e5f6',
  },
  {
    name: 'template',
    summary: '当前状态对应的标题颜色名，直接用 `"template": "{{template}}"` 即可随状态变色',
    example: 'green',
  },
  {
    name: 'model',
    summary: '本轮使用的模型标识，可能为空',
    example: 'deepseek-chat',
  },
  {
    name: 'workspace',
    summary: '会话工作区的完整路径',
    example: '/home/me/Projects/foo',
  },
  {
    name: 'sessionShort',
    summary: 'DSH 会话 ID 的末尾 12 位',
    example: 'a1b2c3d4e5f6',
  },
  {
    name: 'elapsed',
    summary: '本轮已耗时，随卡片更新',
    example: '1m 12s',
  },
  {
    name: 'footer',
    summary: '纯文本页脚：耗时 · 本轮累计 token（↑输入 ↓输出）· 缓存命中率 · 模型 · 工作区缩写',
    example: '耗时 12s · ↑121k ↓1.3k tok · 缓存 96% · deepseek-chat · …/Projects/foo',
  },
  {
    name: 'result',
    summary: '结论区 markdown：运行中是流式正文，结束后是模型的原始回答（正文没写处理建议时补 advice）；占位符形式永远是单个 markdown 元素',
    example: '已定位到回调超时原因…',
  },
  {
    name: 'progress',
    summary: '步骤列表 markdown，每行一个步骤。行尾是这一步的调用描述（Agent 给的 description，没有就给最能说明意图的参数），不是工具输出',
    example: '📨 收到请求\n✅ 调用 bash · 查看日志',
  },
  {
    name: 'ticket',
    summary: '从用户消息里提取的工单信息（工单号 / 优先级 / 来源 / 提问人）',
    example: '**工单** T20260101001 · **优先级** P1',
  },
];

/**
 * One section marker's meaning and the element it should sit on.
 *
 * @typedef {{ name: string, tag: string, summary: string }} SectionDoc
 */

/** @type {SectionDoc[]} */
export const SECTION_DOCS = [
  {
    name: 'activity',
    tag: 'markdown',
    summary:
      '运行中状态行：正在思考 / 正在生成回复 / 当前工具调用及其描述（不展示具体命令）；非运行状态自动移除。默认模板把它放在卡片最上方',
  },
  {
    name: 'ticket',
    tag: 'markdown',
    summary: '工单信息行；请求里没有工单字段时整个元素被移除',
  },
  {
    name: 'progress',
    tag: 'markdown',
    summary: '步骤流（调用描述，不含工具输出）；没有步骤时移除。默认模板不含这一块，需要时自己加',
  },
  {
    name: 'thinking',
    tag: 'collapsible_panel',
    summary:
      '思考摘要折叠面板；受“显示思考摘要面板”开关与字符上限控制，空时移除。默认展开由设置页的“思考面板默认展开”决定，模板里的 expanded 会被覆盖；模板里的 header.title 等样式可以覆盖默认面板外观',
  },
  {
    name: 'tools',
    tag: 'collapsible_panel',
    summary:
      '工具调用折叠面板；PTC 的 run_code 子调用会缩进列出，空时移除。默认展开由设置页的“工具面板默认展开”决定，模板里的 expanded 会被覆盖',
  },
  {
    name: 'result',
    tag: 'markdown',
    summary:
      '结论区：运行中是流式正文，结束后是模型的原始回答（与 DSH 会话一致，代码块原样内联），正文没写处理建议时补上 advice，空时移除；只有没有回答文本支撑的卡片独占结论才会把围栏代码块拆成默认折叠的「💻 语言 · N 行」代码面板',
  },
  {
    name: 'footer',
    tag: 'div',
    summary: '灰色页脚：本轮累计 token（↑输入 ↓输出）与缓存命中率；受“显示耗时与 token 页脚”开关控制，内容和字号颜色由插件接管，空时移除',
  },
];

/**
 * The template the Settings page drops into the editor when the user asks for
 * a starting point: the plugin's built-in default, pretty-printed.
 *
 * @returns {string} JSON text.
 */
export function starterTemplateJson() {
  return JSON.stringify(defaultTemplate(), null, 2);
}

/**
 * Build the guidance prompt handed to a DSH Agent.
 *
 * It is self-contained on purpose: the user can paste it into any session,
 * including one with no checkout of this repository, and the agent still has
 * the full contract. When the editor already holds a template, that template is
 * embedded so the agent edits rather than reinvents it.
 *
 * @param {string} [currentTemplate] - JSON text currently in the editor, or ''.
 * @returns {string} the prompt, ready to prefill or copy.
 */
export function buildCardAgentPrompt(currentTemplate = '') {
  const placeholders = PLACEHOLDER_DOCS.map((entry) => `  - \`{{${entry.name}}}\`：${entry.summary}。示例：\`${escapeExample(entry.example)}\``).join('\n');
  const sections = SECTION_DOCS.map((entry) => `  - \`"id": "${entry.name}"\`（放在 ${entry.tag} 元素上）：${entry.summary}`).join('\n');
  const existing = String(currentTemplate ?? '').trim();

  return [
    '你是一位飞书卡片模板设计助手。我在给 DSH 的 dsh-feishu-agent 插件写「卡片模板」：它是一份飞书卡片 2.0 JSON，插件在每次卡片更新时把占位符和区块标记替换成实时内容。请帮我产出一份可以直接粘贴到插件设置里使用的模板 JSON。',
    '',
    '## 模板能用的两个扩展点',
    '1. 占位符：任意字符串里的 `{{名字}}` 会被替换；未知占位符替换为空字符串。可用占位符：',
    placeholders,
    '2. 区块标记：`body.elements` 里带 `"id": "<区块名>"` 的元素会被整段替换，内容为空时整个元素被移除。可用区块：',
    sections,
    '',
    '其余元素和属性原样透传（markdown、div、hr、collapsible_panel 等都可以用）。模板里的辅助 `id` 会被插件映射成合法的 `element_id`，不会原样发给飞书。',
    '',
    '## 硬约束（违反会报错、被飞书拒绝，或退回默认模板）',
    '- 必须是合法 JSON：根是对象，`"schema": "2.0"`，`body.elements` 是数组；不要写注释、不要留尾逗号。',
    '- 卡片 2.0 对未知属性报错（1.0 是静默忽略）；`note` 组件在 2.0 已移除，页脚用 `div` + `plain_text`。',
    '- 单卡 JSON ≤ 30KB；元素+组件 ≤ 200 个；嵌套 ≤ 5 层；`element_id` 以字母开头且不超过 20 字符。',
    '- 同一个区块标记只放一次，否则会渲染两份。',
    '- `{{...}}` 会在整个模板的所有字符串里替换，包括 `config.summary`，别用它表达别的含义。',
    '- 需要状态变色就写 `"template": "{{template}}"`；否则可以写死 `blue` / `green` / `orange` / `red` / `grey`。',
    '',
    '## 你的工作方式',
    '1. 先问我 1~3 个问题，确认：这张卡给谁看、最想突出什么、哪些内容可以折叠或省略、有没有偏好的风格。',
    '2. 以插件内置的 `ticket`（完整、带两个折叠面板）或 `minimal`（只留结论与页脚）为基础改，不要从零发明组件。',
    '3. 给出一份完整模板 JSON（```json 代码块），再给 3~5 条说明：改了什么、以后想调整时改哪里。',
    '4. 保证 JSON 能直接粘贴使用；不要输出 JSON 注释、省略号或“此处省略”。',
    '5. 如果当前工作区里有这个插件的仓库，可以参考 `docs/card-template.md`，并用 `node tools/check-card-template.mjs <模板文件>` 自检。',
    '',
    existing ? '## 我当前的模板（请在此基础上改，保留我需要的部分）' : '## 我当前的模板',
    existing ? '```json' : '（还没有，从内置模板开始）',
    ...(existing ? [existing, '```'] : []),
    '',
    '## 我的需求',
    '（在这里补充：卡片给谁看、想要什么信息密度和风格。没有补充的话，先问我。）',
  ].join('\n');
}

/**
 * Keep an example readable inside one Markdown list item: newlines would break
 * the list, so they become an explicit marker instead.
 *
 * @param {string} text - example text.
 * @returns {string} single-line example.
 */
function escapeExample(text) {
  return String(text ?? '').replace(/\r?\n/g, ' / ');
}

export default buildCardAgentPrompt;
