/**
 * The CLI transport itself: locating `lark-cli`, running one call, and reading
 * the event stream.
 *
 * These pin the contract this plugin has with the executable the Feishu
 * connector owns. Everything the bridge can get wrong about "is Feishu
 * working" now lives here, so the shapes matter: argv, the JSON envelope, the
 * readiness marker on stderr, and the shutdown that does not leak a process.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { LarkCliError, LarkCliRunner, cliCandidates, findExecutable } from '../lib/lark/cli.js';
import { EventStream } from '../lib/lark/events.js';
import { fakeSpawn, runnerOverSpawn } from './helpers/fake-cli.js';

test('the argv of one API call names the method, path and identity', async () => {
  const { runner, calls } = runnerOverSpawn(() => ({ stdout: ['{"ok":true,"data":{"message_id":"om_1"}}'] }));
  const data = await runner.api('POST', '/open-apis/im/v1/messages', {
    params: { receive_id_type: 'chat_id' },
    data: { receive_id: 'oc_1', msg_type: 'text', content: '{"text":"hi"}' },
  });
  assert.deepEqual(data, { message_id: 'om_1' });
  const [call] = calls;
  assert.equal(call.executable, '/fake/bin/lark-cli');
  assert.deepEqual(call.args.slice(0, 4), ['api', 'POST', '/open-apis/im/v1/messages', '--as']);
  assert.equal(call.args[4], 'bot');
  assert.ok(call.args.includes('--params'));
  assert.ok(call.args.includes('--data'));
});

test('a small body travels inline and a large one through a temporary file', async () => {
  const small = runnerOverSpawn(() => ({ stdout: ['{"ok":true,"data":{}}'] }));
  await small.runner.api('POST', '/x', { data: { a: 1 } });
  assert.ok(small.calls[0].args.includes('--data'));
  assert.equal(small.calls[0].args[small.calls[0].args.indexOf('--data') + 1], '{"a":1}');

  const large = runnerOverSpawn(() => ({ stdout: ['{"ok":true,"data":{}}'] }));
  await large.runner.api('POST', '/x', { data: { a: 'y'.repeat(20_000) } });
  const value = large.calls[0].args[large.calls[0].args.indexOf('--data') + 1];
  // A card document easily exceeds a comfortable command line, and the CLI
  // rejects `-` there, so a file is the only way to send one.
  assert.match(value, /^@\/.*body\.json$/);
});

test('a failing call surfaces the CLI error envelope', async () => {
  const { runner } = runnerOverSpawn(() => ({
    stdout: [JSON.stringify({
      ok: false,
      error: {
        type: 'authorization',
        subtype: 'missing_scope',
        code: 99991672,
        message: 'access denied',
        log_id: 'log_1',
        missing_scopes: ['im:message'],
        console_url: 'https://open.feishu.cn/page/scope-apply',
      },
    })],
    exitCode: 1,
  }));
  await assert.rejects(() => runner.api('GET', '/open-apis/x'), (error) => {
    assert.ok(error instanceof LarkCliError);
    assert.equal(error.code, 99991672);
    assert.equal(error.subtype, 'missing_scope');
    assert.equal(error.logId, 'log_1');
    assert.deepEqual(error.missingScopes, ['im:message']);
    assert.match(error.consoleUrl, /scope-apply/);
    assert.equal(error.exitCode, 1);
    return true;
  });
});

test('a call that prints no JSON is an error, not an empty answer', async () => {
  const { runner } = runnerOverSpawn(() => ({ stdout: ['not json'], exitCode: 0 }));
  await assert.rejects(() => runner.run(['whoami']), /printed no JSON/);
});

test('a call that never finishes is bounded by its deadline', async () => {
  await assert.rejects(
    () => new LarkCliRunner({
      executable: '/fake/bin/lark-cli',
      // A child that never closes: the deadline is the only thing that can
      // settle the call.
      spawn: fakeSpawn(() => ({ hold: true })).spawn,
      timeoutMs: 50,
    }).run(['whoami']),
    /did not finish within 50 ms/,
  );
});

test('a configured binDir is authoritative', () => {
  // Falling back to a different installation would run the bridge against an
  // app the CLI account is not bound to, which is worse than reporting none.
  assert.deepEqual(cliCandidates('/opt/lark'), ['/opt/lark/lark-cli']);
  assert.deepEqual(cliCandidates('/opt/lark/lark-cli'), ['/opt/lark/lark-cli']);
  assert.ok(cliCandidates('').length > 0, 'an empty override searches PATH');
});

test('findExecutable returns the first executable candidate, or nothing', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'feishu-agent-find-'));
  try {
    assert.equal(findExecutable(join(directory, 'missing')), '');
    await mkdir(join(directory, 'bin'), { recursive: true });
    assert.equal(findExecutable(join(directory, 'bin')), '');
    const file = join(directory, 'bin', 'lark-cli');
    await writeFile(file, '#!/bin/sh\n', 'utf8');
    // A non-executable file is not an installation.
    assert.equal(findExecutable(join(directory, 'bin')), '');
    await chmod(file, 0o755);
    assert.equal(findExecutable(join(directory, 'bin')), file);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('an event stream resolves only after the readiness marker', async () => {
  const events = [];
  const { stream } = makeStream({ onEvent: (event) => events.push(event) });
  await stream.start();
  assert.equal(stream.live, true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(events.length, 1);
  assert.equal(events[0].message_id, 'om_1');
  await stream.stop();
});

test('an NDJSON line is parsed across chunk boundaries', async () => {
  const events = [];
  const harness = makeStream({ ready: false, onEvent: (event) => events.push(event) });
  const started = harness.stream.start();
  await new Promise((resolve) => setImmediate(resolve));
  // One JSON object arriving as three writes is the normal case for a pipe.
  harness.child.stderr.write('[event] ready event_key=im.message.receive_v1\n');
  await started;
  harness.child.stdout.write('{"message_id":"om_');
  harness.child.stdout.write('split","chat_id":"oc_1"}\n{"message_id":"om_2"}\n');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events.map((event) => event.message_id), ['om_split', 'om_2']);
  await harness.stream.stop();
});

test('a non-JSON line on stdout is a diagnostic, not an event', async () => {
  const events = [];
  const diagnostics = [];
  const harness = makeStream({
    ready: false,
    onEvent: (event) => events.push(event),
    onDiagnostic: (line) => diagnostics.push(line),
  });
  const started = harness.stream.start();
  await new Promise((resolve) => setImmediate(resolve));
  harness.child.stderr.write('[event] ready event_key=im.message.receive_v1\n');
  await started;
  harness.child.stdout.write('[event] reconnecting\n');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, []);
  assert.deepEqual(diagnostics, ['[event] reconnecting']);
  await harness.stream.stop();
});

test('an error envelope on stderr fails the start instead of waiting', async () => {
  const { spawn } = fakeSpawn(() => ({
    ready: false,
    stderr: [JSON.stringify({
      ok: false,
      error: {
        type: 'validation',
        subtype: 'failed_precondition',
        message: 'another event bus is already connected to this app',
      },
    })],
    neverReady: true,
  }));
  const stream = new EventStream({
    executable: '/fake/bin/lark-cli',
    eventKey: 'im.message.receive_v1',
    onEvent: () => {},
    spawn,
    readyTimeoutMs: 5_000,
  });
  await assert.rejects(() => stream.start(), /another event bus is already connected/);
});

test('a stream that never announces readiness gives up on its own deadline', async () => {
  const { spawn } = fakeSpawn(() => ({ ready: false, neverReady: true }));
  const stream = new EventStream({
    executable: '/fake/bin/lark-cli',
    eventKey: 'im.message.receive_v1',
    onEvent: () => {},
    spawn,
    readyTimeoutMs: 30,
  });
  await assert.rejects(() => stream.start(), /announced no readiness within 30 ms/);
});

test('stopping a stream closes stdin first, which is the CLI shutdown signal', async () => {
  const harness = makeStream();
  await harness.stream.start();
  await harness.stream.stop();
  // EOF on stdin is the documented graceful exit for an unbounded consume.
  assert.equal(harness.child.stdinClosed, true);
  assert.equal(harness.stream.live, false);
});

test('a stream that ends after readiness reports the gap', async () => {
  const exits = [];
  const harness = makeStream({ onExit: (error) => exits.push(error) });
  await harness.stream.start();
  harness.child.emit('close', 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(exits.length, 1);
  assert.match(exits[0].message, /ended unexpectedly/);
  assert.equal(exits[0].exitCode, 1);
});

/**
 * Build one stream over a scripted child.
 * The child only exists once `start()` spawns it, so it is read through a getter
 * rather than captured when the harness is built.
 *
 * @param {object} [plan] - overrides for the fake child script.
 * @returns {{ stream: EventStream, child: object }} the stream and its child.
 */
