/**
 * Build the settings write set from the page's edit draft.
 *
 * The draft holds real configuration paths only, keyed `section.field` (nested
 * paths join with the same dot and are split back here). It used to also carry
 * `secret` / `clearSecret` bookkeeping for the app secret the page collected;
 * this plugin no longer holds a credential — the Feishu connector's `lark-cli`
 * does — so no draft key is page state any more.
 *
 * Sending a UI-only key as a path is not harmless: the Host validates every
 * path against the volatile projection of the Config schema and refuses the
 * whole batch with `Config field "<path>" is not volatile`. Keys the schema does
 * not know are therefore dropped here instead of failing a save.
 *
 * @module dsh-feishu-agent/client/save-ops
 */

/**
 * Draft keys that are page state, never configuration.
 *
 * Empty on purpose: keeping the set (and the filter that reads it) means a
 * future page-local field is added in one place rather than by remembering to
 * strip it at every call site.
 */
const UI_ONLY_KEYS = new Set(['secret', 'clearSecret']);

/**
 * Convert one draft into ordered settings path operations.
 *
 * @param {Record<string, unknown>} draft - buffered edits keyed by config path.
 * @returns {Array<{ op: 'set', path: string[], value: unknown }>} the write set.
 */
export function buildSaveOps(draft) {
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
  return ops;
}

export default buildSaveOps;
