import assert from 'node:assert/strict';
import test from 'node:test';

import {
  activityMarkdown,
  cardBytes,
  defaultTemplate,
  extractTicket,
  fitCard,
  footerPlainText,
  minimalTemplate,
  progressMarkdown,
  renderTemplate,
  resolveTemplate,
  splitCodeBlocks,
  thinkingMarkdown,
  ticketMarkdown,
  toolsMarkdown,
} from '../lib/card/template.js';

test('default template is card JSON 2.0 and carries every section', () => {
  const template = defaultTemplate();
  assert.equal(template.schema, '2.0');
  assert.equal(template.config.update_multi, true);
  const ids = template.body.elements.map((element) => element.id).filter(Boolean);
  // No `progress` row: the card shows the conclusion, not a step log.
  assert.deepEqual(ids, ['activity', 'ticket', 'thinking', 'tools', 'result', 'footer']);
});

test('renderTemplate turns the section markers into element_id and drops empty sections', () => {
  const card = renderTemplate(defaultTemplate(), {
    title: '⏳ 处理中',
    status: '处理中',
    statusIcon: '⏳',
    subtitle: '',
    template: 'blue',
    ticketMarkdown: '',
    progressMarkdown: '🔧 调用 bash',
    thinkingMarkdown: '',
    toolsMarkdown: '',
    resultMarkdown: '',
    footerPlain: '',
    showTools: true,
    showThinking: true,
    showFooter: true,
    toolsExpanded: false,
    thinkingExpanded: false,
  });
  assert.equal(card.schema, '2.0');
  assert.equal(card.header.template, 'blue');
  assert.equal(card.header.title.content, '⏳ 处理中');
  // Every empty section dropped: nothing in the body at all.
  assert.deepEqual(card.body.elements, []);
  // The marker `id` must never reach Feishu: 2.0 rejects unknown properties.
  for (const element of card.body.elements) assert.equal(element.id, undefined);
});

test('unknown placeholders render empty rather than leaking template syntax', () => {
  const template = minimalTemplate();
  template.header.subtitle.content = '{{nope}}';
  const card = renderTemplate(template, {
    title: 'T',
    status: '',
    statusIcon: '',
    subtitle: '',
    template: 'green',
    ticketMarkdown: '',
    progressMarkdown: 'p',
    thinkingMarkdown: '',
    toolsMarkdown: '',
    resultMarkdown: '',
    footerPlain: '',
    showTools: false,
    showThinking: false,
    showFooter: false,
    toolsExpanded: false,
    thinkingExpanded: false,
  });
  assert.equal(card.header.subtitle.content, '');
});

test('collapsible panels are collapsed by default and expand on request', () => {
  const model = {
    title: 'T',
    status: 'running',
    statusIcon: '⏳',
    subtitle: '',
    template: 'blue',
    ticketMarkdown: '',
    progressMarkdown: 'p',
    thinkingMarkdown: '先看看日志',
    toolsMarkdown: '🔧 bash',
    resultMarkdown: '',
    footerPlain: '',
    showTools: true,
    showThinking: true,
    showFooter: true,
    toolsExpanded: false,
    thinkingExpanded: false,
  };
  const collapsed = renderTemplate(defaultTemplate(), model);
  const thinking = collapsed.body.elements.find((element) => element.element_id === 'thinking');
  assert.equal(thinking.tag, 'collapsible_panel');
  assert.equal(thinking.expanded, false);
  assert.equal(thinking.elements[0].content, '先看看日志');

  const expanded = renderTemplate(defaultTemplate(), { ...model, thinkingExpanded: true });
  assert.equal(expanded.body.elements.find((element) => element.element_id === 'thinking').expanded, true);
});

/** A render model with every optional section empty. */
function baseModel(overrides = {}) {
  return {
    title: 'T',
    status: 'completed',
    statusIcon: '✅',
    subtitle: '',
    template: 'green',
    ticketMarkdown: '',
    progressMarkdown: '',
    thinkingMarkdown: '',
    toolsMarkdown: '',
    resultMarkdown: '',
    footerPlain: '',
    showTools: false,
    showThinking: false,
    showFooter: false,
    toolsExpanded: false,
    thinkingExpanded: false,
    foldCodeBlocks: true,
    ...overrides,
  };
}

