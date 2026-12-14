/**
 * The inbound event stream, taken from `lark-cli event consume`.
 *
 * Feishu delivers events over one long connection per app, and that connection
 * now belongs to the CLI. `event consume` starts (or attaches to) the CLI's
 * local event bus, subscribes to one EventKey and streams each event as one
 * NDJSON line on stdout. This module runs one such process per EventKey and
 * turns its lines into callbacks.
 *
 * The contract the CLI documents, and this module depends on:
 *
 *  - readiness is announced on **stderr** as `[event] ready event_key=<key>`;
 *    events only start arriving afterwards, so nothing is missed by reading
 *    stdout a moment late;
 *  - stdin EOF is a shutdown signal for an unbounded run, so the child's stdin
 *    is held open for the life of the stream instead of being closed;
 *  - exit codes are meaningful: 2 validation, 3 auth, 4/5 network, 0 for a
 *    bounded run ending normally;
 *  - only one bus may consume an app at a time, so a second consumer fails with
 *    a validation error naming the existing connection.
 *
 * @module dsh-feishu-agent/lark/events
 */

import { spawn } from 'node:child_process';

import { LarkCliError, PROGRAM } from './cli.js';

/** How long a stream may take to announce readiness before it is reported as failed. */
export const READY_TIMEOUT_MS = 45_000;

/** How long a terminated stream gets to exit before it is killed. */
const STOP_GRACE_MS = 5_000;

/**
 * One subscribing stream (one EventKey).
 *
 * Owns exactly one child process. `start` resolves once the CLI reported ready,
 * so a caller can treat a resolved stream as "subscribed and delivering";
 * `stop` closes stdin (the CLI's own shutdown signal), then escalates to
 * SIGTERM and finally SIGKILL so a wedged child cannot outlive the plugin.
 */
export class EventStream {
  /**
   * @param {object} options - stream settings.
   * @param {string} options.executable - absolute path of `lark-cli`.
   * @param {string} options.eventKey - the EventKey to consume, e.g. `im.message.receive_v1`.
   * @param {'bot'|'user'} [options.as] - identity the CLI subscribes as.
   * @param {(event: object) => void} options.onEvent - called with each decoded event.
   * @param {(line: string) => void} [options.onDiagnostic] - stderr lines, verbatim.
   * @param {(error: Error) => void} [options.onExit] - called when the stream ends unexpectedly.
   * @param {(level: string, message: string, ...rest: unknown[]) => void} [options.log] - logger.
   * @param {typeof spawn} [options.spawn] - process factory (tests).
   * @param {number} [options.readyTimeoutMs] - readiness budget.
   */
  constructor({ executable, eventKey, as = 'bot', onEvent, onDiagnostic, onExit, log, spawn: spawnImpl, readyTimeoutMs = READY_TIMEOUT_MS }) {
    this.executable = executable;
    this.eventKey = eventKey;
    this.as = as;
    this.onEvent = onEvent;
    this.onDiagnostic = onDiagnostic;
    this.onExit = onExit;
    this.log = log ?? (() => {});
    this.spawn = spawnImpl ?? spawn;
    this.readyTimeoutMs = readyTimeoutMs;
    /** @type {import('node:child_process').ChildProcess|null} */
    this.child = null;
    this.stopping = false;
    this.ready = false;
    /** Bytes of an unfinished line, kept across chunk boundaries. */
    this.partial = '';
    this.stderrPartial = '';
    /** Stderr lines of a failure envelope that is still being printed. */
    this.envelope = '';
    /** Brace depth of {@link envelope}, so a pretty-printed one is parsed whole. */
    this.envelopeDepth = 0;
  }

