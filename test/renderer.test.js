import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CardController,
  TurnView,
  cacheHitLabel,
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

test('the card body is the answer verbatim, and the result block only annotates it', () => {
  const answer = '回调超时，因为网关把 connect 超时设成了 1s。\n\n```sql\nselect * from orders where id = 1;\n```\n\n建议把超时调到 10s。';
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyAssistantMessage({
    message: {
      content: [{
        type: 'text',
        text: ['', answer, '', '```result', '{"status":"success","summary":"网关超时太短","advice":"建议把超时调到 10s。"}', '```'].join('\n'),
      }],
    },
  });
  view.finish({ kind: 'completed' });

  // The answer reaches the card untouched: same prose, same code, same order.
  assert.equal(view.resultMarkdown(), answer);
  // The summary still titles the card, it just no longer replaces the body.
  assert.equal(view.headline, '网关超时太短');
  // The advice was already in the prose, so it must not be printed twice.
  assert.equal(view.resultMarkdown().match(/建议把超时调到 10s/g).length, 1);
  // The conclusion is rendered inline, not folded.
  const card = renderCard(view, defaultTemplate(), CARD_CONFIG);
  const result = card.body.elements.filter((element) => String(element.element_id).startsWith('result'));
  assert.equal(result.length, 1);
  assert.equal(result[0].tag, 'markdown');
  assert.equal(result[0].content, answer);
});

test('advice the answer never states is appended under the conclusion', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyAssistantMessage({
    message: { content: [{ type: 'text', text: '我看到回调没到，日志里只有 connect 重置。\n\n```result\n{"status":"partial","summary":"连接被重置","advice":"抓一下网关侧的包"}\n```' }] },
  });
  view.finish({ kind: 'completed' });
  assert.equal(view.resultMarkdown(), '我看到回调没到，日志里只有 connect 重置。\n\n**处理建议**\n抓一下网关侧的包');
});

test('a result block with no answer text still yields a card body', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyAssistantMessage({
    message: { content: [{ type: 'text', text: '```result\n{"status":"success","summary":"一切正常"}\n```' }] },
  });
  view.finish({ kind: 'completed' });
  assert.equal(view.resultMarkdown(), '一切正常');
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

test('a progress step reports the call intent, not the tool result', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyToolCall({
    callId: 'c1',
    name: 'run_code',
    arguments: JSON.stringify({ description: '查商户审核驳回原因', code: 'const rows = 1;' }),
  });
  view.applyToolResult({
    message: {
      toolCallId: 'c1',
      isError: false,
      content: [{ type: 'text', text: '=== results [] === progress [] {"merchant_no":"829005812021423","err":"商户审核驳回"}' }],
    },
  });

  const model = view.toModel(CARD_CONFIG);
  // The row says what the call was for and keeps it once the call settles.
  assert.equal(model.progressMarkdown, '✅ 调用 run_code · 查商户审核驳回原因');
  // The raw output must not leak into the step list...
  assert.equal(model.progressMarkdown.includes('=== results'), false);
  // ...but it still reaches the collapsed tools panel.
  assert.match(model.toolsMarkdown, /=== results/);
});

test('a progress step without a description stays a bare label', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyToolCall({ callId: 'c1', name: 'bash', arguments: JSON.stringify({ command: 'ls -la' }) });
  view.applyToolResult({ message: { toolCallId: 'c1', isError: false, content: [{ type: 'text', text: 'a\nb' }] } });
  assert.equal(view.toModel(CARD_CONFIG).progressMarkdown, '✅ 调用 bash');
});

