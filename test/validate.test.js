import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { defaultTemplate, minimalTemplate } from '../lib/card/template.js';
import { validateCardTemplate } from '../lib/card/validate.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const cliPath = path.join(repoRoot, 'tools', 'check-card-template.mjs');

/** Codes of a finding list, in report order. */
const codes = (issues) => issues.map((issue) => issue.code);

/** Every finding (errors first, then warnings) flattened. */
const findings = (report) => [...report.errors, ...report.warnings];

/** The first finding with the wanted code. */
const firstWithCode = (report, code) => findings(report).find((issue) => issue.code === code);

test('the built-in default template passes with accurate stats', () => {
  const template = defaultTemplate();
  const report = validateCardTemplate(template);

  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.stats.bytes, new TextEncoder().encode(JSON.stringify(template)).length);
  assert.equal(report.stats.elementCount, 6);
  assert.equal(report.stats.maxDepth, 1);
  assert.deepEqual(report.stats.sections, ['activity', 'ticket', 'thinking', 'tools', 'result', 'footer']);
  assert.deepEqual(report.stats.duplicateSections, []);
  assert.deepEqual(report.stats.placeholders, ['title', 'subtitle', 'template']);
  assert.deepEqual(report.stats.unknownPlaceholders, []);
});

test('the minimal template passes, both as an object and as JSON text', () => {
  const template = minimalTemplate();

  const fromObject = validateCardTemplate(template);
  assert.equal(fromObject.ok, true);
  assert.deepEqual(fromObject.stats.sections, ['result', 'footer']);
  assert.equal(fromObject.stats.elementCount, 2);
  assert.equal(fromObject.stats.maxDepth, 1);
  assert.deepEqual(fromObject.stats.placeholders, ['title', 'subtitle', 'template']);

  const fromText = validateCardTemplate(JSON.stringify(template, null, 2));
  assert.equal(fromText.ok, true);
  // Bytes count the serialized template, not the whitespace of the input text.
  assert.equal(fromText.stats.bytes, new TextEncoder().encode(JSON.stringify(template)).length);
  assert.deepEqual(fromText.stats.sections, ['result', 'footer']);
});

test('invalid JSON is reported as json-syntax with the parser message', () => {
  const report = validateCardTemplate('{not json');

  assert.equal(report.ok, false);
  assert.deepEqual(codes(report.errors), ['json-syntax']);
  assert.match(report.errors[0].message, /JSON/);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.stats.bytes, 0);
});

test('a non-object root is reported as not-object', () => {
  for (const input of ['[]', 'null', '42', '{}']) {
    const report = validateCardTemplate(input);
    if (input === '{}') {
      // An empty object is an object: it fails on schema/body instead.
      assert.equal(report.ok, false);
      continue;
    }
    assert.equal(report.ok, false);
    assert.deepEqual(codes(report.errors), ['not-object']);
  }
});

test('schema must be explicitly "2.0"', () => {
  const missing = validateCardTemplate({ body: { elements: [] } });
  assert.equal(missing.ok, false);
  assert.deepEqual(codes(missing.errors), ['schema']);
  assert.equal(missing.errors[0].path, 'schema');
  assert.match(missing.errors[0].message, /2\.0/);

  const legacy = minimalTemplate();
  legacy.schema = '1.0';
  const report = validateCardTemplate(legacy);
  assert.equal(report.ok, false);
  assert.equal(report.errors.filter((issue) => issue.code === 'schema').length, 1);
  assert.match(firstWithCode(report, 'schema').message, /"2\.0"|2\.0/);
});

test('body.elements must exist and be an array', () => {
  for (const template of [
    { schema: '2.0' },
    { schema: '2.0', body: [] },
    { schema: '2.0', body: { elements: 'nope' } },
  ]) {
    const report = validateCardTemplate(template);
    assert.equal(report.ok, false);
    assert.deepEqual(codes(report.errors), ['body-elements']);
    assert.equal(report.errors[0].path, 'body.elements');
  }
});

test('a content-replacing section must sit on a markdown element', () => {
  const template = minimalTemplate();
  template.body.elements[0] = { tag: 'div', id: 'result', content: '' };

  const report = validateCardTemplate(template);
  assert.equal(report.ok, false);
  assert.deepEqual(codes(report.errors), ['section-tag']);
  assert.equal(report.errors[0].path, 'body.elements[0].id');
  assert.match(report.errors[0].message, /markdown/);
});

test('nested elements and columns are traversed', () => {
  const template = {
    schema: '2.0',
    body: {
      elements: [
        {
          tag: 'column_set',
          columns: [
            {
              tag: 'column',
              elements: [{ tag: 'div', id: 'progress', content: '' }],
            },
          ],
        },
      ],
    },
  };

  const report = validateCardTemplate(template);
  assert.equal(report.ok, false);
  const issue = firstWithCode(report, 'section-tag');
  assert.equal(issue.path, 'body.elements[0].columns[0].elements[0].id');
  assert.equal(report.stats.elementCount, 3);
  assert.equal(report.stats.maxDepth, 3);
});

test('the removed note component is rejected', () => {
  const template = minimalTemplate();
  template.body.elements.push({ tag: 'note', content: '旧的页脚' });

  const report = validateCardTemplate(template);
  assert.equal(report.ok, false);
  const issue = firstWithCode(report, 'note-removed');
  assert.equal(issue.path, 'body.elements[2].tag');
  assert.match(issue.message, /plain_text/);
});

