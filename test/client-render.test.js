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
  // The bundle registers its two label maps under the page namespace; keep them
  // so tests can assert the real strings, not just the keys the page renders.
  const dictionaries = {};
  const locale = {
    register(namespace, dicts) {
      dictionaries[namespace] = dicts;
      return () => {};
    },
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
      models: {
        catalog: async () => ({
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
  return { ctx, registrations, dictionaries };
}

/** Build the form snapshot the page reads. */
function formSnapshot(values) {
  return { status: 'ready', value: values, base: undefined, user: undefined, revision: 1, writable: true };
}

/** The default Host config shape, small enough to read. */
function defaultValues() {
  return {
    connection: { enabled: true, binDir: '', debug: false },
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
      prompt: '',
      promptOverride: false,
    },
    card: {
      showTools: true,
      showThinking: true,
      foldCodeBlocks: true,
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
    reaction: { enabled: true, typing: 'Typing', done: 'DONE', failed: 'PETRIFIED' },
  };
}

/** Translate through the dictionaries the bundle registered. */
function makeTranslate(bundle) {
  // The page receives `t` from the slot's locale seat; the dictionaries live in
  // the bundle closure, so the tests assert on stable Chinese strings instead.
  void bundle;
  return (key) => key;
}

test('the card tab offers the template-authoring aids before advanced is opened', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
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

  // Inside the card tab the guidance entry point must be visible without
  // opening the advanced pane: the raw JSON editor is the hard part.
  assert.match(html, /templateHelpTeaser/);
  assert.match(html, /templateHelpAgent/);
  // The editor itself stays behind the toggle.
  assert.doesNotMatch(html, /templateHelpReference/);
  assert.doesNotMatch(html, /templateInlineHint/);
});

test('the structured conclusion fence is hidden from the conversation view', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);

  const layers = registrations.filter((entry) => entry.options.name === 'conversation.chat.markdown.fence');
  assert.deepEqual(
    layers.map((entry) => entry.options.key).sort(),
    ['feishu-result', 'result'],
    'both languages the Host half parses have a fence layer',
  );
  for (const layer of layers) {
    // A layer that renders no children replaces the code block, so the card
    // metadata never reaches the transcript the user reads.
    assert.equal(renderToStaticMarkup(createElement(layer.component, { code: '{"status":"success"}' })), '');
  }
});

test('the settings section renders real selectors for model, effort and preset', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });

  plugin.apply(ctx);
  assert.equal(registrations.length, 5, 'two config seats, the row leading mark, and two fence layers');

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
  assert.match(html, /binDir/);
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
  for (const dependency of ['remote', 'remote.models', 'remote.agentPresets']) {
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
  assert.match(html, /binDir/);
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
  assert.match(html, /binDir/);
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
  assert.match(html, /agentPromptOverride/);
  assert.match(html, /agentPromptHint/);
  assert.match(html, /<textarea[^>]*>调用工具前先确认参数。/);
});

test('checking the prompt override box swaps in the replacement hint', async () => {
  const values = defaultValues();
  values.session.prompt = '只按这份提示词回答。';
  values.session.promptOverride = true;

  const html = await renderSettingsSection(values);

  assert.match(html, /agentPromptOverride/);
  assert.match(html, /agentPromptGlobal/);
  assert.match(html, /agentPromptOverrideHint/);
  assert.doesNotMatch(html, /agentPromptHint/, 'the append hint is replaced, not shown twice');
  assert.match(html, /<textarea[^>]*>只按这份提示词回答。/);
});

/**
 * Render the settings section with one form snapshot.
 *
 * @param {object} [values] - form values; defaults to the Host config shape.
 * @returns {Promise<string>} static HTML of the section.
 */
async function renderSettingsSection(values) {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(values ?? defaultValues()));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();
  await inject.loadCatalog();
  return renderToStaticMarkup(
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
}

test('the connection section shows the bridge status card above the CLI settings', async () => {
  const html = await renderSettingsSection();

  // On the default (connection) tab, not tucked into the advanced pane, with
  // the stable hook the live page and tests address it by.
  assert.match(html, /data-feishu-bridge-status="unknown"/);
  for (const key of [
    'statusLabel',
    'statusAppId',
    'statusDomain',
    'statusLastEvent',
    'statusConversations',
    'statusVersion',
    'statusRefresh',
    'statusReconnect',
  ]) {
    assert.match(html, new RegExp(key), `the status card renders ${key}`);
  }
  // No event has arrived yet, so the card says exactly that.
  assert.match(html, /statusNever/);
  // The state is read before the fields, which is the point of the card: an
  // operator sees whether the bridge runs before editing anything.
  assert.ok(
    html.indexOf('data-feishu-bridge-status') < html.indexOf('data-feishu-account-source'),
    'the status card sits above the CLI settings',
  );
});

