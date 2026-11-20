import assert from 'node:assert/strict';
import test from 'node:test';

import { PLACEHOLDERS, SECTIONS, defaultTemplate } from '../lib/card/template.js';
import {
  PLACEHOLDER_DOCS,
  SECTION_DOCS,
  buildCardAgentPrompt,
  starterTemplateJson,
} from '../lib/card/guide.js';

test('the reference tables cover exactly what the renderer knows, in order', () => {
  assert.deepEqual(
    PLACEHOLDER_DOCS.map((entry) => entry.name),
    PLACEHOLDERS,
    'every placeholder has exactly one reference entry',
  );
  assert.deepEqual(
    SECTION_DOCS.map((entry) => entry.name),
    SECTIONS,
    'every section has exactly one reference entry',
  );
  for (const entry of PLACEHOLDER_DOCS) assert.ok(entry.summary.length > 0, `${entry.name} explains itself`);
  for (const entry of SECTION_DOCS) assert.ok(entry.tag.length > 0, `${entry.name} names its element tag`);
});

test('the starter template is the built-in default, pretty-printed and valid JSON', () => {
  const text = starterTemplateJson();
  assert.deepEqual(JSON.parse(text), defaultTemplate());
  assert.match(text, /\n {2}"schema": "2\.0"/, 'pretty-printed for hand editing');
});

test('the guidance prompt carries every placeholder, section and hard constraint', () => {
  const prompt = buildCardAgentPrompt();
  for (const name of PLACEHOLDERS) {
    assert.ok(prompt.includes(`{{${name}}}`), `prompt documents the ${name} placeholder`);
  }
  for (const name of SECTIONS) {
    assert.ok(prompt.includes(`"id": "${name}"`), `prompt documents the ${name} section marker`);
  }
  assert.match(prompt, /"schema": "2\.0"/, 'the schema requirement is stated');
  assert.match(prompt, /30KB/, 'the card size ceiling is stated');
  assert.match(prompt, /note/, 'the removed 2.0 component is called out');
  assert.match(prompt, /我的需求/, 'the user has a place to describe the card');
  assert.match(prompt, /check-card-template\.mjs/, 'the agent knows how to self-check');
  assert.match(prompt, /docs\/card-template\.md/, 'the agent knows where the tutorial lives');
});

test('a current template is embedded so the agent edits instead of starting over', () => {
  const current = JSON.stringify({ schema: '2.0', body: { elements: [{ tag: 'markdown', id: 'result', content: '' }] } }, null, 2);
  const prompt = buildCardAgentPrompt(current);
  assert.match(prompt, /我当前的模板/);
  assert.ok(prompt.includes(current), 'the template text is carried verbatim');
  assert.match(prompt, /请在此基础上改/);
});

test('an empty editor does not emit a template fenced block', () => {
  const prompt = buildCardAgentPrompt('   ');
  assert.match(prompt, /## 我当前的模板/);
  assert.match(prompt, /还没有，从内置模板开始/);
  assert.equal(prompt.includes('"schema": "2.0",'), false, 'no template JSON was embedded');
});
