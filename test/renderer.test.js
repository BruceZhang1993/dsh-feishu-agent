import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CardController,
  TurnView,
  formatDuration,
  formatTokens,
  parseResultBlock,
  renderCard,
  shortId,
} from '../lib/card/renderer.js';
import { defaultTemplate } from '../lib/card/template.js';

/** Build a config-shaped object backed by plain values. */
function fakeConfig(values) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, { get: () => value }]),
  );
}

const CARD_CONFIG = fakeConfig({
  showTools: true,
  showThinking: true,
  toolsExpanded: false,
  thinkingExpanded: false,
  thinkingMaxChars: 1200,
  toolMaxChars: 600,
  updateIntervalMs: 900,
  runningTemplate: 'blue',
  successTemplate: 'green',
  partialTemplate: 'orange',
  failedTemplate: 'red',
  stoppedTemplate: 'grey',
  showFooter: true,
});

test('a turn starts blue and ends green on a success result block', () => {
  const view = new TurnView({
    sessionId: 'session-abcdef123456',
    requestText: '工单号：QM1 优先级：P0 帮我看看',
    modelLabel: 'deepseek-v4.1-flash',
    workspaceLabel: '/home/me/Projects/demo',
  });
  assert.equal(view.templateFor(CARD_CONFIG), 'blue');
  view.applyToolCall({ callId: 'c1', name: 'bash', arguments: '{"command":"ls"}' });
  view.applyToolResult({ message: { toolCallId: 'c1', isError: false, content: [{ type: 'text', text: 'a b c' }] } });
  view.applyAssistantMessage({
    message: { content: [{ type: 'text', text: '结论如下\n\n```result\n{"status":"success","summary":"是配置问题"}\n```' }] },
  });
  view.finish({ kind: 'completed' });

  assert.equal(view.status, 'completed');
  assert.equal(view.templateFor(CARD_CONFIG), 'green');
  assert.equal(view.result.status, 'success');
  assert.equal(view.result.summary, '是配置问题');
  // The structured block is stripped from the visible body.
  assert.equal(view.finalText.includes('```result'), false);
});

test('result status drives the header colour, not the turn outcome', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyAssistantMessage({ message: { content: [{ type: 'text', text: '```result\n{"status":"partial"}\n```' }] } });
  view.finish({ kind: 'completed' });
  assert.equal(view.status, 'partial');
  assert.equal(view.templateFor(CARD_CONFIG), 'orange');

  const failed = new TurnView({ sessionId: 's2', requestText: 'q' });
  failed.applyAssistantMessage({ message: { content: [{ type: 'text', text: '```result\n{"status":"failed"}\n```' }] } });
  failed.finish({ kind: 'completed' });
  assert.equal(failed.templateFor(CARD_CONFIG), 'red');

  const aborted = new TurnView({ sessionId: 's3', requestText: 'q' });
  aborted.finish({ kind: 'aborted' });
  assert.equal(aborted.status, 'stopped');
  assert.equal(aborted.templateFor(CARD_CONFIG), 'grey');
});

test('a turn with no result block still reports completion without inventing a status', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyAssistantMessage({ message: { content: [{ type: 'text', text: '就这样' }] } });
  view.finish({ kind: 'completed' });
  assert.equal(view.status, 'completed');
  assert.equal(view.result, null);
  assert.equal(view.templateFor(CARD_CONFIG), 'green');
});