  /**
   * Start the stream and wait until the CLI announces readiness.
   *
   * @param {{ signal?: AbortSignal }} [options] - optional cancellation.
   * @returns {Promise<void>} resolves once events can arrive.
   * @throws {LarkCliError} when readiness fails or the process exits first.
   */
  async start({ signal } = {}) {
    if (this.child) return;
    const args = ['event', 'consume', this.eventKey, '--as', this.as];
    const child = this.spawn(this.executable, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;

    await new Promise((resolve, reject) => {
      let settled = false;
      const settle = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener?.('abort', onAbort);
        if (error) reject(error);
        else resolve();
      };
      const onAbort = () => settle(new LarkCliError('event stream cancelled before it was ready', { command: `event consume ${this.eventKey}` }));
      signal?.addEventListener?.('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        const error = new LarkCliError(
          `${PROGRAM} event consume ${this.eventKey} announced no readiness within ${this.readyTimeoutMs} ms`,
          { command: `event consume ${this.eventKey}` },
        );
        this.log('error', `feishu-agent: ${error.message}`);
        this.terminate();
        settle(error);
      }, this.readyTimeoutMs);
      // Not unref'd: this deadline is the only thing that can settle a start
      // whose child never announces readiness, so it has to keep the loop alive
      // until it fires. A Host with no other pending work would otherwise leave
      // the subscription's promise dangling.

      child.on?.('error', (error) => {
        settle(new LarkCliError(`cannot start ${PROGRAM}: ${error?.message ?? error}`, { command: `event consume ${this.eventKey}` }));
      });

      child.stdout?.on?.('data', (chunk) => {
        this.consumeStdout(chunk, settle);
      });
      child.stderr?.on?.('data', (chunk) => {
        this.consumeStderr(chunk, settle);
      });

      child.on?.('close', (exitCode) => {
        this.child = null;
        this.ready = false;
        const code = typeof exitCode === 'number' ? exitCode : null;
        if (!settled) {
          // Exiting before readiness is a startup failure, not a runtime one.
          settle(new LarkCliError(
            `${PROGRAM} event consume ${this.eventKey} exited before it was ready (code ${code})`,
            { command: `event consume ${this.eventKey}`, exitCode: code },
          ));
          return;
        }
        if (this.stopping) return;
        this.log('warn', `feishu-agent: ${this.eventKey} stream ended (code ${code})`);
        this.onExit?.(new LarkCliError(
          `${PROGRAM} event consume ${this.eventKey} ended unexpectedly (code ${code})`,
          { command: `event consume ${this.eventKey}`, exitCode: code },
        ));
      });
    });
    // stdin stays open on purpose: the CLI treats EOF as "shut down", so the
    // pipe is what keeps an unbounded consume alive.
  }

  /**
   * Split one stdout chunk into complete NDJSON lines and dispatch each.
   * @param {Buffer|string} chunk - raw bytes.
   * @param {(error?: Error) => void} settle - readiness settler.
   * @returns {void}
   */
  consumeStdout(chunk, settle) {
    this.partial += chunk.toString('utf8');
    const lines = this.partial.split('\n');
    this.partial = lines.pop() ?? '';
    for (const line of lines) {
      const text = line.trim().replace(/\r$/, '');
      if (text === '') continue;
      let event;
      try {
        event = JSON.parse(text);
      } catch {
        // A non-JSON line is the CLI's own diagnostic, not an event.
        this.onDiagnostic?.(text);
        continue;
      }
      this.onEvent(event);
    }
    void settle;
  }

  /**
   * Read stderr for the readiness marker and any failure envelope.
   * @param {Buffer|string} chunk - raw bytes.
   * @param {(error?: Error) => void} settle - readiness settler.
   * @returns {void}
   */
  consumeStderr(chunk, settle) {
    this.stderrPartial += chunk.toString('utf8');
    const lines = this.stderrPartial.split('\n');
    this.stderrPartial = lines.pop() ?? '';
    for (const line of lines) {
      this.consumeStderrLine(line.trim().replace(/\r$/, ''), settle);
    }
  }

  /**
   * Handle one complete stderr line.
   *
   * Two kinds of line matter: the readiness marker, and the failure envelope.
   * The envelope is **pretty-printed** by the CLI, so it arrives as many lines
   * and cannot be parsed line by line — it is accumulated here by brace depth and
   * parsed once it closes. Missing that is what turned a precise rejection
   * ("another event bus is already connected…") into a bare exit code.
   *
   * @param {string} text - one trimmed line.
   * @param {(error?: Error) => void} settle - readiness settler.
   * @returns {void}
   */
  consumeStderrLine(text, settle) {
    if (text === '') return;
    if (this.envelope === '') {
      if (text.startsWith('[event] ready')) {
        this.ready = true;
        settle();
        return;
      }
      if (text.startsWith('{')) {
        this.envelope = text;
        this.envelopeDepth = depthDelta(text);
        if (this.envelopeDepth <= 0) this.finishEnvelope(settle);
        return;
      }
      this.onDiagnostic?.(text);
      return;
    }
    // Inside an envelope: keep accumulating until the braces balance.
    this.envelope += '\n' + text;
    this.envelopeDepth += depthDelta(text);
    if (this.envelopeDepth <= 0) this.finishEnvelope(settle);
  }

  /**
   * Parse the accumulated envelope and report it.
   * @param {(error?: Error) => void} settle - readiness settler.
   * @returns {void}
   */
  finishEnvelope(settle) {
    const raw = this.envelope;
    this.envelope = '';
    this.envelopeDepth = 0;
    let envelope;
    try {
      envelope = JSON.parse(raw);
    } catch {
      this.onDiagnostic?.(raw);
      return;
    }
    if (envelope?.ok !== false) return;
    const error = envelope.error ?? {};
    settle(new LarkCliError(
      String(error.message ?? 'the CLI rejected the subscription'),
      {
        command: `event consume ${this.eventKey}`,
        code: Number.isFinite(Number(error.code)) ? Number(error.code) : null,
        subtype: String(error.subtype ?? error.type ?? ''),
      },
    ));
  }

  /**
   * Whether the stream is currently subscribed and delivering.
   * @returns {boolean} ready state.
   */
  get live() {
    return this.ready && this.child !== null;
  }

  /**
   * Close the stream gracefully: stdin EOF first, then signals.
   * @returns {Promise<void>} settles once the child is gone or the grace ran out.
   */
  async stop() {
    const child = this.child;
    this.stopping = true;
    this.ready = false;
    if (!child) return;
    const exited = new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          child.kill?.('SIGKILL');
        } catch {
          /* already gone */
        }
        resolve();
      }, STOP_GRACE_MS);
      // Not unref'd for the same reason: `stop` awaits this, and an unref'd
      // timer would let the loop drain before the escalation fired.
      child.on?.('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    try {
      child.stdin?.end?.();
      // The documented graceful path: stdin EOF. SIGTERM is the fallback for a
      // CLI that is not reading its stdin (for example while resubscribing).
      const term = setTimeout(() => {
        try {
          child.kill?.('SIGTERM');
        } catch {
          /* already gone */
        }
      }, 1_000);
    } catch {
      /* stdin already closed */
    }
    await exited;
    this.child = null;
  }

  /**
   * Kill the child immediately, for a watchdog that cannot wait.
   * @returns {void}
   */
  terminate() {
    this.stopping = true;
    this.ready = false;
    try {
      this.child?.kill?.('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

/**
 * Count the braces one line opens, outside of string literals.
 *
 * The CLI pretty-prints its envelope, so the only reliable way to know when it
 * is complete is to count structure. Braces inside strings (a message quoting
 * one) must not count, which is why quotes are tracked.
 *
 * @param {string} line - one line of JSON text.
 * @returns {number} net depth change.
 */
function depthDelta(line) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const character of line) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\') {
      if (inString) escaped = true;
      continue;
    }
    if (character === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (character === '{' || character === '[') depth += 1;
    else if (character === '}' || character === ']') depth -= 1;
  }
  return depth;
}

export default EventStream;