test('the connection section starts with the global bot switch', async () => {
  const html = await renderSettingsSection();

  assert.match(html, /data-feishu-bot-switch="on"/);
  assert.match(html, /botEnabled/);
  assert.match(html, /botEnabledHint/);
  assert.ok(
    html.indexOf('data-feishu-bot-switch') < html.indexOf('data-feishu-bridge-status'),
    'the switch sits above the live status card',
  );
});

test('a switched-off bot renders the switch as off without hiding the CLI setting', async () => {
  const values = defaultValues();
  values.connection.enabled = false;
  const html = await renderSettingsSection(values);

  assert.match(html, /data-feishu-bot-switch="off"/);
  assert.match(html, /botEnabled/);
  // Turning the bot off does not lock the page: the CLI location stays
  // editable so an operator can fix it before switching back on.
  assert.match(html, />binDir</);
});

test('the connection section explains where the account comes from instead of offering credentials', async () => {
  const html = await renderSettingsSection();

  assert.match(html, /data-feishu-account-source="1"/);
  assert.match(html, /accountSourceTitle/);
  assert.match(html, /accountSourceBody/);
  assert.match(html, /accountSourceOpen/);
  // The credential fields are gone for good: the connector owns them, and a
  // second copy here would only be able to disagree with it.
  assert.doesNotMatch(html, /data-feishu-provision/, 'no app creation panel');
  assert.doesNotMatch(html, /provisionCreate/, 'no create button');
  assert.doesNotMatch(html, /appSecret/, 'no secret field');
  assert.doesNotMatch(html, /logLevel/, 'no SDK log level');
  // Exactly one CLI setting: the directory override.
  assert.match(html, />binDir</);
  assert.match(html, /binDirHint/);
  assert.ok(
    html.indexOf('data-feishu-account-source') < html.indexOf('>binDir<'),
    'the explanation sits above the CLI setting',
  );
});

test('the permissions section follows the connection section with the effective scopes', async () => {
  const html = await renderSettingsSection();

  assert.match(html, /data-feishu-permissions="idle"/);
  assert.match(html, /permissionsTitle/);
  assert.match(html, /permissionsIntro/);
  assert.match(html, /permissionsCheck/);
  // One localised label per effective requirement.
  for (const key of [
    'scopeMessageSend',
    'scopeMessageReceiveP2p',
    'scopeMessageReceiveGroupAt',
    'scopeChatRead',
    'scopeCardWrite',
    'scopeResourceDownload',
  ]) {
    assert.match(html, new RegExp(key), `the permission panel renders ${key}`);
  }
  // Required and optional badges are shown next to the labels.
  assert.match(html, /permissionsRequiredBadge/);
  assert.match(html, /permissionsOptionalBadge/);
  // Before the first check no row claims a state.
  assert.match(html, /data-feishu-scope-status="unknown"/);
  assert.doesNotMatch(html, /data-feishu-scope-status="granted"/);
  // Group-wide reception is only required when mention-only mode is off.
  assert.doesNotMatch(html, /scopeMessageReceiveGroupAll/);
  // The panel sits after the connection section.
  assert.ok(
    html.indexOf('data-feishu-bridge-status') < html.indexOf('data-feishu-permissions'),
    'the permissions panel follows the connection section',
  );
});

test('the permission rows follow the form feature flags', async () => {
  const values = defaultValues();
  values.access.requireMentionInGroup = false;
  values.attachments.enabled = false;
  const html = await renderSettingsSection(values);

  // Turning off "only react to @-mentions" adds the group-wide read scope...
  assert.match(html, /scopeMessageReceiveGroupAll/);
  assert.match(html, /scopeMessageReceiveGroupAt/);
  // ...and disabling attachments drops the optional resource-download scope.
  assert.doesNotMatch(html, /scopeResourceDownload/);
});

