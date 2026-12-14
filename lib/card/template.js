/**
 * Card template resolution and rendering.
 *
 * A template is an ordinary Feishu card JSON 2.0 document plus two extension
 * points, so a user can hand-edit one file rather than learn a DSL:
 *
 *  1. `{{name}}` placeholders inside any string value are substituted with the
 *     render model (status, title, subtitle, footer, …). Unknown placeholders
 *     render as an empty string.
 *  2. An element carrying `"id": "<section>"` is replaced by the elements the
 *     renderer produces for that section, or removed when the section renders
 *     empty. Recognized sections: `activity`, `ticket`, `progress`, `thinking`,
 *     `tools`, `result`, `footer`.
 *
 * Everything else passes through untouched, so arbitrary decoration, columns
 * and buttons in a custom template survive.
 *
 * @module dsh-feishu-agent/card/template
 */

/** Sections a template may place, in the order the default template uses. */
export const SECTIONS = ['activity', 'ticket', 'progress', 'thinking', 'tools', 'result', 'footer'];

/** Placeholder names the renderer understands. */
export const PLACEHOLDERS = [
  'title', 'status', 'statusIcon', 'subtitle', 'template',
  'model', 'workspace', 'sessionShort', 'elapsed',
  'footer', 'result', 'progress', 'ticket',
];

/**
 * The default template, tuned for ticket triage: the running turn's current
 * operation line, a ticket header that collapses to nothing when the request
 * carries no ticket fields, two collapsed detail panels, the conclusion, and a
 * grey footer.
 *
 * The footer uses the documented 2.0 replacement for the removed `note`
 * component (`div` + `plain_text` + `text_size: "notation"`), because 2.0
 * rejects unknown properties rather than ignoring them.
 *
 * @returns {object} a fresh card document.
 */
export function defaultTemplate() {
  return {
    schema: '2.0',
    config: {
      update_multi: true,
      streaming_mode: false,
      // Fill the message column: a triage conclusion is a paragraph, and the
      // default width wraps it into a tall narrow block.
      width_mode: 'fill',
      summary: { content: '{{title}}' },
    },
    header: {
      title: { tag: 'plain_text', content: '{{title}}' },
      subtitle: { tag: 'plain_text', content: '{{subtitle}}' },
      template: '{{template}}',
    },
    body: {
      elements: [
        { tag: 'markdown', id: 'activity', content: '' },
        { tag: 'markdown', id: 'ticket', content: '' },
        { tag: 'collapsible_panel', id: 'thinking', expanded: false, header: { title: { tag: 'markdown', content: '💭 思考摘要' } }, elements: [] },
        { tag: 'collapsible_panel', id: 'tools', expanded: false, header: { title: { tag: 'markdown', content: '🔧 工具调用' } }, elements: [] },
        { tag: 'markdown', id: 'result', content: '' },
        {
          tag: 'div',
          id: 'footer',
          text: { tag: 'plain_text', content: '', text_size: 'notation', text_color: 'grey' },
        },
      ],
    },
  };
}

/**
 * A compact template without the detail panels, for chatty groups.
 * @returns {object} a fresh card document.
 */
export function minimalTemplate() {
  return {
    schema: '2.0',
    config: { update_multi: true, width_mode: 'fill', summary: { content: '{{title}}' } },
    header: {
      title: { tag: 'plain_text', content: '{{title}}' },
      subtitle: { tag: 'plain_text', content: '{{subtitle}}' },
      template: '{{template}}',
    },
    body: {
      elements: [
        { tag: 'markdown', id: 'result', content: '' },
        {
          tag: 'div',
          id: 'footer',
          text: { tag: 'plain_text', content: '', text_size: 'notation', text_color: 'grey' },
        },
      ],
    },
  };
}

/** Built-in templates addressable by name. */
export const BUILTIN_TEMPLATES = {
  ticket: defaultTemplate,
  minimal: minimalTemplate,
};