test('an unparsable result block is left in the answer rather than swallowed', () => {
  const parsed = parseResultBlock('答案\n```result\n{not json}\n```');
  assert.match(parsed.text, /```result/);
  assert.equal(parsed.result, null);
});

test('PTC sub-dispatches nest under their run_code parent', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyToolCall({ callId: 'root', name: 'run_code', arguments: '{}' });
  view.applyPtcStart({ rootCallId: 'root', parentCallId: 'root', subCallId: 'root:ptc:1', name: 'bash', arguments: {} });
  view.applyPtcResult({
    rootCallId: 'root',
    parentCallId: 'root',
    subCallId: 'root:ptc:1',
    name: 'bash',
    isError: false,
    content: [{ type: 'text', text: 'exit 0' }],
  });
  view.applyToolResult({ message: { toolCallId: 'root', isError: false, content: [{ type: 'text', text: 'done' }] } });

  const model = view.toModel(CARD_CONFIG);
  assert.match(model.toolsMarkdown, /📦 \*\*run_code\*\*/);
  assert.match(model.toolsMarkdown, /└ ✅ bash/);
});

test('reasoning streams into the collapsed panel, truncated to the tail', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyStreamFrame({ type: 'chunk', chunk: { type: 'reasoning-delta', text: '第一步：先看日志' } });
  const tight = { ...CARD_CONFIG, thinkingMaxChars: { get: () => 5 } };
  const panel = view.toModel(tight).thinkingMarkdown;
  assert.match(panel, /^…/);
  assert.equal(panel.length, 6);
});
test('an interrupted stream is replaced by the committed message text', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyStreamFrame({ type: 'chunk', chunk: { type: 'text-delta', text: '半' } });
  view.applyStreamFrame({ type: 'chunk', chunk: { type: 'text-delta', text: '句' } });
  view.applyAssistantMessage({ message: { content: [{ type: 'text', text: '完整答案' }] } });
  assert.equal(view.finalText, '完整答案');
});

test('turning the panels off removes them from the model', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.reasoning = '想一想';
  view.applyToolCall({ callId: 'c1', name: 'bash', arguments: '{}' });
  const model = view.toModel(fakeConfig({ ...CARD_CONFIG, showTools: false, showThinking: false }));
  assert.equal(model.thinkingMarkdown, '');
  assert.equal(model.toolsMarkdown, '');
});

test('renderCard emits a 2.0 document under the size ceiling', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyToolCall({ callId: 'c1', name: 'bash', arguments: '{}' });
  const card = renderCard(view, defaultTemplate(), CARD_CONFIG);
  assert.equal(card.schema, '2.0');
  assert.ok(JSON.stringify(card).length < 28000);
});

test('a card with no result yet still renders the running header', () => {
  const view = new TurnView({ sessionId: 's1', requestText: '请排查订单 12345 未到账' });
  const card = renderCard(view, defaultTemplate(), CARD_CONFIG);
  assert.equal(card.header.template, 'blue');
  assert.equal(card.header.title.content.includes('处理中'), true);
  // The request's first line becomes the running headline.
  assert.equal(card.header.title.content.includes('请排查订单'), true);
});

test('CardController coalesces bursts into one write per interval', async () => {
  const writes = [];
  const controller = new CardController({
    write: async (card) => {
      writes.push(card);
    },
    intervalMs: () => 20,
  });
  for (let index = 0; index < 10; index += 1) controller.schedule({ n: index });
  await new Promise((resolve) => setTimeout(resolve, 60));
  controller.close();
  // A burst must not become one write per state.
  assert.ok(writes.length >= 1 && writes.length <= 3, `writes=${writes.length}`);
  assert.deepEqual(writes.at(-1), { n: 9 });
});

test('CardController reports a write failure instead of retrying blindly', async () => {
  const errors = [];
  const controller = new CardController({
    write: async () => {
      throw new Error('rate limited');
    },
    onError: (error) => errors.push(error.message),
    intervalMs: () => 5,
  });
  controller.schedule({ n: 1 });
  await new Promise((resolve) => setTimeout(resolve, 30));
  controller.close();
  assert.equal(errors.length >= 1, true);
  assert.equal(errors[0], 'rate limited');
});

test('duration and token formatting stay compact', () => {
  assert.equal(formatDuration(1000), '1s');
  assert.equal(formatDuration(63_000), '1m 3s');
  assert.equal(formatDuration(3_600_000), '1h 0m');
  assert.equal(formatTokens(999), '999');
  assert.equal(formatTokens(12_345), '12k');
});

test('shortId keeps the tail of a session id', () => {
  assert.equal(shortId('session-abcdef123456'), 'abcdef123456'.slice(-12));
  assert.equal(shortId('short'), 'short');
});