function makeStream(plan = {}) {
  const { spawn, children } = fakeSpawn(({ args }) => ({
    // A subscription holds the process open: emitting `close` here would look
    // like the stream ended the moment it started.
    hold: true,
    ready: plan.ready !== false,
    stdout: plan.ready === false || String(args.join(' ')).includes('card.action.trigger')
      ? []
      : [JSON.stringify({ message_id: 'om_1', chat_id: 'oc_1' })],
    ...plan,
  }));
  const stream = new EventStream({
    executable: '/fake/bin/lark-cli',
    eventKey: 'im.message.receive_v1',
    onEvent: plan.onEvent ?? (() => {}),
    onDiagnostic: plan.onDiagnostic,
    onExit: plan.onExit,
    spawn,
    readyTimeoutMs: 5_000,
  });
  return {
    stream,
    get child() {
      return children[children.length - 1];
    },
  };
}

test('a pretty-printed failure envelope on stderr is parsed as one document', async () => {
  // The CLI prints its envelope across many lines; reading it line by line
  // turned a precise rejection into a bare exit code.
  const pretty = JSON.stringify({
    ok: false,
    identity: 'bot',
    error: {
      type: 'validation',
      subtype: 'failed_precondition',
      message: 'another event bus is already connected to this app',
    },
  }, null, 2).split('\n');
  const { spawn } = fakeSpawn(() => ({ ready: false, stderr: pretty, neverReady: true }));
  const stream = new EventStream({
    executable: '/fake/bin/lark-cli',
    eventKey: 'im.message.receive_v1',
    onEvent: () => {},
    spawn,
    readyTimeoutMs: 5_000,
  });
  await assert.rejects(() => stream.start(), (error) => {
    assert.match(error.message, /another event bus is already connected/);
    assert.equal(error.subtype, 'failed_precondition');
    return true;
  });
});