/**
 * Resolve the template the plugin should render with.
 *
 * Precedence: inline JSON, a built-in name, then a JSON file path, then the
 * default. A broken override never takes the bot down: it warns and falls back
 * to the default so messages keep flowing.
 *
 * `readFile` must be synchronous — card rendering is synchronous and happens on
 * every update — so a caller that wants a file template loads its text first.
 *
 * @param {object} cardConfig - live card config refs.
 * @param {(message: string) => void} [warn] - diagnostic sink.
 * @param {(path: string) => string} [readFile] - synchronous file reader.
 * @returns {object} card document to render from.
 */
export function resolveTemplate(cardConfig, warn = () => {}, readFile) {
  const inline = cardConfig?.templateInline?.get?.() ?? '';
  if (typeof inline === 'string' && inline.trim().length > 0) {
    try {
      return JSON.parse(inline);
    } catch (error) {
      warn(`feishu-agent: card.templateInline is not valid JSON (${error.message}); using the default template`);
      return defaultTemplate();
    }
  }

  const name = cardConfig?.template?.get?.() ?? 'ticket';
  const builtin = BUILTIN_TEMPLATES[name];
  if (typeof builtin === 'function') return builtin();

  if (typeof name === 'string' && (name.endsWith('.json') || name.includes('/'))) {
    if (typeof readFile !== 'function') {
      warn(
        `feishu-agent: card template "${name}" is a file path, but no template text was preloaded; using the default template`,
      );
      return defaultTemplate();
    }
    try {
      const text = readFile(name);
      if (typeof text !== 'string') {
        throw new TypeError('the template reader returned no text (a file template must be loaded before rendering)');
      }
      return JSON.parse(text);
    } catch (error) {
      warn(`feishu-agent: cannot read card template "${name}" (${error.message}); using the default template`);
      return defaultTemplate();
    }
  }

  warn(`feishu-agent: unknown card template "${name}"; using the default template`);
  return defaultTemplate();
}

/**
 * Whether the configured template names a file rather than a built-in.
 * @param {object} cardConfig - live card config refs.
 * @returns {boolean} true when a file must be read.
 */
export function templateNeedsFile(cardConfig) {
  const inline = cardConfig?.templateInline?.get?.() ?? '';
  if (typeof inline === 'string' && inline.trim().length > 0) return false;
  const name = cardConfig?.template?.get?.() ?? 'ticket';
  if (typeof BUILTIN_TEMPLATES[name] === 'function') return false;
  return typeof name === 'string' && (name.endsWith('.json') || name.includes('/'));
}

/**
 * Render a template into a concrete card document.
 *
 * @param {object} template - card document with placeholders/sections.
 * @param {object} model - render model; see {@link PLACEHOLDERS} and the section builders.
 * @returns {object} a new card document, safe to hand to Feishu.
 */
export function renderTemplate(template, model) {
  const clone = structuredCloneSafe(template);
  // Substitute first: generated section content is model output, and a code
  // block may legitimately contain `{{...}}` (Jinja, Vue, Go templates). Running
  // the placeholder pass afterwards would silently rewrite it.
  const document = substitute(clone, substitutions(model));
  const elements = document?.body?.elements;
  const rendered = Array.isArray(elements) ? expandSections(elements, model) : [];
  if (document?.body) document.body.elements = sanitizeElements(rendered);
  return document;
}

/**
 * Make an authored template safe for card JSON 2.0.
 *
 * 2.0 rejects unknown properties instead of ignoring them, so a template's
 * own `id` marker is mapped onto the real `element_id` (or dropped when it is
 * unusable) and a stray `schema`-less document is brought up to 2.0. Doing this
 * here, rather than trusting authors, is what keeps a hand-edited template from
 * breaking every card.
 *
 * @param {object[]} elements - rendered elements.
 * @returns {object[]} cleaned elements.
 */
function sanitizeElements(elements, seen = new Set()) {
  return elements.map((element) => {
    if (!element || typeof element !== 'object') return element;
    const next = { ...element };
    if ('id' in next) {
      const candidate = String(next.id ?? '');
      delete next.id;
      if (/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(candidate) && next.element_id === undefined) {
        next.element_id = candidate;
      }
    }
    // Feishu requires element_id to be unique per card, and a template that
    // repeats a section marker (a warning, not an error) would otherwise ship
    // two identical ids and get the whole card rejected.
    if (next.element_id !== undefined) {
      if (seen.has(next.element_id)) delete next.element_id;
      else seen.add(next.element_id);
    }
    if (Array.isArray(next.elements)) next.elements = sanitizeElements(next.elements, seen);
    if (Array.isArray(next.columns)) next.columns = sanitizeElements(next.columns, seen);
    return next;
  });
}