test('the running card shows one current-operation line', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  // Nothing has happened yet: the turn is running, so it is thinking.
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '💭 正在思考...');

  view.applyStreamFrame({ type: 'chunk', chunk: { type: 'reasoning-delta', text: '先看日志' } });
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '💭 正在思考...');

  view.applyStreamFrame({ type: 'chunk', chunk: { type: 'text-delta', text: '答案是' } });
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '✍️ 正在生成回复...');

  // A tool call wins over the stream phase, and names what the call is for.
  view.applyToolCall({
    callId: 'c1',
    name: 'bash',
    arguments: JSON.stringify({ description: '搜索快照备份调用点', command: 'grep -rn backupSnapshot .' }),
  });
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '💻 **运行命令** · 搜索快照备份调用点');

  // A settled turn has no current operation; the section disappears.
  view.applyToolResult({ message: { toolCallId: 'c1', isError: false, content: [{ type: 'text', text: 'ok' }] } });
  view.finish({ kind: 'completed' });
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '');
});

test('a PTC step keeps only the code description, never the inner command', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyToolCall({
    callId: 'root',
    name: 'run_code',
    arguments: JSON.stringify({ description: '定位快照备份处的预落库', code: 'const x = 1;' }),
  });
  view.applyPtcStart({
    rootCallId: 'root',
    parentCallId: 'root',
    subCallId: 'root:ptc:1',
    name: 'bash',
    arguments: { description: 'grep backupSnapshot', command: 'grep backupSnapshot .' },
  });

  const line = view.toModel(CARD_CONFIG).activityMarkdown;
  assert.equal(line, '📦 **代码** · 定位快照备份处的预落库');
  assert.equal(line.includes('grep'), false);

  // The inner step settling changes nothing on the line.
  view.applyPtcResult({ rootCallId: 'root', parentCallId: 'root', subCallId: 'root:ptc:1', isError: false });
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '📦 **代码** · 定位快照备份处的预落库');
});

test('a command tool without a description shows its label, not its command', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applyToolCall({
    callId: 'c1',
    name: 'bash',
    arguments: JSON.stringify({ command: 'grep -rn backupSnapshot .' }),
  });
  assert.equal(view.toModel(CARD_CONFIG).activityMarkdown, '💻 **运行命令**');
});

