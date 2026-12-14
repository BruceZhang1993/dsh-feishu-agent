/**
 * A fake `lark-cli` for tests.
 *
 * The bridge talks to Feishu exclusively through child processes now, so a test
 * double has to sit at that boundary: it records the argv of every call and
 * answers from a table of routes. That keeps the tests honest about what the
 * real CLI is asked for, which is the only thing this plugin still controls.
 *
 * Two entry points:
 *  - {@link fakeRunner} substitutes the runner, for code that only calls the CLI;
 *  - {@link fakeSpawn} substitutes the process factory, for the event stream and
 *    for code that must see the real runner's argv parsing.
 *
 * @module dsh-feishu-agent/test/helpers/fake-cli
 */

import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

import { LarkCliRunner } from '../../lib/lark/cli.js';

/**
 * A runner whose `run`/`api` answer from a route table.
 *
 * Each route may be a value, a function of the call, or an Error to throw. The
 * default route answers an empty object, which is enough for calls whose result
 * the caller does not inspect.
 *
 * @param {{ routes?: Record<string, any>, default?: any }} [options] - table setup.
 * @returns {{ runner: object, calls: object[] }} the runner and its call log.
 */
export function fakeRunner({ routes = {}, ...rest } = {}) {
  const calls = [];
  const runner = {
    executable: '/fake/bin/lark-cli',
    /**
     * Answer one `run` call.
     * @param {string[]} args - argv after the executable.
     * @param {object} options - call options.
     * @returns {Promise<any>} the answer.
     */
    async run(args, options = {}) {
      calls.push({ kind: 'run', args, options });
      return answer(routes, args.join(' '), args, options, rest);
    },
    /**
     * Answer one `api` call.
     * @param {string} method - HTTP method.
     * @param {string} path - endpoint path.
     * @param {object} options - request parts.
     * @returns {Promise<any>} the answer.
     */
    async api(method, path, options = {}) {
      calls.push({ kind: 'api', method, path, options });
      return answer(routes, `${method} ${path}`, [method, path], options, rest);
    },
  };
  return { runner, calls };
}

/**
 * Resolve one answer from the route table.
 * @param {Record<string, any>} routes - table.
 * @param {string} key - the call signature.
 * @param {unknown[]} args - the call arguments, for function routes.
 * @param {object} options - the call options.
 * @param {object} rest - extra defaults.
 * @returns {any} the answer.
 */
function answer(routes, key, args, options, rest) {
  let entry = routes[key];
  if (entry === undefined) {
    // A path with varying ids is matched by prefix, longest first, so a test can
    // pin `GET /open-apis/im/v1/messages` without enumerating message ids.
    const prefix = Object.keys(routes)
      .filter((candidate) => key.startsWith(candidate))
      .sort((left, right) => right.length - left.length)[0];
    if (prefix !== undefined) entry = routes[prefix];
  }
  if (entry === undefined) entry = rest.default;
  if (entry === undefined) return {};
  if (entry instanceof Error) throw entry;
  if (typeof entry === 'function') return entry(...args, options);
  return entry;
}

/**
 * A spawn factory that emits scripted stdout/stderr for each invocation.
 *
 * The returned child is a real `EventEmitter` with real streams, so the code
 * under test parses actual chunks the way it would parse a live process.
 *
 * @param {(call: { args: string[], index: number }) => { stdout?: string[], stderr?: string[], exitCode?: number, ready?: boolean, neverReady?: boolean }} script - per-call script.
 * @returns {{ spawn: Function, calls: object[], children: object[] }} the factory and its log.
 */
export function fakeSpawn(script) {
  const calls = [];
  const children = [];
  const spawn = (executable, args, options) => {
    const index = calls.length;
    calls.push({ executable, args, options });
    const plan = script({ args, index }) ?? {};
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    // The stream is what keeps an unbounded consume alive, so a test wants to
    // know whether it was closed rather than merely written to.
    const originalEnd = child.stdin.end;
    child.stdin.end = (...args) => {
      child.stdinClosed = true;
      return originalEnd.apply(child.stdin, args);
    };
    child.kill = (signal) => {
      child.killedWith = signal;
      if (plan.exitsOnKill !== false) setImmediate(() => child.emit('close', plan.exitCode ?? 0));
      return true;
    };
    children.push(child);
    setImmediate(() => {
      if (plan.stderr) for (const line of plan.stderr) child.stderr.write(line + '\n');
      if (plan.ready !== false && !plan.neverReady) {
        child.stderr.write('[event] ready event_key=' + String(args[2] ?? '') + '\n');
      }
      if (plan.stdout) for (const line of plan.stdout) child.stdout.write(line + '\n');
      // A one-shot command exits; a subscription holds the process open, which
      // is what `hold: true` asks for.
      if (plan.hold !== true && plan.neverReady !== true) child.emit('close', plan.exitCode ?? 0);
    });
    return child;
  };
  return { spawn, calls, children };
}

/**
 * A runner wired to a spawn factory, so argv parsing is exercised too.
 * @param {(call: object) => object} script - per-call script.
 * @returns {{ runner: object, calls: object[] }} the runner and the spawn log.
 */
export function runnerOverSpawn(script) {
  const { spawn, calls } = fakeSpawn(script);
  const runner = new LarkCliRunner({ executable: '/fake/bin/lark-cli', spawn });
  return { runner, calls };
}

export default fakeRunner;