/**
 * Replace section placeholders with rendered elements.
 * @param {object[]} elements - template elements.
 * @param {object} model - render model.
 * @returns {object[]} flattened element list.
 */
function expandSections(elements, model) {
  const out = [];
  for (const element of elements) {
    const section = element?.id;
    if (typeof section === 'string' && SECTIONS.includes(section)) {
      const produced = buildSection(section, element, model);
      if (Array.isArray(produced)) out.push(...produced);
      else if (produced) out.push(produced);
      continue;
    }
    if (Array.isArray(element?.elements)) {
      out.push({ ...element, elements: expandSections(element.elements, model) });
      continue;
    }
    out.push(element);
  }
  return out;
}

/**
 * Build the element(s) one section contributes.
 * @param {string} section - section name.
 * @param {object} element - the template element that declared it.
 * @param {object} model - render model.
 * @returns {object|object[]|null} replacement elements, or null to drop the section.
 */
function buildSection(section, element, model) {
  switch (section) {
    case 'activity':
      return model.activityMarkdown ? { ...element, content: model.activityMarkdown } : null;
    case 'ticket':
      return model.ticketMarkdown ? { ...element, content: model.ticketMarkdown } : null;
    case 'progress':
      return model.progressMarkdown ? { ...element, content: model.progressMarkdown } : null;
    case 'thinking': {
      if (!model.showThinking || !model.thinkingMarkdown) return null;
      const panel = toPanel(element, '💭 思考摘要', model.thinkingExpanded);
      panel.elements = [{ tag: 'markdown', content: model.thinkingMarkdown }];
      return panel;
    }
    case 'tools': {
      if (!model.showTools || !model.toolsMarkdown) return null;
      const panel = toPanel(element, '🔧 工具调用', model.toolsExpanded);
      panel.elements = [{ tag: 'markdown', content: model.toolsMarkdown }];
      return panel;
    }
    case 'result': {
      if (!model.resultMarkdown) return null;
      // The card mirrors the answer, and one markdown element renders a mixed
      // prose + code answer exactly like the DSH transcript does. Folding is
      // therefore opt-in only: a *card-only* conclusion (no answer text behind
      // it, or a template that overrides `{{result}}`) still gets its long
      // snippets folded into collapsed panels when the model folds them on.
      const canFold = model.foldCodeBlocks !== false
        && (typeof model.resultPlainText !== 'string' || model.resultPlainText.length === 0);
      if (!canFold) return { ...element, content: model.resultMarkdown };
      const parts = splitCodeBlocks(model.resultMarkdown);
      if (!parts.some((part) => part.type === 'code')) return { ...element, content: model.resultMarkdown };
      return resultElements(parts, element);
    }
    case 'footer': {
      if (!model.showFooter || !model.footerPlain) return null;
      // `note` was removed in card 2.0; the documented replacement is a div
      // whose plain_text uses the notation size and grey colour. Template
      // styling wins over the defaults, but never over the generated content.
      const styling = element.text && typeof element.text === 'object' ? element.text : {};
      const footer = {
        ...element,
        tag: 'div',
        text: {
          ...styling,
          tag: 'plain_text',
          content: model.footerPlain,
          text_size: 'notation',
          text_color: 'grey',
        },
      };
      delete footer.content;
      delete footer.text_size;
      return footer;
    }
    default:
      return element;
  }
}

/**
 * Normalize a template's collapsible panel around a generated header.
 * @param {object} element - template panel.
 * @param {string} title - panel title.
 * @param {boolean} expanded - initial open state.
 * @returns {object} panel element.
 */