test('the reaction section exposes the three emoji_type fields after attachments', async () => {
  const html = await renderSettingsSection();

  // The section sits with the other behaviour sections, after inbound attachments
  // and before the save button: reactions are a per-turn behaviour, not a card
  // look-and-feel option, so they must not be hidden behind "advanced".
  assert.match(html, />reaction</, 'the reaction section title renders');
  assert.ok(
    html.indexOf('>attachments<') < html.indexOf('>reaction<'),
    'the reaction section follows the attachments section',
  );
  assert.ok(html.indexOf('>reaction<') < html.indexOf('>save<'), 'the reaction section precedes the save button');

  for (const key of [
    'reactionEnabled',
    'reactionHint',
    'reactionTyping',
    'reactionTypingHint',
    'reactionDone',
    'reactionDoneHint',
    'reactionFailed',
    'reactionFailedHint',
  ]) {
    assert.match(html, new RegExp(key), `the reaction section renders ${key}`);
  }

  // The Host defaults are shown in the inputs, with the identifiers as
  // placeholders so an empty draft still suggests a valid value.
  assert.match(html, /<input[^>]*type="text"[^>]*value="Typing"/);
  assert.match(html, /<input[^>]*type="text"[^>]*value="DONE"/);
  assert.match(html, /<input[^>]*type="text"[^>]*value="PETRIFIED"/);
  assert.match(html, /placeholder="Typing"/);
  assert.match(html, /placeholder="DONE"/);
  assert.match(html, /placeholder="PETRIFIED"/);
});

test('the reaction section binds the toggle and the three text fields to the draft', async () => {
  const values = defaultValues();
  values.reaction = { enabled: false, typing: 'CheckMark', done: 'THUMBSUP', failed: 'SAD' };
  const html = await renderSettingsSection(values);

  // The stored identifiers reach the inputs verbatim, not just their defaults.
  assert.match(html, /<input[^>]*type="text"[^>]*value="CheckMark"/);
  assert.match(html, /<input[^>]*type="text"[^>]*value="THUMBSUP"/);
  assert.match(html, /<input[^>]*type="text"[^>]*value="SAD"/);
  assert.doesNotMatch(html, /<input[^>]*type="text"[^>]*value="PETRIFIED"/, 'the stored failure mark replaces the default');

  // One fewer checked box when reaction.enabled is off; every other toggle keeps
  // its own state, so the switch is bound to reaction.enabled alone.
  const checked = (markup) => (markup.match(/checked=""/g) ?? []).length;
  const enabledHtml = await renderSettingsSection();
  assert.equal(checked(html), checked(enabledHtml) - 1);
});

test('the reaction labels exist in both languages and name the emoji_type contract', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const { ctx, dictionaries } = fakeContext({ form, catalog: null, strings: {} });
  plugin.apply(ctx);

  const { en, zh } = dictionaries['settings.feishu-agent'];
  for (const [language, dict] of [['en', en], ['zh', zh]]) {
    for (const key of [
      'reaction',
      'reactionEnabled',
      'reactionHint',
      'reactionTyping',
      'reactionTypingHint',
      'reactionDone',
      'reactionDoneHint',
      'reactionFailed',
      'reactionFailedHint',
    ]) {
      assert.equal(typeof dict[key], 'string', `${language} declares ${key}`);
    }
    // The explanatory hint names the identifier contract and all three defaults,
    // so an operator knows a Unicode emoji will not work and what falls back.
    assert.match(dict.reactionHint, /emoji_type/, `${language} hint names emoji_type`);
    for (const identifier of ['Typing', 'DONE', 'PETRIFIED']) {
      assert.match(dict.reactionHint, new RegExp(identifier), `${language} hint names ${identifier}`);
    }
    assert.match(dict.reactionTypingHint, /Typing/);
    assert.match(dict.reactionDoneHint, /DONE/);
    assert.match(dict.reactionFailedHint, /PETRIFIED/);
    assert.match(dict.reactionTypingHint, /emoji_type/);
  }
});

test('the settings body is split into tabs, with the connection tab open', async () => {
  const html = await renderSettingsSection();

  // One tab per settings group, and exactly one selected.
  assert.match(html, /role="tablist"/);
  assert.match(html, /aria-label="settingsTabs"/);
  assert.equal((html.match(/role="tab"/g) || []).length, 5);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 5);
  assert.equal((html.match(/aria-selected="true"/g) || []).length, 1);
  assert.match(html, /id="feishu-agent-tab-connection-[^"]*"[^>]*aria-selected="true"/);
  for (const key of ['tabConnection', 'tabPermissions', 'tabSession', 'tabCard', 'tabInteraction']) {
    assert.match(html, new RegExp('>' + key + '<'), 'the bar renders ' + key);
  }

  // Only the open tab contributes height; the rest stay mounted (and hidden)
  // so switching tabs keeps unsaved edits without making the page a long scroll.
  assert.equal((html.match(/hidden=""/g) || []).length, 4);
  assert.match(html, /id="feishu-agent-panel-connection-[^"]*"/);
  assert.match(html, /id="feishu-agent-panel-card-[^"]*"/);
  assert.match(html, /id="feishu-agent-panel-interaction-[^"]*"/);
  // The save row lives outside the panels, so it is reachable from every tab.
  assert.ok(html.indexOf('>save<') > html.indexOf('id="feishu-agent-panel-interaction'));
});

