import assert from 'node:assert/strict';
import test from 'node:test';

import { helpText, parseCommand, statusText } from '../lib/commands.js';

test('a known command parses with its arguments', () => {
  assert.deepEqual(parseCommand('/new'), { name: 'new', args: [] });
  assert.deepEqual(parseCommand('/model deepseek-v4.1-flash'), { name: 'model', args: ['deepseek-v4.1-flash'] });
  assert.deepEqual(parseCommand('  /thinking  high '), { name: 'thinking', args: ['high'] });
  assert.deepEqual(parseCommand('/workspace /home/me/Projects/demo'), {
    name: 'workspace',
    args: ['/home/me/Projects/demo'],
  });
});

test('plain text is never mistaken for a command', () => {
  assert.equal(parseCommand('帮我查一下订单'), null);
  assert.equal(parseCommand(''), null);
  assert.equal(parseCommand('看这个文件 /etc/passwd'), null);
});

test('an unknown slash command is treated as a task, not swallowed', () => {
  // A shell snippet or a path must reach the agent instead of returning help.
  assert.equal(parseCommand('/usr/bin/env node'), null);
  assert.equal(parseCommand('/deploy prod'), null);
});

test('commands are case-insensitive on the name', () => {
  assert.equal(parseCommand('/NEW').name, 'new');
  assert.equal(parseCommand('/Help').name, 'help');
});

test('help text lists the supported commands', () => {
  const text = helpText({ provider: 'model-pool', model: 'deepseek-v4.1-flash', effort: 'high' });
  for (const command of ['/new', '/stop', '/model', '/thinking', '/workspace', '/status', '/verbose', '/help']) {
    assert.equal(text.includes(command), true, `${command} missing from help`);
  }
  assert.match(text, /model-pool\/deepseek-v4\.1-flash/);
});

test('status text reports the conversation without inventing a workspace', () => {
  const text = statusText(
    { sessionId: 'session-abc', provider: '', model: '', reasoningEffort: '', workspace: '', agentPreset: '', verbose: true, turnCount: 2 },
    [],
    true,
  );
  assert.match(text, /运行中/);
  assert.match(text, /跟随 DSH 默认/);
  assert.match(text, /\(DSH 默认\)/);
  assert.match(text, /2/);
});
