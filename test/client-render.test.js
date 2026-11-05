import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = join(here, '..', 'client', 'client.js');

/**
 * Evaluate the built Client bundle exactly as the Harness module loader would,
 * and return the plugin object its factory exports.
 *
 * This is the only way to exercise the actual shipped artifact: the source is
 * JSX and the loader hands a plugin `require` rather than ESM syntax.
 *
 * @returns {Promise<object>} the exported client plugin.
 */
async function loadClientPlugin() {
  const code = await readFile(bundlePath, 'utf8');
  const require = createRequire(join(here, '..', 'package.json'));
  let exported;
  const previousWindow = globalThis.window;
  globalThis.window = {
    __ModuleLoader__: {
      load({ id, factory }) {
        assert.equal(id, 'dsh-feishu-agent');
        exported = factory(require);
      },
    },
  };
  try {
    // eslint-disable-next-line no-new-func
    new Function(code)();
  } finally {
    globalThis.window = previousWindow;
  }
  assert.ok(exported, 'the client bundle did not register itself');
  return exported;
}

/** A store shaped like the settings form / catalog snapshots. */
function snapshotStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    value: () => value,
    getSnapshot: () => value,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      value = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

/** A fake client context that records slot registrations. */
function fakeContext({ form, catalog, strings, selected = {} }) {
  const registrations = [];
  const locale = {
    register: () => () => {},
    resolveText: (text) => text.zh ?? text.en ?? '',
    getLocale: () => ({ active: 'zh' }),
  };
  const slots = {
    inject(_name, register) {
      return register();
    },
    register(options, component) {
      registrations.push({ options, component });
      return () => {};
    },
  };
  const configForms = {
    get: () => form,
    whileServed(_namespaces, register) {
      return register(new Set(['feishu-agent']));
    },
  };
  const ctx = {
    inject(_names, callback) {
      return callback(ctx);
    },
    effect(factory) {
      const dispose = factory();
      return typeof dispose === 'function' ? dispose : () => {};
    },
    logger: { warn() {}, info() {}, error() {} },
    locale,
    slots,
    configForms,
    remote: {
      session: {
        modelCatalog: async () => ({
          ok: true,
          value: {
            default: { provider: 'pool', model: 'primary' },
            routableProviders: ['pool', 'backup'],
            groups: [
              {
                id: 'pool',
                name: 'Model pool',
                models: [
                  {
                    id: 'primary',
                    name: 'Primary',
                    reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'max', name: 'Max' }], defaultEffort: 'low' },
                  },
                  { id: 'fast', name: 'Fast' },
                ],
              },
              { id: 'backup', name: 'Backup', models: [{ id: 'fallback', name: 'Fallback' }] },
            ],
            failures: [],
          },
        }),
      },
      agentPresets: {
        list: async () => ({
          ok: true,
          value: {
            presets: [
              { id: 'standard', isDefault: true, name: 'Standard' },
              { id: 'ptc', isDefault: false, name: 'PTC mode' },
              { id: 'broken-one', isDefault: false, broken: 'missing row' },
            ],
          },
        }),
      },
    },
  };
  void catalog;
  void strings;
  void selected;
  return { ctx, registrations };
}

/** Build the form snapshot the page reads. */
function formSnapshot(values) {
  return { status: 'ready', value: values, base: undefined, user: undefined, revision: 1, writable: true };
}

/** The default Host config shape, small enough to read. */
function defaultValues() {
  return {
    connection: { appId: 'cli_x', appSecret: '••••', domain: 'feishu', logLevel: 'warn', debug: false },
    access: { mode: 'open', allowUsers: [], allowChats: [], requireMentionInGroup: true },
    session: {
      workspace: '',
      provider: 'pool',
      model: 'primary',
      reasoningEffort: 'low',
      agentPreset: 'ptc',
      idleTimeoutMin: 120,
      maxSessions: 20,
      busyMode: 'steer',
    },
    card: {
      showTools: true,
      showThinking: true,
      toolsExpanded: false,
      thinkingExpanded: false,
      thinkingMaxChars: 1200,
      toolMaxChars: 600,
      updateIntervalMs: 900,
      runningTemplate: 'blue',
      successTemplate: 'green',
      partialTemplate: 'orange',
      failedTemplate: 'red',
      stoppedTemplate: 'grey',
      template: 'ticket',
      templateInline: '',
      showFooter: true,
    },
    interaction: { forwardApprovals: true, forwardQuestions: true, answerTimeoutSec: 300 },
    attachments: { enabled: true, directory: '.feishu-inbox', maxBytes: 20971520 },
  };
}