function toPanel(element, title, expanded) {
  return {
    ...element,
    tag: 'collapsible_panel',
    expanded: expanded === true,
    header: {
      title: { tag: 'markdown', content: title },
      vertical_align: 'center',
      icon: { tag: 'standard_icon', token: 'down-small-ccm_outlined', size: '16px 16px' },
      icon_position: 'right',
      icon_expanded_angle: 90,
      ...(element.header && typeof element.header === 'object' ? element.header : {}),
    },
    border: element.border ?? { color: 'grey', corner_radius: '5px' },
    vertical_spacing: element.vertical_spacing ?? '8px',
    padding: element.padding ?? '8px 8px 8px 8px',
  };
}

/**
 * Split markdown into prose runs and fenced code blocks.
 *
 * Supports backtick and tilde fences of any length (CommonMark lets a longer
 * fence carry a shorter one inside) and an unclosed fence, which is exactly
 * what a streaming answer looks like mid-block: the remainder still counts as
 * code. Whitespace-only prose between blocks is dropped instead of rendering
 * as an empty element.
 *
 * @param {string} markdown - markdown body.
 * @returns {Array<{ type: 'text', content: string } | { type: 'code', language: string, code: string }>} segments in reading order.
 */
export function splitCodeBlocks(markdown) {
  const source = String(markdown ?? '');
  if (!source.includes('```') && !source.includes('~~~')) return [{ type: 'text', content: source }];
  const lines = source.split('\n');
  const segments = [];
  let prose = [];
  const flushProse = () => {
    const content = prose.join('\n').replace(/^\n+|\n+$/g, '');
    if (content.trim().length > 0) segments.push({ type: 'text', content });
    prose = [];
  };
  for (let index = 0; index < lines.length; index += 1) {
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[index]);
    if (!open) {
      prose.push(lines[index]);
      continue;
    }
    const fence = open[1];
    const info = open[2] ?? '';
    // A backtick fence cannot carry a backtick in its info string; that is
    // inline code, not a block opener.
    if (fence[0] === '`' && info.includes('`')) {
      prose.push(lines[index]);
      continue;
    }
    const closer = new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`);
    let closing = -1;
    for (let probe = index + 1; probe < lines.length; probe += 1) {
      if (closer.test(lines[probe])) {
        closing = probe;
        break;
      }
    }
    const code = lines.slice(index + 1, closing === -1 ? lines.length : closing).join('\n').replace(/\n+$/, '');
    index = closing === -1 ? lines.length - 1 : closing;
    if (code.trim().length === 0) continue;
    flushProse();
    segments.push({ type: 'code', language: normalizeCodeLanguage(info), code });
  }
  flushProse();
  return segments.length > 0 ? segments : [{ type: 'text', content: source }];
}

/** Language aliases mapped onto the names Feishu highlights. */
const CODE_LANGUAGE_ALIASES = {
  js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  py: 'python', sh: 'bash', zsh: 'bash', shell: 'bash', yml: 'yaml',
  md: 'markdown', rs: 'rust', kt: 'kotlin', cs: 'csharp', 'c++': 'cpp',
  golang: 'go', htm: 'html', text: '', txt: '', plain: '', plaintext: '',
};

/**
 * Turn a fence's info string into one language token.
 * @param {string} info - everything after the opening fence.
 * @returns {string} normalized language, or '' when none was given.
 */
function normalizeCodeLanguage(info) {
  const token = String(info ?? '').trim().split(/\s+/)[0] ?? '';
  const clean = token.replace(/^[.{]+/, '').toLowerCase().replace(/[^a-z0-9_+#.-]/g, '').slice(0, 24);
  return Object.prototype.hasOwnProperty.call(CODE_LANGUAGE_ALIASES, clean) ? CODE_LANGUAGE_ALIASES[clean] : clean;
}

/**
 * A fence long enough to contain the code's own backtick runs.
 * @param {string} code - code body.
 * @returns {string} the fence.
 */
function fenceFor(code) {
  const runs = String(code).match(/`+/g) ?? [];
  const longest = runs.reduce((width, run) => Math.max(width, run.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

/** Panels one result section may add before the card's element ceiling matters. */
const MAX_FOLDED_CODE_BLOCKS = 20;

/**
 * Build the element list the result section contributes.
 *
 * Prose stays in markdown elements in reading order; every code block becomes
 * a collapsed panel wrapping a highlighted markdown code block. Element ids
 * are generated from the section name so the size limiter can find the whole
 * group again (result, result_2, ..., result_code_1, ...). Past
 * {@link MAX_FOLDED_CODE_BLOCKS} the remaining blocks stay inline in a single
 * markdown run: every panel costs two elements, and one card holds at most 200.
 *
 * @param {Array<object>} parts - segments from {@link splitCodeBlocks}.
 * @param {object} element - template element that declared the section.
 * @returns {object[]} elements in reading order.
 */
function resultElements(parts, element) {
  const out = [];
  let textIndex = 0;
  let codeIndex = 0;
  let overflow = [];
  const pushText = (content) => {
    textIndex += 1;
    const clone = { ...element, content };
    delete clone.id;
    delete clone.element_id;
    clone.element_id = textIndex === 1 ? 'result' : `result_${textIndex}`;
    out.push(clone);
  };
  const flushOverflow = () => {
    if (overflow.length === 0) return;
    pushText(overflow.join('\n\n'));
    overflow = [];
  };
  for (const part of parts) {
    if (part.type === 'code') {
      codeIndex += 1;
      if (codeIndex <= MAX_FOLDED_CODE_BLOCKS) {
        flushOverflow();
        out.push(codeBlockPanel(part, `result_code_${codeIndex}`));
        continue;
      }
      const fence = fenceFor(part.code);
      overflow.push(`${fence}${part.language}\n${part.code}\n${fence}`);
      continue;
    }
    flushOverflow();
    pushText(part.content);
  }
  flushOverflow();
  return out;
}

/**
 * One folded code block.
 * @param {{ language: string, code: string }} part - code segment.
 * @param {string} elementId - element id to assign.
 * @returns {object} collapsible panel element.
 */
function codeBlockPanel(part, elementId) {
  const lineCount = part.code.split('\n').length;
  const label = part.language || '代码';
  const fence = fenceFor(part.code);
  return {
    tag: 'collapsible_panel',
    element_id: elementId,
    // Folded by default: the reader came for the conclusion, not the snippet.
    expanded: false,
    header: {
      title: { tag: 'markdown', content: `💻 ${label} · ${lineCount} 行` },
      vertical_align: 'center',
      icon: { tag: 'standard_icon', token: 'down-small-ccm_outlined', size: '16px 16px' },
      icon_position: 'right',
      icon_expanded_angle: 90,
    },
    border: { color: 'grey', corner_radius: '5px' },
    vertical_spacing: '8px',
    padding: '8px 8px 8px 8px',
    elements: [{ tag: 'markdown', content: `${fence}${part.language}\n${part.code}\n${fence}` }],
  };
}

/**
 * Whether an element belongs to the result section's generated group.
 * @param {object} element - card element.
 * @returns {boolean} true for result, result_2, result_code_1, ...
 */
function isResultElement(element) {
  const id = element?.element_id ?? element?.id;
  return typeof id === 'string' && (id === 'result' || id.startsWith('result_'));
}

/**
 * The object holding a result element's text, whether it is a markdown element
 * or a code panel wrapping one.
 * @param {object} element - result element.
 * @returns {{ content: string }|null} mutable holder.
 */
function resultContentHolder(element) {
  if (typeof element?.content === 'string') return element;
  if (Array.isArray(element?.elements)) {
    return element.elements.find((child) => typeof child?.content === 'string') ?? null;
  }
  return null;
}

/**
 * Build the substitution table for `{{name}}` placeholders.
 * @param {object} model - render model.
 * @returns {Record<string, string>} placeholder values.
 */
function substitutions(model) {
  return {
    title: model.title ?? '',
    status: model.status ?? '',
    statusIcon: model.statusIcon ?? '',
    subtitle: model.subtitle ?? '',
    template: model.template ?? 'blue',
    model: model.modelLabel ?? '',
    workspace: model.workspaceLabel ?? '',
    sessionShort: model.sessionShort ?? '',
    elapsed: model.elapsedLabel ?? '',
    footer: model.footerPlain ?? '',
    activity: model.activityMarkdown ?? '',
    result: model.resultMarkdown ?? '',
    progress: model.progressMarkdown ?? '',
    ticket: model.ticketMarkdown ?? '',
  };
}

/**
 * Recursively replace `{{name}}` in every string of a JSON value.
 * @param {unknown} value - JSON value.
 * @param {Record<string, string>} table - substitutions.
 * @returns {unknown} replaced value.
 */
function substitute(value, table) {
  if (typeof value === 'string') {
    return value.replace(/\{\{(\w+)\}\}/g, (whole, key) => (key in table ? String(table[key]) : ''));
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, table));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, inner] of Object.entries(value)) out[key] = substitute(inner, table);
    return out;
  }
  return value;
}

