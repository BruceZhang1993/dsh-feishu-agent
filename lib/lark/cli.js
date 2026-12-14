/**
 * Locating and running the official Feishu CLI (`lark-cli`).
 *
 * The connection used to be owned by this plugin: it held the app credentials
 * and opened an SDK WebSocket. It no longer does. `@deepseek-ai/dsh-feishu`
 * ships `lark-cli`, keeps the account, and tells the model where the executable
 * is; this plugin drives the same executable for everything it needs:
 *
 *   inbound   `lark-cli event consume <EventKey>` — one NDJSON line per event
 *   outbound  `lark-cli api <METHOD> <PATH>`     — any open-platform endpoint
 *
 * That is a deliberate trade. A child process per API call costs a few hundred
 * milliseconds more than an in-process SDK call, and in exchange the plugin holds
 * no credential at all, cannot drift from the CLI's app binding, and cannot open a
 * second long connection on the same app (Feishu allows one).
 *
 * @module dsh-feishu-agent/lark/cli
 */

import { spawn } from 'node:child_process';
import { accessSync, constants, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';

/** Program name the CLI is installed under. */
export const PROGRAM = 'lark-cli';

/** Wall-clock budget for one one-shot CLI call (an API round trip plus startup). */
export const CALL_TIMEOUT_MS = 30_000;

/** Beyond this, a request body goes through a temporary file instead of argv. */
const INLINE_BODY_LIMIT = 6_000;

/**
 * One failed CLI call.
 *
 * `code`/`subtype` come from the CLI's own JSON error envelope (`{"ok":false,
 * "error":{...}}`), which it writes on stdout for API failures and on stderr for
 * validation and auth failures. Callers branch on those instead of message text.
 */
export class LarkCliError extends Error {
  /**
   * @param {string} message - human-readable reason.
   * @param {object} [details] - failure facts.
   * @param {string} [details.command] - the CLI subcommand that failed.
   * @param {number|null} [details.exitCode] - observed exit code.
   * @param {number|null} [details.code] - Feishu business code, when the envelope had one.
   * @param {string} [details.subtype] - envelope subtype (e.g. `missing_scope`).
   * @param {string} [details.logId] - Feishu log id, for support.
   * @param {string[]} [details.missingScopes] - scopes the call needed and the app lacks.
   * @param {string} [details.consoleUrl] - developer-console deep link the CLI offered.
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'LarkCliError';
    this.command = details.command ?? '';
    this.exitCode = details.exitCode ?? null;
    this.code = details.code ?? null;
    this.subtype = details.subtype ?? '';
    this.logId = details.logId ?? '';
    this.missingScopes = Array.isArray(details.missingScopes) ? details.missingScopes : [];
    this.consoleUrl = details.consoleUrl ?? '';
  }
}

/**
 * Whether a path is an executable file.
 * @param {string} path - candidate path.
 * @returns {boolean} whether it can be executed.
 */
function executableAt(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Candidate locations for `lark-cli`, best first.
 *
 * A bare `lark-cli` on PATH may resolve to an installation other than the one
 * the profile's connector manages, which is exactly the confusion the official
 * connector's runtime-context entry warns the model about; the explicit
 * `binDir` override exists so a deployment can pin the same file.
 *
 * A configured `binDir` is authoritative and yields no other candidate: the
 * official connector fails to load when its `binDir` holds no executable, and a
 * silent fallback here would run a *different* installation than the one the
 * account was linked against — which looks like "the bot answers as the wrong
 * app" rather than like a configuration mistake.
 *
 * @param {string} [binDir] - configured directory holding the executable.
 * @returns {string[]} absolute candidate paths.
 */
export function cliCandidates(binDir) {
  const candidates = [];
  if (typeof binDir === 'string' && binDir.trim() !== '') {
    const value = binDir.trim();
    // The field is documented as a directory, but a path that already names the
    // executable is accepted rather than turned into `<path>/lark-cli`.
    if (value.endsWith('/' + PROGRAM) || value === PROGRAM) return [value];
    return [isAbsolute(value) ? join(value, PROGRAM) : value];
  }
  for (const directory of String(process.env.PATH ?? '').split(delimiter)) {
    if (directory !== '') candidates.push(join(directory, PROGRAM));
  }
  // The profile installs `@larksuite/cli` next to the plugin; a Host started
  // without that directory on PATH would otherwise never find it.
  const profileRoot = process.env.DSH_PROFILE_DIR ?? '';
  if (profileRoot !== '') candidates.push(join(profileRoot, 'node_modules', '@larksuite', 'cli', 'bin', PROGRAM));
  candidates.push(join(homedir(), '.bun', 'bin', PROGRAM));
  candidates.push(join(homedir(), '.local', 'bin', PROGRAM));
  return candidates;
}

/**
 * Resolve the executable this plugin will run.
 * @param {string} [binDir] - configured directory override.
 * @returns {string} the executable path, or '' when nothing was found.
 */
export function findExecutable(binDir) {
  for (const candidate of cliCandidates(binDir)) {
    if (executableAt(candidate)) return candidate;
  }
  return '';
}

/**
 * Decode the JSON envelope a CLI command printed.
 *
 * Every command prints one JSON document; a failing command prints it too, so a
 * missing document is a real anomaly and not just "the call failed".
 *
 * @param {string} text - captured output.
 * @returns {object|null} the parsed envelope, or null.
 */
function parseEnvelope(text) {
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Build a {@link LarkCliError} from one CLI envelope.
 * @param {object|null} envelope - parsed CLI output.
 * @param {{ command: string, exitCode: number|null, fallback: string }} facts - call facts.
 * @returns {LarkCliError} the error.
 */
function envelopeError(envelope, { command, exitCode, fallback }) {
  const error = envelope?.error ?? {};
  const message = String(error.message ?? envelope?.message ?? '').trim() || fallback;
  return new LarkCliError(message, {
    command,
    exitCode,
    code: Number.isFinite(Number(error.code)) ? Number(error.code) : null,
    subtype: String(error.subtype ?? error.type ?? ''),
    logId: String(error.log_id ?? ''),
    missingScopes: error.missing_scopes,
    consoleUrl: String(error.console_url ?? ''),
  });
}

/**
 * The CLI runner.
 *
 * Holds nothing but the executable and a log sink: every call is a fresh process,
 * so a crashed CLI never leaves the bridge with a broken pipe. `spawn` is
 * injectable so tests can pin argv and output without a real CLI.
 */
export class LarkCliRunner {
  /**
   * @param {object} options - runner settings.
   * @param {string} options.executable - absolute path of `lark-cli`.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} [options.log] - logger.
   * @param {typeof spawn} [options.spawn] - process factory (tests).
   * @param {number} [options.timeoutMs] - per-call deadline.
   */
  constructor({ executable, log, spawn: spawnImpl, timeoutMs = CALL_TIMEOUT_MS }) {
    this.executable = executable;
    this.log = log ?? (() => {});
    this.spawn = spawnImpl ?? spawn;
    this.timeoutMs = timeoutMs;
  }

  /**
   * Run one CLI command and return its JSON envelope.
   *
   * @param {string[]} args - arguments after the executable.
   * @param {{ command?: string, timeoutMs?: number, input?: string }} [options] - call controls.
   * @returns {Promise<object>} the envelope's `data` (or the whole envelope when it has none).
   * @throws {LarkCliError} when the CLI could not run, timed out, or reported `ok: false`.
   */
  async run(args, { command, timeoutMs = this.timeoutMs, input, cwd } = {}) {
    const label = command ?? args.slice(0, 2).join(' ');
    const result = await this.spawnOnce(args, { timeoutMs, input, label, cwd });
    const stdoutEnvelope = parseEnvelope(result.stdout);
    const stderrEnvelope = parseEnvelope(result.stderr);
    const envelope = stdoutEnvelope ?? stderrEnvelope;
    if (envelope && envelope.ok === false) {
      throw envelopeError(envelope, { command: label, exitCode: result.exitCode, fallback: `${label} failed` });
    }
    if (result.exitCode !== 0) {
      throw envelopeError(stderrEnvelope ?? stdoutEnvelope, {
        command: label,
        exitCode: result.exitCode,
        fallback: `${label} exited with code ${result.exitCode}`,
      });
    }
    if (envelope === null) {
      throw new LarkCliError(`${label} printed no JSON`, { command: label, exitCode: result.exitCode });
    }
    return envelope.data ?? envelope;
  }

  /**
   * Spawn one process and collect its output.
   * @param {string[]} args - arguments.
   * @param {{ timeoutMs: number, input?: string, label: string, cwd?: string }} options - call facts.
   * @returns {Promise<{ stdout: string, stderr: string, exitCode: number|null }>} the outcome.
   */
  spawnOnce(args, { timeoutMs, input, label, cwd }) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const stdout = [];
      const stderr = [];
      let child;
      try {
        child = this.spawn(this.executable, args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          // Only a binary download cares: the CLI resolves `-o` relative paths
          // inside its allowed roots, and the caller names the directory.
          ...(cwd === undefined ? {} : { cwd }),
        });
      } catch (error) {
        reject(new LarkCliError(`cannot start ${PROGRAM}: ${error?.message ?? error}`, { command: label }));
        return;
      }
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill?.('SIGKILL');
        reject(new LarkCliError(`${label} did not finish within ${timeoutMs} ms`, { command: label, exitCode: null }));
      }, timeoutMs);
      // Deliberately not unref'd: this timer is the only thing that can settle
      // a call whose child never exits, so it must keep the loop alive until it
      // fires. Unref'ing it made the promise dangle in a Host with no other
      // pending work.
      const finish = (value, error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(value);
      };
      child.on?.('error', (error) => {
        finish(null, new LarkCliError(`cannot start ${PROGRAM}: ${error?.message ?? error}`, { command: label }));
      });
      child.stdout?.on?.('data', (chunk) => stdout.push(chunk));
      child.stderr?.on?.('data', (chunk) => stderr.push(chunk));
      child.on?.('close', (exitCode) => {
        finish({
          stdout: Buffer.concat(stdout).toString('utf8'),
          stderr: Buffer.concat(stderr).toString('utf8'),
          exitCode: typeof exitCode === 'number' ? exitCode : null,
        });
      });
      if (input !== undefined) child.stdin?.end?.(input);
      else child.stdin?.end?.();
    });
  }

  /**
   * Call one open-platform endpoint.
   *
   * Large request bodies travel through a temporary file (`--data @file`): the
   * CLI rejects `-` there, and a card document can easily exceed a comfortable
   * command line.
   *
   * @param {string} method - HTTP method.
   * @param {string} path - open-platform path, e.g. `/open-apis/im/v1/messages`.
   * @param {{ as?: 'bot'|'user', params?: object, data?: object, output?: string, cwd?: string, timeoutMs?: number }} [options] - request parts.
   * @returns {Promise<object>} the endpoint's `data`.
   */
  async api(method, path, options = {}) {
    const args = ['api', String(method).toUpperCase(), path, '--as', options.as ?? 'bot'];
    if (options.params && Object.keys(options.params).length > 0) {
      args.push('--params', JSON.stringify(options.params));
    }
    let temp = null;
    try {
      if (options.data !== undefined) {
        const body = JSON.stringify(options.data);
        if (body.length <= INLINE_BODY_LIMIT) {
          args.push('--data', body);
        } else {
          temp = writeTemp(body);
          args.push('--data', `@${temp.path}`);
        }
      }
      if (options.output !== undefined) args.push('-o', options.output);
      return await this.run(args, {
        command: `${String(method).toUpperCase()} ${path}`,
        timeoutMs: options.timeoutMs ?? this.timeoutMs,
        cwd: options.cwd,
      });
    } finally {
      temp?.cleanup();
    }
  }
}

/**
 * Write one body to a private temporary file.
 *
 * The file is created inside a fresh 0700 directory so the document is not
 * world-readable while it exists, and it is removed as soon as the call returns.
 *
 * @param {string} body - JSON text.
 * @returns {{ path: string, cleanup: () => void }} the file and its remover.
 */
function writeTemp(body) {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-feishu-body-'));
  const path = join(directory, 'body.json');
  writeFileSync(path, body, { mode: 0o600 });
  return {
    path,
    cleanup: () => {
      try {
        rmSync(directory, { recursive: true, force: true });
      } catch {
        /* a leftover temp file must not fail the call that created it */
      }
    },
  };
}

export default LarkCliRunner;