/** Translate through the dictionaries the bundle registered. */
function makeTranslate(bundle) {
  // The page receives `t` from the slot's locale seat; the dictionaries live in
  // the bundle closure, so the tests assert on stable Chinese strings instead.
  void bundle;
  return (key) => key;
}

test('the settings section renders real selectors for model, effort and preset', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });

  plugin.apply(ctx);
  assert.equal(registrations.length, 3, 'two config seats plus the row leading mark');

  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  assert.ok(section, 'settings.section is registered');
  assert.equal(section.options.id, 'feishu-agent');

  // The catalog face the registration exposes is what the page reads from.
  const inject = section.options.inject();
  assert.ok(inject.configForm, 'the form reaches the page');
  assert.ok(inject.catalogStore, 'the catalog store reaches the page');
  assert.equal(typeof inject.mutate, 'function');

  await inject.loadCatalog();
  assert.equal(inject.catalogStore.getSnapshot().status, 'ready');
  assert.equal(inject.peekCatalog().models.groups.length, 2);

  const html = renderToStaticMarkup(
    createElement(section.component, {
      t: makeTranslate(plugin),
      configForm: inject.configForm,
      catalogStore: inject.catalogStore,
      peekConfig: inject.peekConfig,
      peekCatalog: inject.peekCatalog,
      loadCatalog: inject.loadCatalog,
      mutate: inject.mutate,
    }),
  );

  // Provider selector: both routable groups, plus the follow-default sentinel.
  assert.match(html, /<select/);
  assert.match(html, /Model pool/);
  assert.match(html, /Backup/);
  // Model selector: the models of the selected provider.
  assert.match(html, /Primary/);
  // Thinking effort: only the two levels the model advertises.
  assert.match(html, /Max/);
  assert.doesNotMatch(html, />xhigh</, 'advertised effort list replaces the fallback');
  // Preset selector: roster entries, broken one marked.
  assert.match(html, /PTC mode/);
  assert.match(html, /broken-one/);
  // No free-text input for these four fields.
  assert.doesNotMatch(html, /name="session\.provider"/);
});

test('provider and model are one selector, showing the stored route as selected', async () => {
  const plugin = await loadClientPlugin();
  const values = defaultValues();
  values.session.provider = 'backup';
  values.session.model = 'fallback';
  values.session.reasoningEffort = '';
  const form = snapshotStore(formSnapshot(values));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();
  await inject.loadCatalog();

  const html = renderToStaticMarkup(
    createElement(section.component, {
      t: (key) => key,
      configForm: inject.configForm,
      catalogStore: inject.catalogStore,
      peekConfig: inject.peekConfig,
      peekCatalog: inject.peekCatalog,
      loadCatalog: inject.loadCatalog,
      mutate: inject.mutate,
    }),
  );

  // Both groups are listed in one control, and the stored pair is the selection.
  assert.match(html, /Model pool/);
  assert.match(html, /Backup/);
  assert.match(html, /value="[^"]*fallback" selected/);
  // Exactly one model control: no separate provider dropdown remains.
  assert.equal((html.match(/>model<\/div>/g) ?? []).length, 1);
  assert.doesNotMatch(html, />provider<\/div>/);
});

test('without a catalog remote the fields degrade to text inputs', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: 'unavailable' });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();
  // Skip load: this simulates a deployment that never answers the catalogs.
  const html = renderToStaticMarkup(
    createElement(section.component, {
      t: makeTranslate(plugin),
      configForm: inject.configForm,
      catalogStore: inject.catalogStore,
      peekConfig: inject.peekConfig,
      peekCatalog: inject.peekCatalog,
      loadCatalog: inject.loadCatalog,
      mutate: inject.mutate,
    }),
  );
  assert.match(html, /<input/);
  assert.doesNotMatch(html, /Model pool/);
});

