/**
 * Validation for hand-edited Feishu card 2.0 templates.
 *
 * A template is raw JSON a user edits in the Settings page, so the editor
 * validates the draft as it is typed instead of letting a broken card fail at
 * send time. The rules mirror what the plugin and Feishu actually enforce:
 * card 2.0 rejects unknown properties, `note` was removed, the section markers
 * are replaced with generated content, and a single card has hard size,
 * element-count and nesting ceilings.
 *
 * This module must run inside the browser bundle as well as in Node, so it
 * imports no Node built-ins and measures UTF-8 bytes with `TextEncoder`, which
 * both runtimes provide. The section names and placeholder names come from
 * `template.js` so the validator, the renderer and the docs cannot drift.
 *
 * @module dsh-feishu-agent/card/validate
 */

import { PLACEHOLDERS, SECTIONS } from './template.js';

/** element_id shape Feishu accepts on card 2.0 components. */
const ELEMENT_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,19}$/;

/** Sections whose element is replaced by generated markdown content. */
const MARKDOWN_SECTIONS = ['activity', 'ticket', 'progress', 'result'];

/**
 * Default ceilings, overridable through the `options` argument.
 *
 * `maxBytes` is Feishu's hard card ceiling, `warnBytes` is where the plugin
 * starts trimming the rendered card, and the others are card 2.0 limits the
 * Settings page warns about before Feishu does.
 */
const DEFAULT_LIMITS = Object.freeze({
  maxBytes: 30000,
  warnBytes: 28000,
  maxElements: 200,
  maxDepth: 5,
});

/**
 * One validation finding.
 *
 * @typedef {{ code: string, message: string, path?: string }} ValidationIssue
 */

/**
 * Facts collected while walking the template.
 *
 * @typedef {{
 *   bytes: number,
 *   elementCount: number,
 *   maxDepth: number,
 *   sections: string[],
 *   duplicateSections: string[],
 *   placeholders: string[],
 *   unknownPlaceholders: string[],
 * }} ValidationStats
 */

/**
 * The validator's complete result.
 *
 * @typedef {{ ok: boolean, errors: ValidationIssue[], warnings: ValidationIssue[], stats: ValidationStats }} ValidationReport
 */

/**
 * Limits a caller may tighten for a preview; every field defaults to the
 * platform rule documented in {@link DEFAULT_LIMITS}.
 *
 * @typedef {{ maxBytes?: number, warnBytes?: number, maxElements?: number, maxDepth?: number }} ValidationOptions
 */

/**
 * Validate a card template.
 *
 * Accepts either the JSON text from the editor or an already parsed object.
 * A JSON syntax error short-circuits to a single `json-syntax` error; anything
 * else keeps collecting findings so the editor can show every problem at once.
 * `ok` is false only when there are errors; warnings never fail a template.
 *
 * @param {string|object} input - template JSON text, or a parsed template.
 * @param {ValidationOptions} [options] - optional limit overrides.
 * @returns {ValidationReport} errors, warnings and the collected statistics.
 */
export function validateCardTemplate(input, options = {}) {
  const limits = resolveLimits(options);

  let template = input;
  if (typeof input === 'string') {
    try {
      template = JSON.parse(input);
    } catch (error) {
      return createReport([{ code: 'json-syntax', message: String(error?.message ?? error) }], [], emptyStats());
    }
  }

  if (!isPlainObject(template)) {
    return createReport(
      [{ code: 'not-object', message: '模板根节点必须是 JSON 对象（形如 { "schema": "2.0", ... }）' }],
      [],
      emptyStats(),
    );
  }

  const errors = [];
  const warnings = [];
  const stats = emptyStats();
  stats.bytes = serializedBytes(template);

  if (template.schema !== '2.0') {
    errors.push({
      code: 'schema',
      message:
        template.schema === undefined
          ? '缺少 schema：必须显式写成 "2.0"（飞书卡片 2.0；省略不会自动升级）'
          : `schema 必须是 "2.0"（当前是 ${describeValue(template.schema)}）；1.0 模板在卡片 2.0 下会被拒绝`,
      path: 'schema',
    });
  }

  const body = isPlainObject(template.body) ? template.body : null;
  const elements = body && Array.isArray(body.elements) ? body.elements : null;
  if (elements) {
    walkElements(elements, 1, 'body.elements', {
      errors,
      warnings,
      stats,
      seenElements: new WeakSet(),
      seenSections: new Map(),
      duplicateSections: new Set(),
    });
  } else {
    errors.push({
      code: 'body-elements',
      message: 'body.elements 必须是数组：卡片正文元素都放在 body.elements 里',
      path: 'body.elements',
    });
  }

  collectPlaceholderIssues(template, { warnings, stats });
  collectLimitIssues(stats, limits, { errors, warnings });

  return createReport(errors, warnings, stats);
}