test('a card-only conclusion still folds its fenced code into collapsed panels', () => {
  const card = renderTemplate(
    defaultTemplate(),
    baseModel({
      resultMarkdown: '**结论**\n已定位到回调超时。\n\n```js\nconst a = 1;\nif (a) { return a; }\n```\n\n**处理建议**\n重启服务。',
      // No answer text behind the conclusion: this is a template-authored card.
      resultPlainText: '',
    }),
  );
  const body = card.body.elements;
  assert.deepEqual(
    body.map((element) => [element.tag, element.element_id]),
    [
      ['markdown', 'result'],
      ['collapsible_panel', 'result_code_1'],
      ['markdown', 'result_2'],
    ],
  );
  const panel = body[1];
  assert.equal(panel.expanded, false);
  assert.match(panel.header.title.content, /javascript/);
  assert.match(panel.header.title.content, /2 行/);
  assert.equal(panel.elements[0].tag, 'markdown');
  assert.equal(panel.elements[0].content, '```javascript\nconst a = 1;\nif (a) { return a; }\n```');
  // Prose stays in reading order around the panel; the fence itself is gone
  // from the prose so it cannot render twice.
  assert.equal(body[0].content.includes('const a = 1;'), false);
  assert.match(body[2].content, /处理建议/);
  assert.equal(body[2].content.includes('```'), false);
  // Generated ids stay unique and the helper id marker never ships.
  const ids = body.map((element) => element.element_id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  for (const element of body) assert.equal(element.id, undefined);
});

test('folding can be turned off, leaving the fenced markdown inline', () => {
  const card = renderTemplate(
    defaultTemplate(),
    baseModel({ resultMarkdown: '```js\nconst a = 1;\n```', resultPlainText: '', foldCodeBlocks: false }),
  );
  assert.equal(card.body.elements.length, 1);
  assert.equal(card.body.elements[0].tag, 'markdown');
  assert.match(card.body.elements[0].content, /^```js/);
});

test('an answer with code stays one inline markdown element, exactly as in the transcript', () => {
  const answer = '已定位到回调超时。\n\n```js\nconst a = 1;\n```\n\n建议重启服务。';
  const card = renderTemplate(
    defaultTemplate(),
    baseModel({ resultMarkdown: answer, resultPlainText: answer }),
  );
  const result = card.body.elements.filter((element) => element.element_id?.startsWith('result'));
  assert.equal(result.length, 1);
  assert.equal(result[0].tag, 'markdown');
  assert.equal(result[0].content, answer);
  assert.equal(card.body.elements.some((element) => element.tag === 'collapsible_panel'), false);
});

test('splitCodeBlocks handles longer fences, unclosed streams and plain prose', () => {
  assert.deepEqual(splitCodeBlocks('just prose'), [{ type: 'text', content: 'just prose' }]);

  const nested = splitCodeBlocks('````md\n```js\nconst a = 1;\n```\n````');
  assert.equal(nested.length, 1);
  assert.equal(nested[0].type, 'code');
  assert.equal(nested[0].language, 'markdown');
  assert.equal(nested[0].code, '```js\nconst a = 1;\n```');

  const streaming = splitCodeBlocks('intro\n```py\nx = 1');
  assert.equal(streaming.length, 2);
  assert.equal(streaming[0].content, 'intro');
  assert.equal(streaming[1].language, 'python');
  assert.equal(streaming[1].code, 'x = 1');

  const panel = renderTemplate(
    defaultTemplate(),
    baseModel({ resultMarkdown: '````md\n```js\nx\n```\n````' }),
  );
  const code = panel.body.elements.find((element) => element.element_id === 'result_code_1');
  // The body must use a fence longer than any run inside the snippet.
  assert.equal(code.elements[0].content.startsWith('````markdown\n'), true);
  assert.equal(code.elements[0].content.includes('```js'), true);
});

test('a pathological answer folds at most twenty blocks and keeps the rest inline', () => {
  const blocks = Array.from({ length: 25 }, (_, index) => '```js\nconst n' + index + ' = ' + index + ';\n```').join('\n\n');
  const card = renderTemplate(defaultTemplate(), baseModel({ resultMarkdown: blocks }));
  const panels = card.body.elements.filter((element) => element.tag === 'collapsible_panel');
  assert.equal(panels.length, 20);
  const prose = card.body.elements.filter((element) => element.tag === 'markdown');
  assert.equal(prose.some((element) => element.content.includes('const n24 = 24;')), true);
  assert.equal(prose.some((element) => element.content.includes('const n0 = 0;')), false);
});

test('fitCard trims folded code from the tail instead of dropping the whole conclusion', () => {
  const huge = 'x'.repeat(40000);
  const card = renderTemplate(
    defaultTemplate(),
    baseModel({
      resultMarkdown: '已定位到原因。\n\n```js\n' + huge + '\n```',
      footerPlain: '耗时 1s',
      showFooter: true,
    }),
  );
  assert.ok(cardBytes(card) > 28000);
  fitCard(card);
  assert.ok(cardBytes(card) <= 28000);
  // The opening conclusion survives; the oversized snippet loses its tail.
  assert.equal(card.body.elements.some((element) => element.element_id === 'result'), true);
  // A silent cut would read as if the answer simply stopped, so say so.
  const holderOf = (element) => (typeof element?.content === 'string'
    ? element
    : element?.elements?.find((child) => typeof child?.content === 'string'));
  const trimmed = card.body.elements
    .map((element) => holderOf(element)?.content ?? '')
    .find((content) => content.includes('此处截断'));
  assert.ok(trimmed, 'the truncated conclusion carries a notice');
});

test('fitCard also trims a conclusion that starts with code', () => {
  const huge = 'y'.repeat(40000);
  const card = renderTemplate(
    defaultTemplate(),
    baseModel({ resultMarkdown: '```js\n' + huge + '\n```' }),
  );
  assert.ok(cardBytes(card) > 28000);
  fitCard(card);
  assert.ok(cardBytes(card) <= 28000);
});

test('duplicate section markers never ship duplicate element ids', () => {
  const template = defaultTemplate();
  template.body.elements = [
    { tag: 'markdown', id: 'result', content: '' },
    { tag: 'markdown', id: 'result', content: '' },
  ];
  const card = renderTemplate(template, baseModel({ resultMarkdown: '```js\nx\n```' }));
  const ids = card.body.elements.map((element) => element.element_id).filter(Boolean);
  assert.equal(ids.length > 0, true);
  assert.equal(new Set(ids).size, ids.length);
});

test('a group without ticket fields renders no ticket header', () => {
  assert.equal(ticketMarkdown(extractTicket('帮我查一下这个订单为什么没到账')), '');
  const ticket = extractTicket('工单号：T20260101001 优先级：P1 来源：客服系统 帮我排查');
  assert.equal(ticket.ticketId, 'T20260101001');
  assert.equal(ticket.priority, 'P1');
  assert.equal(ticket.source, '客服系统');
  const markdown = ticketMarkdown(ticket);
  assert.match(markdown, /工单/);
  assert.match(markdown, /T20260101001/);
});

test('the footer joins duration, turn usage and cache hit in order', () => {
  assert.equal(
    footerPlainText({
      elapsedLabel: '1m 3s',
      tokensLabel: '↑12k ↓1.3k tok',
      cacheLabel: '缓存 96%',
      modelLabel: 'deepseek',
      workspaceLabel: '/home/me/Projects/foo',
    }),
    '耗时 1m 3s · ↑12k ↓1.3k tok · 缓存 96% · deepseek · …/Projects/foo',
  );
});

test('the footer uses the card 2.0 note replacement, not markdown', () => {
  const card = renderTemplate(defaultTemplate(), {
    title: 'T',
    status: 'completed',
    statusIcon: '✅',
    subtitle: '',
    template: 'green',
    ticketMarkdown: '',
    progressMarkdown: '',
    thinkingMarkdown: '',
    toolsMarkdown: '',
    resultMarkdown: '结论',
    footerPlain: footerPlainText({ elapsedLabel: '1m 3s', tokensLabel: '12k tok', modelLabel: 'deepseek' }),
    showTools: false,
    showThinking: false,
    showFooter: true,
    toolsExpanded: false,
    thinkingExpanded: false,
  });
  const footer = card.body.elements.find((element) => element.element_id === 'footer');
  assert.equal(footer.tag, 'div');
  assert.equal(footer.text.text_size, 'notation');
  assert.equal(footer.text.text_color, 'grey');
  assert.match(footer.text.content, /1m 3s/);
});

test('toolsMarkdown nests PTC sub-dispatches under run_code', () => {
  const markdown = toolsMarkdown([
    { icon: '📦', name: 'run_code', detail: '完成', children: [{ icon: '✅', name: 'bash', detail: 'ls' }] },
  ]);
  assert.match(markdown, /run_code/);
  assert.match(markdown, /└ ✅ bash/);
});

test('thinkingMarkdown keeps the tail and neutralizes code fences', () => {
  const long = 'a'.repeat(2000);
  const markdown = thinkingMarkdown(long, 100);
  assert.equal(markdown.startsWith('…'), true);
  assert.equal(markdown.length, 101);
  assert.equal(thinkingMarkdown('```js\nx\n```').includes('```'), false);
});

test('progressMarkdown keeps only the newest steps', () => {
  const steps = Array.from({ length: 30 }, (_, index) => ({ icon: '·', label: `step ${index}` }));
  const markdown = progressMarkdown(steps, 5);
  assert.equal(markdown.split('\n').length, 5);
  assert.match(markdown, /step 29/);
  assert.equal(markdown.includes('step 24'), false);
});

test('activityMarkdown names the thinking, reply and tool phases', () => {
  assert.equal(activityMarkdown(null), '');
  assert.equal(activityMarkdown({ kind: 'thinking' }), '💭 正在思考...');
  assert.equal(activityMarkdown({ kind: 'replying' }), '✍️ 正在生成回复...');
  assert.equal(activityMarkdown({ kind: 'tool', label: '代码' }), '🔧 **代码**');
  const tool = activityMarkdown({ kind: 'tool', icon: '💻', label: '运行命令', detail: 'grep backupSnapshot' });
  assert.equal(tool, '💻 **运行命令** · grep backupSnapshot');
});

test('activityMarkdown shows the call description and never a nested step', () => {
  const line = activityMarkdown({
    kind: 'tool',
    icon: '📦',
    label: '代码',
    detail: '定位快照备份处的预落库',
    // A nested PTC dispatch must not leak the concrete command onto the card.
    child: { icon: '', label: '运行命令', detail: 'grep backupSnapshot' },
  });
  assert.equal(line, '📦 **代码** · 定位快照备份处的预落库');
});

test('activityMarkdown keeps each description to one short line', () => {
  const line = activityMarkdown({
    kind: 'tool',
    icon: '💻',
    label: '运行命令',
    detail: 'line one\nline two ' + 'x'.repeat(120),
  }, 20);
  assert.equal(line.includes('\n'), false);
  assert.equal(line.includes('…'), true);
});

test('fitCard drops the least important sections until the card fits', () => {
  const model = {
    title: 'T',
    status: 'running',
    statusIcon: '⏳',
    subtitle: '',
    template: 'blue',
    ticketMarkdown: '',
    progressMarkdown: 'p',
    thinkingMarkdown: 'x'.repeat(20000),
    toolsMarkdown: 'y'.repeat(20000),
    resultMarkdown: 'r',
    footerPlain: 'f',
    showTools: true,
    showThinking: true,
    showFooter: true,
    toolsExpanded: false,
    thinkingExpanded: false,
  };
  const card = renderTemplate(defaultTemplate(), model);
  assert.ok(cardBytes(card) > 28000);
  fitCard(card);
  assert.ok(cardBytes(card) <= 28000);
});

test('resolveTemplate falls back to the default on a broken override', () => {
  const warnings = [];
  const resolved = resolveTemplate(
    { templateInline: { get: () => '{not json' }, template: { get: () => 'ticket' } },
    (message) => warnings.push(message),
  );
  assert.equal(resolved.schema, '2.0');
  assert.equal(warnings.length, 1);
});

test('resolveTemplate reads a named built-in', () => {
  const resolved = resolveTemplate({ templateInline: { get: () => '' }, template: { get: () => 'minimal' } });
  // result + footer only: no progress row and no divider.
  assert.equal(resolved.body.elements.length, 2);
});