test('the default card renders the current-operation line while running', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  const running = renderCard(view, defaultTemplate(), CARD_CONFIG);
  const element = running.body.elements.find((entry) => entry.element_id === 'activity');
  assert.equal(element.content, '💭 正在思考...');

  view.applyToolCall({ callId: 'c1', name: 'edit', arguments: JSON.stringify({ file_path: '/tmp/a.js' }) });
  const working = renderCard(view, defaultTemplate(), CARD_CONFIG);
  assert.match(working.body.elements.find((entry) => entry.element_id === 'activity').content, /编辑文件/);

  view.finish({ kind: 'completed' });
  const finished = renderCard(view, defaultTemplate(), CARD_CONFIG);
  assert.equal(finished.body.elements.some((entry) => entry.element_id === 'activity'), false);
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

test('only a card-only conclusion folds its code; an answer stays inline', () => {
  // Template-authored conclusion: no answer text behind it, so folding applies.
  const cardOnly = new TurnView({ sessionId: 's1', requestText: 'q' });
  cardOnly.resultMarkdown = () => '**结论**\n```js\nconst a = 1;\n```';
  const folded = renderCard(cardOnly, defaultTemplate(), CARD_CONFIG);
  const panel = folded.body.elements.find((element) => element.element_id === 'result_code_1');
  assert.equal(panel.tag, 'collapsible_panel');
  assert.equal(panel.expanded, false);
  assert.match(panel.header.title.content, /javascript/);
  const noFold = renderCard(cardOnly, defaultTemplate(), { ...CARD_CONFIG, foldCodeBlocks: { get: () => false } });
  assert.equal(noFold.body.elements.some((element) => element.tag === 'collapsible_panel'), false);

  // An actual answer is the transcript's own text, so nothing is folded there.
  const answer = new TurnView({ sessionId: 's1', requestText: 'q' });
  answer.finalText = '结论\n```js\nconst a = 1;\n```';
  answer.finish({ kind: 'completed' });
  const inline = renderCard(answer, defaultTemplate(), CARD_CONFIG);
  assert.equal(inline.body.elements.some((element) => element.tag === 'collapsible_panel'), false);
  assert.match(inline.body.elements.find((element) => element.element_id === 'result').content, /```js/);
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
  assert.equal(formatTokens(0), '0');
  assert.equal(formatTokens(999), '999');
  assert.equal(formatTokens(1234), '1.2k');
  assert.equal(formatTokens(12_345), '12.3k');
  assert.equal(formatTokens(121_145), '121k');
  // A turn total can cross into millions, and rounding at the top of a unit
  // must carry into the next one instead of printing 1000k.
  assert.equal(formatTokens(999_499), '999k');
  assert.equal(formatTokens(999_960), '1M');
  assert.equal(formatTokens(3_242_428), '3.2M');
});

test('the cache hit rate never rounds a partial hit up to 100%', () => {
  assert.equal(cacheHitLabel({ billedInputTokens: 0, cacheReadTokens: 0 }), null);
  assert.equal(cacheHitLabel({ billedInputTokens: 1000, cacheReadTokens: 0 }), '缓存 0%');
  assert.equal(cacheHitLabel({ billedInputTokens: 1000, cacheReadTokens: 960 }), '缓存 96%');
  assert.equal(cacheHitLabel({ billedInputTokens: 10_000, cacheReadTokens: 9_999 }), '缓存 99.9%');
  assert.equal(cacheHitLabel({ billedInputTokens: 10, cacheReadTokens: 10 }), '缓存 100%');
});

/** Fold one committed step with its provider usage. */
function applyStep(view, step, usage) {
  view.applySessionEvent({ type: 'step/start', data: { step } });
  view.applySessionEvent({
    type: 'assistant/message',
    data: { step, message: { content: [] }, usage },
  });
}

test('the footer accumulates token usage across every step of the turn', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  applyStep(view, 1, { inputTokens: 200, outputTokens: 50, cacheReadTokens: 4800, cacheWriteTokens: 0 });
  applyStep(view, 2, { inputTokens: 100, outputTokens: 40, cacheReadTokens: 2400, cacheWriteTokens: 0 });

  const facts = view.footerFacts();
  assert.equal(facts.tokensLabel, '↑7.5k ↓90 tok');
  assert.equal(facts.cacheLabel, '缓存 96%');
  assert.equal(view.turnUsage().totalTokens, 7590);
});

test('the committed usage replaces the streamed sample instead of double counting', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  view.applySessionEvent({ type: 'step/start', data: { step: 1 } });
  view.applyStreamFrame({
    type: 'chunk',
    chunk: { type: 'usage', usage: { inputTokens: 1000, outputTokens: 100 } },
  });
  assert.equal(view.footerFacts().tokensLabel, '↑1k ↓100 tok');

  view.applySessionEvent({
    type: 'assistant/message',
    data: { step: 1, message: { content: [] }, usage: { inputTokens: 1000, outputTokens: 120 } },
  });
  assert.equal(view.footerFacts().tokensLabel, '↑1k ↓120 tok');
});

test('a retried step stays billed alongside the attempt it replaced', () => {
  const view = new TurnView({ sessionId: 's1', requestText: 'q' });
  applyStep(view, 1, { inputTokens: 500, outputTokens: 10 });
  view.applySessionEvent({ type: 'llm/retry-started', data: { step: 1 } });
  view.applySessionEvent({
    type: 'assistant/message',
    data: { step: 1, message: { content: [] }, usage: { inputTokens: 500, outputTokens: 20 } },
  });

  assert.equal(view.footerFacts().tokensLabel, '↑1k ↓30 tok');
});

test('shortId keeps the tail of a session id', () => {
  assert.equal(shortId('session-abcdef123456'), 'abcdef123456'.slice(-12));
  assert.equal(shortId('short'), 'short');
});
