import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cardBytes,
  defaultTemplate,
  extractTicket,
  fitCard,
  footerPlainText,
  minimalTemplate,
  progressMarkdown,
  renderTemplate,
  resolveTemplate,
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
  assert.deepEqual(ids, ['ticket', 'thinking', 'tools', 'result', 'footer']);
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
  // Every empty section dropped, leaving only the template's own separator.
  assert.deepEqual(card.body.elements.map((element) => element.element_id ?? element.tag), ['hr']);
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
  // hr + result + footer, with no progress row.
  assert.equal(resolved.body.elements.length, 3);
});