/**
 * Walk the body element tree: check element shape, section markers, element
 * ids and the removed `note` component, and collect element/depth/section
 * statistics. Columns and nested `elements` arrays are traversed too.
 *
 * @param {unknown[]} list - elements or columns array.
 * @param {number} depth - nesting depth of items in `list` (body.elements is 1).
 * @param {string} path - JSON-ish path of `list`.
 * @param {object} state - accumulators shared by the recursive walk.
 * @returns {void}
 */
function walkElements(list, depth, path, state) {
  list.forEach((element, index) => {
    const elementPath = `${path}[${index}]`;

    if (!isPlainObject(element)) {
      state.errors.push({
        code: 'element-not-object',
        message: `元素必须是对象（当前是 ${describeValue(element)}）`,
        path: elementPath,
      });
      return;
    }
    // Direct-object callers may hand us shared references; never loop forever.
    if (state.seenElements.has(element)) return;
    state.seenElements.add(element);

    state.stats.elementCount += 1;
    if (depth > state.stats.maxDepth) state.stats.maxDepth = depth;

    if (element.tag === 'note') {
      state.errors.push({
        code: 'note-removed',
        message: 'note 组件在卡片 2.0 中已移除；页脚请改用 div + plain_text（text_size: "notation"）',
        path: `${elementPath}.tag`,
      });
    }

    checkElementId(element, elementPath, state.errors);

    if (typeof element.id === 'string' && SECTIONS.includes(element.id)) {
      recordSection(element, elementPath, state);
    }

    for (const key of ['elements', 'columns']) {
      const nested = element[key];
      if (Array.isArray(nested)) walkElements(nested, depth + 1, `${elementPath}.${key}`, state);
    }
  });
}

/**
 * Record one section marker: first occurrence feeds `stats.sections`, later
 * ones become duplicate warnings, and the content-replacing sections must sit
 * on a markdown element.
 *
 * @param {object} element - element carrying the section marker.
 * @param {string} elementPath - path of that element.
 * @param {object} state - accumulators shared by the recursive walk.
 * @returns {void}
 */
function recordSection(element, elementPath, state) {
  const name = element.id;
  const seen = state.seenSections.get(name) ?? 0;
  state.seenSections.set(name, seen + 1);

  if (seen === 0) {
    state.stats.sections.push(name);
  } else {
    if (!state.duplicateSections.has(name)) {
      state.duplicateSections.add(name);
      state.stats.duplicateSections.push(name);
    }
    state.warnings.push({
      code: 'duplicate-section',
      message: `区块 "${name}" 重复出现：插件会把每一处都替换成该区块内容，卡片会重复渲染`,
      path: `${elementPath}.id`,
    });
  }

  if (MARKDOWN_SECTIONS.includes(name) && element.tag !== 'markdown') {
    state.errors.push({
      code: 'section-tag',
      message: `区块 "${name}" 所在元素的 tag 必须是 "markdown"（当前是 ${describeValue(element.tag)}）：插件会覆盖该元素的 content，非 markdown 元素会被飞书拒绝`,
      path: `${elementPath}.id`,
    });
  }
}

/**
 * Check an authored `element_id` against the shape Feishu accepts. The helper
 * `id` field is not checked here: `renderTemplate` maps or drops it before the
 * card reaches Feishu.
 *
 * @param {object} element - element to inspect.
 * @param {string} elementPath - path of that element.
 * @param {ValidationIssue[]} errors - error sink.
 * @returns {void}
 */
function checkElementId(element, elementPath, errors) {
  if (!Object.prototype.hasOwnProperty.call(element, 'element_id')) return;
  const value = element.element_id;
  if (typeof value === 'string' && ELEMENT_ID_PATTERN.test(value)) return;
  errors.push({
    code: 'element-id',
    message: `element_id ${describeValue(value)} 不合法：必须以字母开头，只能包含字母、数字、下划线，且不超过 20 个字符`,
    path: `${elementPath}.element_id`,
  });
}

/**
 * Scan every string in the template for `{{name}}` placeholders: unknown names
 * render as an empty string, so they are warned about, not rejected.
 *
 * @param {object} template - parsed template.
 * @param {{ warnings: ValidationIssue[], stats: ValidationStats }} state - sinks.
 * @returns {void}
 */
function collectPlaceholderIssues(template, state) {
  const seen = new Set();
  visitStrings(template, '', new WeakSet(), (value, path) => {
    for (const match of value.matchAll(/\{\{(\w+)\}\}/g)) {
      const name = match[1];
      const known = PLACEHOLDERS.includes(name);
      if (!seen.has(name)) {
        seen.add(name);
        state.stats.placeholders.push(name);
        if (!known) state.stats.unknownPlaceholders.push(name);
      }
      if (!known) {
        state.warnings.push({
          code: 'unknown-placeholder',
          message: `未知占位符 {{${name}}} 在渲染时会被替换为空字符串；可用占位符：${PLACEHOLDERS.join('、')}`,
          path,
        });
      }
    }
  });
}