test('the account-source note and the CLI field exist in both languages', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const { ctx, dictionaries } = fakeContext({ form, catalog: null, strings: {} });
  plugin.apply(ctx);

  const { en, zh } = dictionaries['settings.feishu-agent'];
  const keys = [
    'accountSourceTitle',
    'accountSourceBody',
    'accountSourceOpen',
    'binDir',
    'binDirHint',
    'statusNoCli',
    'statusSignedOut',
    'statusBusTaken',
    'statusCli',
  ];
  for (const [language, dict] of [['en', en], ['zh', zh]]) {
    for (const key of keys) {
      assert.equal(typeof dict[key], 'string', language + ' declares ' + key);
      assert.ok(dict[key].length > 0, language + ' ' + key + ' is not empty');
    }
  }
  // The note has to say where the account lives, or it only removes a field.
  assert.match(en.accountSourceBody, /dsh-feishu/, 'the English note names the connector');
  assert.match(zh.accountSourceBody, /dsh-feishu/, 'the Chinese note names the connector');
  // The removed surface must stay removed: a stale key would render a field
  // with no Host setting behind it.
  for (const [language, dict] of [['en', en], ['zh', zh]]) {
    for (const removed of ['appId', 'appSecret', 'logLevel', 'provisionTitle', 'provisionCreate']) {
      assert.equal(dict[removed], undefined, language + ' no longer declares ' + removed);
    }
  }
});

test('the tab labels exist in both languages', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const { ctx, dictionaries } = fakeContext({ form, catalog: null, strings: {} });
  plugin.apply(ctx);

  const { en, zh } = dictionaries['settings.feishu-agent'];
  for (const [language, dict] of [['en', en], ['zh', zh]]) {
    for (const key of ['settingsTabs', 'tabConnection', 'tabPermissions', 'tabSession', 'tabCard', 'tabInteraction']) {
      assert.equal(typeof dict[key], 'string', language + ' declares ' + key);
    }
  }
});


test('the access section offers the refusal list, with the allowlist guard in open mode', async () => {
  const plugin = await loadClientPlugin();
  const openValues = defaultValues();
  const form = snapshotStore(formSnapshot(openValues));
  const catalog = snapshotStore({ status: 'ready', models: null, presets: null, error: null });
  const { ctx, registrations } = fakeContext({ form, catalog, strings: {} });
  plugin.apply(ctx);
  const section = registrations.find((entry) => entry.options.name === 'settings.section');
  const inject = section.options.inject();

  const renderPage = () =>
    renderToStaticMarkup(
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

  // Open mode: no refusals are recorded, and the page says so instead of
  // showing an empty list that looks broken.
  const open = renderPage();
  assert.match(open, /accessEventsOnlyAllowlist/);
  assert.doesNotMatch(open, /data-feishu-access-events/);

  // Allowlist mode: the panel takes over, and the two textareas stay below it.
  openValues.access.mode = 'allowlist';
  form.set(formSnapshot(openValues));
  const listed = renderPage();
  // Server rendering never runs the fetch effect, so the panel is in its first
  // frame: a placeholder, not the "nobody was refused" claim.
  assert.match(listed, />loading</, 'the panel renders its loading state');
  assert.match(listed, /allowUsersHint/, 'the manual allow lists stay editable');
});

test('the refusal panel strings exist in both languages', async () => {
  const plugin = await loadClientPlugin();
  const form = snapshotStore(formSnapshot(defaultValues()));
  const { ctx, dictionaries } = fakeContext({ form, catalog: null, strings: {} });
  plugin.apply(ctx);
  const { en, zh } = dictionaries['settings.feishu-agent'];
  const keys = [
    'accessEventsHint',
    'accessEventsEmpty',
    'accessEventsRefresh',
    'accessEventsClear',
    'accessEventsUnavailable',
    'accessEventsOnlyAllowlist',
    'accessEventGroup',
    'accessEventP2p',
    'accessEventCount',
    'accessEventChat',
    'accessEventReasonChat',
    'accessEventReasonSender',
    'accessEventReasonUser',
    'accessAllow',
    'accessDismiss',
    'accessAllowed',
    'accessAllowAlready',
  ];
  for (const [language, dict] of [['en', en], ['zh', zh]]) {
    for (const key of keys) {
      assert.equal(typeof dict[key], 'string', language + ' declares ' + key);
      assert.ok(dict[key].length > 0, language + ' ' + key + ' is not empty');
    }
  }
});