test('a store whose subscribe is a prototype method using this still works', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();
  await inject.loadCatalog();

  // A class-based form: subscribe/getSnapshot live on the prototype and read
  // `this`, which a bare method reference would lose.
  class PrototypeForm {
    constructor(inner) {
      this.inner = inner;
    }
    getSnapshot() {
      return this.inner.getSnapshot();
    }
    subscribe(listener) {
      return this.inner.subscribe(listener);
    }
  }
  const html = renderToStaticMarkup(
    createElement(section.component, {
      t: (key) => key,
      configForm: new PrototypeForm(inject.configForm),
      catalogStore: inject.catalogStore,
      peekConfig: inject.peekConfig,
      peekCatalog: inject.peekCatalog,
      loadCatalog: inject.loadCatalog,
      mutate: inject.mutate,
    }),
  );
  assert.match(html, /appId/);
  assert.match(html, /Model pool/);
});

test('a Session row is decorated only when its title carries the Feishu marker', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const leading = registrations.find((entry) => entry.options.name === 'sidebar.session.row.leading');
  const trailing = registrations.find((entry) => entry.options.name === 'sidebar.session.row.trailing');
  assert.ok(leading, 'the leading seat is registered');
  // Exactly one source mark per row: the leading cell only.
  assert.equal(trailing, undefined, 'no second mark in the trailing cell');

  const rows = {
    'session-feishu': { title: '飞书 · 工单排查' },
    'session-local': { title: '本地会话' },
    'session-untitled': {},
  };
  const useSessions = (selector) => selector({ byId: rows });

  const feishuRow = renderToStaticMarkup(createElement(leading.component, { sessionId: 'session-feishu', useSessions }));
  // The row mark is the real Feishu artwork, inlined as a data URI.
  assert.match(feishuRow, /<img[^>]+src="data:image\/png;base64,/);
  assert.match(feishuRow, /width="14"/);
  const localRow = renderToStaticMarkup(createElement(leading.component, { sessionId: 'session-local', useSessions }));
  assert.equal(localRow, '');
  const untitledRow = renderToStaticMarkup(createElement(leading.component, { sessionId: 'session-untitled', useSessions }));
  assert.equal(untitledRow, '');
});

test('the plugin declares the Remote namespaces it reads', async () => {
  const plugin = await loadClientPlugin();
  // These are per-namespace services, not fields of the `remote` container:
  // omitting them makes every catalog lookup throw at runtime.
  for (const dependency of ['remote', 'remote.session', 'remote.agentPresets']) {
    assert.ok(plugin.inject.includes(dependency), `inject must declare ${dependency}`);
  }
});

test('selectors render even when the seat delivers no inject face at all', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  // Load through the same catalog instance the page falls back to.
  await section.options.inject().loadCatalog();

  // Exactly what the observed live seat provides: the locale seat and the
  // section's own owner props. No `inject` members.
  const html = renderToStaticMarkup(
    createElement(section.component, { t: (key) => key }),
  );
  assert.match(html, /<select/, 'the page still renders selectors');
  assert.match(html, /appId/);
  // Real catalog data reached the page through the module-scope fallback.
  assert.match(html, /Model pool/);
  assert.match(html, /PTC mode/);
});

test('the page renders from a one-shot read when the seat delivers no store', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const { ctx, registrations } = fakeContext({ form, catalog: null, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();
  await inject.loadCatalog();

  // Exactly the shape a seat that ignores `inject` would hand over: only the
  // repository-owned props. The page must still render the form.
  const html = renderToStaticMarkup(
    createElement(section.component, {
      t: (key) => key,
      peekConfig: inject.peekConfig,
      peekCatalog: inject.peekCatalog,
      loadCatalog: inject.loadCatalog,
      mutate: inject.mutate,
    }),
  );
  assert.match(html, /appId/);
  assert.match(html, /<select/);
});


test('the Feishu-only prompt has its own section and binds to a text area', async () => {
  const plugin = await loadClientPlugin();
  const values = defaultValues();
  values.session.prompt = '调用工具前先确认参数。';
  const form = snapshotStore(formSnapshot(values));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();
  await inject.loadCatalog();

  const html = renderToStaticMarkup(
    createElement(section.component, {
      t: (key) => key,
      configForm: inject.configForm,
      catalogStore: inject.catalogStore,
      peekConfig: inject.peekConfig,
      peekCatalog: inject.peekCatalog,
      loadCatalog: inject.loadCatalog,
      mutate: inject.mutate,
    }),
  );

  assert.match(html, /agentPromptSection/);
  assert.match(html, /<textarea[^>]*>调用工具前先确认参数。/);
});