/**
 * Clone JSON data without requiring structuredClone in older runtimes.
 * @param {unknown} value - JSON value.
 * @returns {unknown} detached copy.
 */
function structuredCloneSafe(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

// ── section content builders ───────────────────────────────────────────────

/**
 * Render the optional ticket header from fields extracted off the request.
 * @param {{ ticketId?: string, source?: string, priority?: string, reporter?: string }} ticket - extracted fields.
 * @returns {string} markdown, or '' when nothing was found.
 */
export function ticketMarkdown(ticket) {
  if (!ticket) return '';
  const parts = [];
  if (ticket.ticketId) parts.push(`**工单** ${escapeInline(ticket.ticketId)}`);
  if (ticket.priority) parts.push(`**优先级** ${escapeInline(ticket.priority)}`);
  if (ticket.source) parts.push(`**来源** ${escapeInline(ticket.source)}`);
  if (ticket.reporter) parts.push(`**提问人** ${escapeInline(ticket.reporter)}`);
  if (parts.length === 0) return '';
  return parts.join(' · ');
}

/**
 * Extract ticket fields from the first user message.
 *
 * Recognizes `工单号`/`工单`/`ticket`, `优先级`/`priority`, `来源`/`source` in both
 * `key: value` and `key：value` form; anything absent stays absent, so a
 * non-ticket request renders no header at all.
 *
 * @param {string} text - the user's request.
 * @returns {{ ticketId?: string, priority?: string, source?: string, reporter?: string }} extracted fields.
 */
export function extractTicket(text) {
  const source = String(text ?? '');
  if (source.length === 0) return {};
  const pick = (patterns) => {
    for (const pattern of patterns) {
      const match = source.match(pattern);
      if (match?.[1]) return match[1].trim().slice(0, 40);
    }
    return undefined;
  };
  const ticket = {};
  const ticketId = pick([
    /(?:工单号|工单编号|工单)\s*[:：#]?\s*([A-Za-z0-9_-]{2,})/,
    /(?:ticket|TICKET)\s*(?:id|no\.?|number)?\s*[:#]\s*([A-Za-z0-9_-]{2,})/,
  ]);
  if (ticketId) ticket.ticketId = ticketId;
  const priority = pick([
    /(?:优先级|紧急程度|priority)\s*[:：]?\s*(P[0-9]|[高中低]|urgent|high|medium|low)/i,
  ]);
  if (priority) ticket.priority = priority.toUpperCase();
  const from = pick([/(?:来源|渠道|source)\s*[:：]\s*(\S+)/i]);
  if (from) ticket.source = from;
  const reporter = pick([/(?:提问人|报障人|反馈人|reporter)\s*[:：]\s*(\S+)/i]);
  if (reporter) ticket.reporter = reporter;
  return ticket;
}

/**
 * Escape text that will sit inside one inline markdown span.
 * @param {string} text - raw text.
 * @returns {string} markdown-safe text.
 */
function escapeInline(text) {
  return String(text).replace(/[*_`[\]]/g, (ch) => `\\${ch}`);
}

/**
 * Render the progress step list.
 * @param {Array<{ icon: string, label: string, detail?: string }>} steps - ordered steps.
 * @param {number} limit - how many of the most recent steps to keep.
 * @returns {string} markdown.
 */
export function progressMarkdown(steps, limit = 12) {
  const kept = steps.slice(-limit);
  if (kept.length === 0) return '';
  return kept.map((step) => `${step.icon} ${step.label}${step.detail ? ` · ${step.detail}` : ''}`).join('\n');
}

/**
 * Render the collapsed tool panel body.
 * @param {Array<{ name: string, status: string, detail?: string, children?: object[] }>} calls - tool calls.
 * @param {number} limit - how many of the most recent calls to keep.
 * @param {boolean} includePtc - whether to nest `run_code` sub-dispatches.
 * @returns {string} markdown.
 */
export function toolsMarkdown(calls, limit = 10, includePtc = true) {
  const kept = calls.slice(-limit);
  if (kept.length === 0) return '';
  const lines = [];
  for (const call of kept) {
    lines.push(`${call.icon ?? '🔧'} **${call.name}**${call.detail ? ` · ${call.detail}` : ''}`);
    if (includePtc && Array.isArray(call.children) && call.children.length > 0) {
      for (const child of call.children.slice(-8)) {
        lines.push(`　└ ${child.icon ?? '·'} ${child.name}${child.detail ? ` · ${child.detail}` : ''}`);
      }
    }
  }
  return lines.join('\n');
}

/**
 * Render the running turn's one-line "current operation".
 *
 * The line answers "what is happening right now": the model is thinking, it is
 * writing the answer, or one tool is running. It deliberately stops at the
 * call's own description — a shell command or a code snippet is implementation
 * detail, and the card shows the intent, not the transcript.
 *
 * Returns '' once the turn is no longer running, so the section disappears and
 * leaves only the conclusion.
 *
 * @param {{ kind: string, icon?: string, label?: string, detail?: string }|null} activity - current activity.
 * @param {number} detailLimit - characters kept for the description.
 * @returns {string} one markdown line, or '' when nothing is running.
 */
export function activityMarkdown(activity, detailLimit = 48) {
  if (!activity || typeof activity !== 'object') return '';
  if (activity.kind === 'thinking') return '💭 正在思考...';
  if (activity.kind === 'replying') return '✍️ 正在生成回复...';
  if (activity.kind !== 'tool') return '';

  const head = `${activity.icon ?? '🔧'} **${escapeInline(clipLine(activity.label ?? '工具调用', 20))}**`;
  const detail = activity.detail ? escapeInline(clipLine(activity.detail, detailLimit)) : '';
  return detail ? `${head} · ${detail}` : head;
}

/**
 * Collapse a multi-line description into one short line.
 * @param {string} text - raw description.
 * @param {number} limit - maximum characters.
 * @returns {string} single-line text.
 */
function clipLine(text, limit) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/**
 * Render the collapsed thinking panel body.
 * @param {string} text - accumulated reasoning text.
 * @param {number} maxChars - keep at most this many characters from the tail.
 * @returns {string} markdown.
 */
export function thinkingMarkdown(text, maxChars = 1200) {
  const trimmed = String(text ?? '').trim();
  if (trimmed.length === 0) return '';
  const kept = trimmed.length > maxChars ? `…${trimmed.slice(trimmed.length - maxChars)}` : trimmed;
  // Reasoning routinely contains markdown that would break the surrounding card.
  return kept.replace(/```/g, '``\u200b`');
}

/**
 * Render the grey footer line as plain text (the 2.0 `div` + `plain_text` form
 * cannot carry markdown).
 * @param {{ elapsedLabel?: string, tokensLabel?: string, cacheLabel?: string, modelLabel?: string, workspaceLabel?: string }} stats - footer facts.
 * @returns {string} plain text.
 */
export function footerPlainText(stats) {
  const parts = [];
  if (stats.elapsedLabel) parts.push(`耗时 ${stats.elapsedLabel}`);
  if (stats.tokensLabel) parts.push(`${stats.tokensLabel}`);
  if (stats.cacheLabel) parts.push(stats.cacheLabel);
  if (stats.modelLabel) parts.push(stats.modelLabel);
  if (stats.workspaceLabel) parts.push(shortPath(stats.workspaceLabel));
  return parts.join(' · ');
}

/**
 * Keep only the last two path segments, so a long workspace does not dominate
 * the footer.
 * @param {string} path - absolute path.
 * @returns {string} shortened path.
 */
function shortPath(path) {
  const value = String(path ?? '');
  const parts = value.split('/').filter(Boolean);
  return parts.length <= 2 ? value : `…/${parts.slice(-2).join('/')}`;
}

/**
 * Render the grey footer line as markdown (kept for templates that place the
 * footer inside a markdown element).
 * @param {{ elapsedLabel?: string, tokensLabel?: string, cacheLabel?: string, modelLabel?: string, workspaceLabel?: string }} stats - footer facts.
 * @returns {string} markdown.
 */
export function footerMarkdown(stats) {
  const parts = [];
  if (stats.elapsedLabel) parts.push(`⏱ ${stats.elapsedLabel}`);
  if (stats.tokensLabel) parts.push(`🎫 ${stats.tokensLabel}`);
  if (stats.cacheLabel) parts.push(`⚡ ${stats.cacheLabel}`);
  if (stats.modelLabel) parts.push(`🤖 ${stats.modelLabel}`);
  if (stats.workspaceLabel) parts.push(`📁 ${stats.workspaceLabel}`);
  return parts.length > 0 ? `<font color='grey'>${parts.join(' · ')}</font>` : '';
}

/** Appended once when the platform ceiling forces the answer's tail away. */
const TRUNCATION_NOTICE = '\n\n…（飞书单卡 30KB 上限，此处截断，完整回答见 DSH 会话）';

/**
 * Estimate the serialized size of a card, for the 30 KB Feishu ceiling.
 * @param {object} card - card document.
 * @returns {number} UTF-8 byte length.
 */
export function cardBytes(card) {
  return Buffer.byteLength(JSON.stringify(card), 'utf8');
}

/**
 * Shrink a card until it fits the platform ceiling.
 *
 * Drops the least important content first (footer, thinking, tools, then
 * progress) rather than letting Feishu reject the whole update.
 *
 * @param {object} card - card document.
 * @param {number} [limit] - byte ceiling.
 * @returns {object} the same card, mutated.
 */
export function fitCard(card, limit = 28000) {
  const droppable = ['footer', 'thinking', 'tools', 'progress', 'activity'];
  const elements = card?.body?.elements;
  if (!Array.isArray(elements)) return card;
  // Rendered elements carry the section marker as `element_id`; an authored
  // template that never went through `renderTemplate` may still say `id`.
  const sectionOf = (element) => element?.element_id ?? element?.id;
  for (const id of droppable) {
    if (cardBytes(card) <= limit) return card;
    const index = elements.findIndex((element) => sectionOf(element) === id);
    if (index >= 0) elements.splice(index, 1);
  }
  // Last resort: trim the conclusion's tail, and say so in the card. The card
  // is meant to equal the answer, so a silent cut would read as if the model
  // simply stopped mid-sentence. The notice is added once, on the run that
  // shapes the tail: it costs bytes, so charging it to every trim step would
  // keep shrinking an already-small conclusion.
  let noticed = false;
  for (let guard = 0; guard < 16 && cardBytes(card) > limit; guard += 1) {
    const candidates = elements.filter((element) => isResultElement(element) && resultContentHolder(element));
    if (candidates.length === 0) {
      // A result element with no text holder (an empty panel) is pure overhead.
      const leftover = elements.find((element) => isResultElement(element));
      if (!leftover) break;
      elements.splice(elements.indexOf(leftover), 1);
      continue;
    }
    const target = candidates[candidates.length - 1];
    const holder = resultContentHolder(target);
    const excess = cardBytes(card) - limit;
    const reserve = noticed ? 64 : TRUNCATION_NOTICE.length + 64;
    const keep = Math.max(0, holder.content.length - excess - reserve);
    if (keep <= 0) {
      elements.splice(elements.indexOf(target), 1);
      continue;
    }
    holder.content = `${holder.content.slice(0, keep)}${noticed ? '' : TRUNCATION_NOTICE}`;
    noticed = true;
  }
  return card;
}

export default resolveTemplate;