test('element_id shape is enforced, including nested elements', () => {
  const template = minimalTemplate();
  template.body.elements.push(
    { tag: 'div', element_id: '1bad', text: { tag: 'plain_text', content: '' } },
    { tag: 'div', element_id: 'a'.repeat(21), text: { tag: 'plain_text', content: '' } },
    { tag: 'div', element_id: 'good_id_1', text: { tag: 'plain_text', content: '' } },
  );

  const report = validateCardTemplate(template);
  assert.equal(report.ok, false);
  const issues = report.errors.filter((issue) => issue.code === 'element-id');
  assert.equal(issues.length, 2);
  assert.equal(issues[0].path, 'body.elements[2].element_id');
  assert.equal(issues[1].path, 'body.elements[3].element_id');
});

test('non-object items in the element tree are reported', () => {
  const template = minimalTemplate();
  template.body.elements.push('oops', 42);

  const report = validateCardTemplate(template);
  assert.equal(report.ok, false);
  assert.deepEqual(codes(report.errors), ['element-not-object', 'element-not-object']);
  assert.deepEqual(
    report.errors.map((issue) => issue.path),
    ['body.elements[2]', 'body.elements[3]'],
  );
});

test('a duplicate section warns but still passes', () => {
  const template = minimalTemplate();
  template.body.elements.push({
    tag: 'div',
    id: 'footer',
    text: { tag: 'plain_text', content: '' },
  });

  const report = validateCardTemplate(template);
  assert.equal(report.ok, true);
  assert.deepEqual(codes(report.warnings), ['duplicate-section']);
  assert.deepEqual(report.stats.duplicateSections, ['footer']);
  assert.deepEqual(report.stats.sections, ['result', 'footer']);
  assert.equal(report.warnings[0].path, 'body.elements[2].id');
});

test('an unknown placeholder warns but still passes', () => {
  const template = minimalTemplate();
  template.header.subtitle.content = '{{nope}}';

  const report = validateCardTemplate(template);
  assert.equal(report.ok, true);
  const issue = firstWithCode(report, 'unknown-placeholder');
  assert.equal(issue.path, 'header.subtitle.content');
  assert.match(issue.message, /空字符串/);
  assert.deepEqual(report.stats.unknownPlaceholders, ['nope']);
  assert.ok(report.stats.placeholders.includes('nope'));
});

test('a card over 30000 bytes fails, and 28 KB only warns', () => {
  const close = minimalTemplate();
  close.body.elements[0].content = 'x'.repeat(28000);
  const closeReport = validateCardTemplate(close);
  assert.equal(closeReport.ok, true);
  assert.ok(closeReport.stats.bytes > 28000);
  assert.ok(closeReport.stats.bytes < 30000);
  assert.deepEqual(codes(closeReport.warnings), ['size-close']);

  const huge = minimalTemplate();
  huge.body.elements[0].content = 'x'.repeat(31000);
  const hugeReport = validateCardTemplate(huge);
  assert.equal(hugeReport.ok, false);
  assert.ok(hugeReport.stats.bytes > 30000);
  assert.ok(hugeReport.errors.some((issue) => issue.code === 'too-large'));
});

test('too many elements and too deep nesting only warn', () => {
  const wide = {
    schema: '2.0',
    body: { elements: Array.from({ length: 201 }, () => ({ tag: 'markdown', content: '' })) },
  };
  const wideReport = validateCardTemplate(wide);
  assert.equal(wideReport.ok, true);
  assert.equal(wideReport.stats.elementCount, 201);
  assert.ok(wideReport.warnings.some((issue) => issue.code === 'element-count'));

  let deep = { tag: 'markdown', content: '' };
  for (let index = 0; index < 5; index += 1) deep = { tag: 'collapsible_panel', elements: [deep] };
  const deepReport = validateCardTemplate({ schema: '2.0', body: { elements: [deep] } });
  assert.equal(deepReport.ok, true);
  assert.equal(deepReport.stats.maxDepth, 6);
  assert.ok(deepReport.warnings.some((issue) => issue.code === 'depth'));
});

test('options can tighten the size ceiling', () => {
  const report = validateCardTemplate(minimalTemplate(), { maxBytes: 10 });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((issue) => issue.code === 'too-large'));
});

test('CLI: a valid file exits 0 and reports 通过', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'dsh-card-template-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'good.json');
  writeFileSync(file, JSON.stringify(defaultTemplate(), null, 2), 'utf8');

  const result = spawnSync(process.execPath, [cliPath, file], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /通过/);
  assert.match(result.stdout, /区块 6/);
});

test('CLI: an invalid file exits 1 and names the failing codes', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'dsh-card-template-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'bad.json');
  writeFileSync(file, JSON.stringify({ schema: '1.0', body: { elements: [] } }), 'utf8');

  const result = spawnSync(process.execPath, [cliPath, file], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /失败/);
  assert.match(result.stdout, /错误 \[schema\] schema：/);
});

test('CLI: --json prints the full report', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'dsh-card-template-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'good.json');
  writeFileSync(file, JSON.stringify(minimalTemplate()), 'utf8');

  const result = spawnSync(process.execPath, [cliPath, file, '--json'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.deepEqual(report.stats.sections, ['result', 'footer']);
  assert.deepEqual(report.errors, []);
});

test('CLI: usage and read failures exit 2 with stderr help', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'dsh-card-template-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const usage = spawnSync(process.execPath, [cliPath], { encoding: 'utf8' });
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /用法/);

  const missing = spawnSync(process.execPath, [cliPath, path.join(directory, 'nope.json')], {
    encoding: 'utf8',
  });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /读取模板失败/);
});