/**
 * Recursively visit every string value of a JSON value with its path.
 * Object keys are skipped: the renderer only substitutes values.
 *
 * @param {unknown} value - value to walk.
 * @param {string} path - path of `value`.
 * @param {WeakSet<object>} seen - objects already visited (guards shared references).
 * @param {(value: string, path: string) => void} visit - string sink.
 * @returns {void}
 */
function visitStrings(value, path, seen, visit) {
  if (typeof value === 'string') {
    visit(value, path);
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return;
    seen.add(value);
    value.forEach((item, index) => visitStrings(item, `${path}[${index}]`, seen, visit));
    return;
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) return;
    seen.add(value);
    for (const [key, inner] of Object.entries(value)) {
      visitStrings(inner, joinPath(path, key), seen, visit);
    }
  }
}

/**
 * Append size, element-count and nesting findings once the walk is complete.
 *
 * @param {ValidationStats} stats - collected statistics.
 * @param {{ maxBytes: number, warnBytes: number, maxElements: number, maxDepth: number }} limits - active limits.
 * @param {{ errors: ValidationIssue[], warnings: ValidationIssue[] }} state - sinks.
 * @returns {void}
 */
function collectLimitIssues(stats, limits, state) {
  if (stats.bytes > limits.warnBytes) {
    state.warnings.push({
      code: 'size-close',
      message: `模板序列化后 ${stats.bytes} 字节，超过 ${limits.warnBytes} 字节的告警线；插件渲染后会裁剪内容，建议精简`,
    });
  }
  if (stats.elementCount > limits.maxElements) {
    state.warnings.push({
      code: 'element-count',
      message: `元素/组件共 ${stats.elementCount} 个，超过 ${limits.maxElements} 个的上限，飞书可能拒绝渲染`,
    });
  }
  if (stats.maxDepth > limits.maxDepth) {
    state.warnings.push({
      code: 'depth',
      message: `元素嵌套 ${stats.maxDepth} 层，超过 ${limits.maxDepth} 层上限`,
    });
  }
  if (stats.bytes > limits.maxBytes) {
    state.errors.push({
      code: 'too-large',
      message: `模板序列化后 ${stats.bytes} 字节，超过飞书单卡 ${limits.maxBytes} 字节上限，会被拒绝发送`,
    });
  }
}

/**
 * Build the result object, deriving `ok` from the error list.
 *
 * @param {ValidationIssue[]} errors - error list.
 * @param {ValidationIssue[]} warnings - warning list.
 * @param {ValidationStats} stats - collected statistics.
 * @returns {ValidationReport} report.
 */
function createReport(errors, warnings, stats) {
  return { ok: errors.length === 0, errors, warnings, stats };
}

/**
 * Empty statistics, used before parsing or when the input is not a template.
 *
 * @returns {ValidationStats} zeroed statistics.
 */
function emptyStats() {
  return {
    bytes: 0,
    elementCount: 0,
    maxDepth: 0,
    sections: [],
    duplicateSections: [],
    placeholders: [],
    unknownPlaceholders: [],
  };
}

/**
 * Merge caller overrides onto {@link DEFAULT_LIMITS}. Unknown or non-numeric
 * values fall back to the platform default.
 *
 * @param {unknown} options - caller options.
 * @returns {{ maxBytes: number, warnBytes: number, maxElements: number, maxDepth: number }} active limits.
 */
function resolveLimits(options) {
  const source = isPlainObject(options) ? options : {};
  const pick = (key) => (Number.isFinite(source[key]) ? source[key] : DEFAULT_LIMITS[key]);
  return {
    maxBytes: pick('maxBytes'),
    warnBytes: pick('warnBytes'),
    maxElements: pick('maxElements'),
    maxDepth: pick('maxDepth'),
  };
}

/**
 * UTF-8 byte length of the template's serialized form, which is what Feishu
 * counts against its per-card ceiling.
 *
 * @param {object} template - parsed template.
 * @returns {number} byte length, or 0 when the value is not serializable.
 */
function serializedBytes(template) {
  let text;
  try {
    text = JSON.stringify(template);
  } catch {
    return 0;
  }
  if (typeof text !== 'string') return 0;
  return new TextEncoder().encode(text).length;
}

/**
 * Whether a value is a plain JSON object (not null, not an array).
 *
 * @param {unknown} value - value to test.
 * @returns {boolean} true for objects.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Render a value for a Chinese diagnostic message.
 *
 * @param {unknown} value - offending value.
 * @returns {string} short human-readable description.
 */
function describeValue(value) {
  if (typeof value === 'string') return `"${value}"`;
  if (value === undefined) return '缺失';
  if (value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (Array.isArray(value)) return '数组';
  if (typeof value === 'object') return '对象';
  return `(${typeof value})`;
}

/**
 * Join a JSON path segment, using dots for identifier-like keys.
 *
 * @param {string} path - parent path.
 * @param {string} key - object key.
 * @returns {string} child path.
 */
function joinPath(path, key) {
  if (path === '') return key;
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

export default validateCardTemplate;
