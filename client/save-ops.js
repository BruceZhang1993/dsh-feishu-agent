/**
 * Build the settings write set from the page's edit draft.
 *
 * The draft holds two kinds of entry:
 *  - real configuration paths, keyed `section.field` (nested paths join with
 *    the same dot and are split back here);
 *  - UI-only bookkeeping (`secret`, `clearSecret`) that never leaves the page.
 *
 * Sending a UI-only key as a path is not harmless: the Host validates every
 * path against the volatile projection of the Config schema and refuses the
 * whole batch with `Config field "<path>" is not volatile`. That is exactly
 * what made "fill in App ID and secret, then save" fail.
 *
 * @module dsh-feishu-agent/client/save-ops
 */

/** Draft keys that are page state, never configuration. */
const UI_ONLY_KEYS = new Set(['secret', 'clearSecret']);

/** Path of the app secret inside the plugin's Config. */
const SECRET_PATH = ['connection', 'appSecret'];

/**
 * Convert one draft into ordered settings path operations.
 *
 * @param {Record<string, unknown>} draft - buffered edits keyed by config path.
 * @param {string} secretInput - a secret typed into the page, or ''.
 * @returns {Array<{ op: 'set', path: string[], value: unknown }>} the write set.
 */
export function buildSaveOps(draft, secretInput = '') {
  /** @type {Array<{ op: 'set', path: string[], value: unknown }>} */
  const ops = [];
  for (const [key, value] of Object.entries(draft ?? {})) {
    if (UI_ONLY_KEYS.has(key)) continue;
    const path = String(key).split('.').filter((part) => part.length > 0);
    if (path.length === 0) continue;
    // `undefined` is not JSON and the Host rejects it; an explicit clear is an
    // `unset`, which this page does not need because every field has a default.
    if (value === undefined) continue;
    ops.push({ op: 'set', path, value });
  }
  if (typeof secretInput === 'string' && secretInput.length > 0) {
    ops.push({ op: 'set', path: [...SECRET_PATH], value: secretInput });
  }
  if (draft?.clearSecret === true) {
    ops.push({ op: 'set', path: [...SECRET_PATH], value: '' });
  }
  return ops;
}

export default buildSaveOps;
