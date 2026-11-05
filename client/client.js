window.__ModuleLoader__.load({
  id: "dsh-feishu-agent",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client/index.jsx
var index_exports = {};
__export(index_exports, {
  default: () => index_default
});
module.exports = __toCommonJS(index_exports);
var import_react = __toESM(require("react"), 1);

// client/feishu-logo.js
var FEISHU_LOGO_DATA_URI = "data:image/png;base64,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";

// client/save-ops.js
var UI_ONLY_KEYS = /* @__PURE__ */ new Set(["secret", "clearSecret"]);
var SECRET_PATH = ["connection", "appSecret"];
function buildSaveOps(draft, secretInput = "") {
  const ops = [];
  for (const [key, value] of Object.entries(draft ?? {})) {
    if (UI_ONLY_KEYS.has(key)) continue;
    const path = String(key).split(".").filter((part) => part.length > 0);
    if (path.length === 0) continue;
    if (value === void 0) continue;
    ops.push({ op: "set", path, value });
  }
  if (typeof secretInput === "string" && secretInput.length > 0) {
    ops.push({ op: "set", path: [...SECRET_PATH], value: secretInput });
  }
  if (draft?.clearSecret === true) {
    ops.push({ op: "set", path: [...SECRET_PATH], value: "" });
  }
  return ops;
}

// client/index.jsx
var h = import_react.default.createElement;
var ENTRY_ID = "feishu-agent";
var NS = "settings.feishu-agent";
var EN = {
  title: "Feishu agent",
  description: "Connect Feishu over the long connection. Private chats and group @-mentions start sessions; every request gets a live progress card.",
  connection: "Connection",
  appId: "App ID",
  appIdHint: "From Feishu Open Platform \u2192 Credentials. `env:FEISHU_APP_ID` reads the environment.",
  appSecret: "App secret",
  appSecretHint: "Leave blank to keep the stored secret. Set it to replace, or clear it explicitly.",
  appSecretStored: "A secret is stored.",
  appSecretClear: "Clear stored secret",
  domain: "Domain",
  domainFeishu: "Feishu (China)",
  domainLark: "Lark (international)",
  logLevel: "SDK log level",
  debug: "Log every event",
  access: "Access",
  mode: "Who may trigger",
  modeOpen: "Anyone who can reach the bot",
  modeAllowlist: "Only the listed users and chats",
  allowUsers: "Allowed users",
  allowUsersHint: "One open_id per line (ou_\u2026). `feishu:` prefix is accepted.",
  allowChats: "Allowed group chats",
  allowChatsHint: "One chat id per line (oc_\u2026). A listed chat admits every member.",
  requireMention: "Only react to group @-mentions",
  session: "New session defaults",
  workspace: "Workspace",
  workspaceHint: "Absolute directory. Empty uses the DSH default workspace.",
  model: "Model",
  modelHint: "Empty follows the DSH default model.",
  reasoningEffort: "Thinking effort",
  reasoningEffortHint: "Empty uses the adapter default. Users can switch per session with /thinking.",
  agentPreset: "Agent preset",
  agentPresetHint: "Empty uses the deployment default. A PTC preset exposes run_code sub-calls in the card.",
  followDefault: "Follow the DSH default",
  loadingChoices: "Loading choices\u2026",
  catalogUnavailable: "The model catalog could not be read, so provider, model and preset are typed by hand.",
  notAvailable: "not currently available",
  modelHintGrouped: "Grouped by provider; choosing a model also records its provider.",
  reasoningEffortHintFallback: "The selected model does not advertise a thinking level; the usual values are offered.",
  presetBroken: "cannot compose a session",
  idleTimeoutMin: "Release after (minutes idle)",
  idleTimeoutHint: "0 keeps conversations until the process exits.",
  maxSessions: "Maximum live sessions",
  busyMode: "When a message arrives mid-turn",
  busySteer: "Insert into the running turn (steer)",
  busyQueue: "Queue for the next turn",
  busyReject: "Reject and tell the user",
  agentPromptSection: "Feishu-only prompt",
  agentPrompt: "Extra instructions",
  agentPromptHint: "Appended only to Agents this plugin creates, never to other DSH sessions. Edits apply to the next turn. Use it for calling conventions.",
  card: "Card",
  showTools: "Show the tool-call panel",
  showThinking: "Show the thinking panel",
  toolsExpanded: "Open the tool panel expanded",
  thinkingExpanded: "Open the thinking panel expanded",
  thinkingMaxChars: "Thinking characters kept",
  toolMaxChars: "Tool detail characters kept",
  updateIntervalMs: "Minimum update interval (ms)",
  updateIntervalHint: "Feishu rate-limits card writes; 900 ms is a safe floor.",
  showFooter: "Show the duration and token footer",
  runningTemplate: "Header colour while running",
  successTemplate: "Header colour on success",
  partialTemplate: "Header colour on a partial result",
  failedTemplate: "Header colour on failure",
  stoppedTemplate: "Header colour when stopped",
  template: "Template",
  templateHint: "A built-in name (`ticket`, `minimal`) or a JSON file path under the plugin directory.",
  templateInline: "Inline template JSON",
  templateInlineHint: "When non-empty this overrides the named template. Sections: ticket, progress, thinking, tools, result, footer.",
  interaction: "Approvals and questions",
  forwardApprovals: "Ask for tool approval on a card",
  forwardQuestions: "Ask questions on a card",
  answerTimeoutSec: "Wait before failing closed (seconds)",
  attachments: "Inbound attachments",
  attachmentsEnabled: "Save inbound images and files into the workspace",
  attachmentsHint: "Downloading attachments needs the im:resource scope, which requires administrator approval.",
  attachmentsDirectory: "Inbox directory (workspace-relative)",
  maxBytes: "Maximum attachment size (bytes)",
  save: "Save",
  saving: "Saving\u2026",
  saved: "Saved",
  saveFailed: "The Host rejected the change.",
  saveRejected: "The Host rejected the change (no reason was reported).",
  readOnly: "This profile stores settings read-only.",
  loading: "Loading\u2026",
  unavailable: "This plugin is not active in the current profile.",
  showAdvanced: "Show advanced",
  hideAdvanced: "Hide advanced",
  colorBlue: "Blue",
  colorGreen: "Green",
  colorOrange: "Orange",
  colorRed: "Red",
  colorGrey: "Grey",
  colorYellow: "Yellow",
  colorTurquoise: "Turquoise",
  colorViolet: "Violet",
  colorPurple: "Purple",
  colorIndigo: "Indigo",
  colorCarmine: "Carmine",
  colorWathet: "Wathet"
};
var ZH = {
  title: "\u98DE\u4E66 Agent",
  description: "\u901A\u8FC7\u957F\u8FDE\u63A5\u63A5\u5165\u98DE\u4E66\u3002\u79C1\u804A\u4E0E\u7FA4\u804A @ \u90FD\u4F1A\u5F00\u542F\u4F1A\u8BDD\uFF0C\u6BCF\u6761\u8BF7\u6C42\u5F97\u5230\u4E00\u5F20\u5B9E\u65F6\u66F4\u65B0\u7684\u8FDB\u5EA6\u5361\u7247\u3002",
  connection: "\u8FDE\u63A5",
  appId: "App ID",
  appIdHint: "\u5728\u98DE\u4E66\u5F00\u653E\u5E73\u53F0 \u2192 \u51ED\u8BC1\u4E0E\u57FA\u7840\u4FE1\u606F \u67E5\u770B\u3002\u586B `env:FEISHU_APP_ID` \u8868\u793A\u8BFB\u73AF\u5883\u53D8\u91CF\u3002",
  appSecret: "App Secret",
  appSecretHint: "\u7559\u7A7A\u8868\u793A\u4FDD\u6301\u5DF2\u4FDD\u5B58\u7684\u5BC6\u94A5\uFF1B\u586B\u5199\u5219\u66FF\u6362\uFF0C\u6E05\u7A7A\u9700\u663E\u5F0F\u64CD\u4F5C\u3002",
  appSecretStored: "\u5DF2\u4FDD\u5B58\u5BC6\u94A5\u3002",
  appSecretClear: "\u6E05\u9664\u5DF2\u4FDD\u5B58\u7684\u5BC6\u94A5",
  domain: "\u57DF\u540D",
  domainFeishu: "\u98DE\u4E66\uFF08\u4E2D\u56FD\uFF09",
  domainLark: "Lark\uFF08\u56FD\u9645\uFF09",
  logLevel: "SDK \u65E5\u5FD7\u7EA7\u522B",
  debug: "\u8BB0\u5F55\u6BCF\u4E2A\u4E8B\u4EF6",
  access: "\u8BBF\u95EE\u63A7\u5236",
  mode: "\u8C01\u53EF\u4EE5\u89E6\u53D1",
  modeOpen: "\u4EFB\u4F55\u80FD\u7528\u673A\u5668\u4EBA\u7684\u4EBA",
  modeAllowlist: "\u4EC5\u767D\u540D\u5355\u4E2D\u7684\u7528\u6237\u4E0E\u7FA4",
  allowUsers: "\u5141\u8BB8\u7684\u7528\u6237",
  allowUsersHint: "\u6BCF\u884C\u4E00\u4E2A open_id\uFF08ou_\u2026\uFF09\uFF0C\u4E5F\u63A5\u53D7 `feishu:` \u524D\u7F00\u3002",
  allowChats: "\u5141\u8BB8\u7684\u7FA4",
  allowChatsHint: "\u6BCF\u884C\u4E00\u4E2A chat_id\uFF08oc_\u2026\uFF09\u3002\u5217\u5165\u7684\u7FA4\u5BF9\u6240\u6709\u6210\u5458\u5F00\u653E\u3002",
  requireMention: "\u7FA4\u91CC\u53EA\u54CD\u5E94 @ \u673A\u5668\u4EBA",
  session: "\u65B0\u4F1A\u8BDD\u9ED8\u8BA4\u503C",
  workspace: "\u5DE5\u4F5C\u533A",
  workspaceHint: "\u7EDD\u5BF9\u8DEF\u5F84\u3002\u7559\u7A7A\u4F7F\u7528 DSH \u9ED8\u8BA4\u5DE5\u4F5C\u533A\u3002",
  model: "\u6A21\u578B",
  modelHint: "\u7559\u7A7A\u8DDF\u968F DSH \u9ED8\u8BA4\u6A21\u578B\u3002",
  reasoningEffort: "\u601D\u8003\u5F3A\u5EA6",
  reasoningEffortHint: "\u7559\u7A7A\u4F7F\u7528\u9002\u914D\u5668\u9ED8\u8BA4\u3002\u7528\u6237\u53EF\u7528 /thinking \u6309\u4F1A\u8BDD\u5207\u6362\u3002",
  agentPreset: "Agent Preset",
  agentPresetHint: "\u7559\u7A7A\u4F7F\u7528\u90E8\u7F72\u9ED8\u8BA4\u3002PTC \u7C7B preset \u4F1A\u5728\u5361\u7247\u91CC\u5C55\u5F00 run_code \u5B50\u8C03\u7528\u3002",
  followDefault: "\u8DDF\u968F DSH \u9ED8\u8BA4",
  loadingChoices: "\u6B63\u5728\u52A0\u8F7D\u53EF\u9009\u9879\u2026",
  catalogUnavailable: "\u8BFB\u4E0D\u5230\u6A21\u578B\u76EE\u5F55\uFF0CProvider / \u6A21\u578B / Preset \u6539\u4E3A\u624B\u52A8\u586B\u5199",
  notAvailable: "\u5F53\u524D\u4E0D\u53EF\u7528",
  modelHintGrouped: "\u6309 Provider \u5206\u7EC4\uFF1B\u9009\u4E2D\u6A21\u578B\u4F1A\u540C\u65F6\u8BB0\u5F55\u5B83\u7684 Provider\u3002",
  reasoningEffortHintFallback: "\u6240\u9009\u6A21\u578B\u6CA1\u6709\u58F0\u660E\u601D\u8003\u6863\u4F4D\uFF0C\u8FD9\u91CC\u7ED9\u51FA\u5E38\u89C1\u53D6\u503C\u3002",
  presetBroken: "\u65E0\u6CD5\u7EC4\u6210\u4F1A\u8BDD",
  idleTimeoutMin: "\u7A7A\u95F2\u91CA\u653E\uFF08\u5206\u949F\uFF09",
  idleTimeoutHint: "0 \u8868\u793A\u8FDB\u7A0B\u9000\u51FA\u524D\u4E0D\u91CA\u653E\u3002",
  maxSessions: "\u6700\u5927\u5E76\u53D1\u4F1A\u8BDD\u6570",
  busyMode: "\u6267\u884C\u4E2D\u53C8\u6536\u5230\u6D88\u606F\u65F6",
  busySteer: "\u63D2\u5165\u5F53\u524D\u4EFB\u52A1\uFF08steer\uFF09",
  busyQueue: "\u6392\u961F\u5230\u4E0B\u4E00\u8F6E",
  busyReject: "\u62D2\u6536\u5E76\u63D0\u793A",
  agentPromptSection: "\u4EC5\u98DE\u4E66 Agent \u542F\u7528",
  agentPrompt: "\u9644\u52A0\u63D0\u793A\u8BCD",
  agentPromptHint: "\u53EA\u6CE8\u5165\u5230\u672C\u63D2\u4EF6\u521B\u5EFA\u7684 Agent\uFF0C\u4E0D\u4F1A\u5F71\u54CD DSH \u5176\u4ED6\u4F1A\u8BDD\uFF1B\u4FEE\u6539\u540E\u4E0B\u4E00\u8F6E\u751F\u6548\u3002\u9002\u5408\u5199\u8C03\u7528\u7EA6\u5B9A\u3002",
  card: "\u5361\u7247",
  showTools: "\u663E\u793A\u5DE5\u5177\u8C03\u7528\u9762\u677F",
  showThinking: "\u663E\u793A\u601D\u8003\u6458\u8981\u9762\u677F",
  toolsExpanded: "\u5DE5\u5177\u9762\u677F\u9ED8\u8BA4\u5C55\u5F00",
  thinkingExpanded: "\u601D\u8003\u9762\u677F\u9ED8\u8BA4\u5C55\u5F00",
  thinkingMaxChars: "\u4FDD\u7559\u7684\u601D\u8003\u5B57\u7B26\u6570",
  toolMaxChars: "\u4FDD\u7559\u7684\u5DE5\u5177\u8BE6\u60C5\u5B57\u7B26\u6570",
  updateIntervalMs: "\u6700\u5C0F\u66F4\u65B0\u95F4\u9694\uFF08\u6BEB\u79D2\uFF09",
  updateIntervalHint: "\u98DE\u4E66\u5BF9\u5361\u7247\u5199\u5165\u6709\u9650\u6D41\uFF0C900ms \u662F\u5B89\u5168\u4E0B\u9650\u3002",
  showFooter: "\u663E\u793A\u8017\u65F6\u4E0E token \u9875\u811A",
  runningTemplate: "\u6267\u884C\u4E2D\u6807\u9898\u989C\u8272",
  successTemplate: "\u6210\u529F\u6807\u9898\u989C\u8272",
  partialTemplate: "\u90E8\u5206\u7ED3\u8BBA\u6807\u9898\u989C\u8272",
  failedTemplate: "\u5931\u8D25\u6807\u9898\u989C\u8272",
  stoppedTemplate: "\u505C\u6B62\u6807\u9898\u989C\u8272",
  template: "\u6A21\u677F",
  templateHint: "\u5185\u7F6E\u540D\uFF08`ticket`\u3001`minimal`\uFF09\u6216\u63D2\u4EF6\u76EE\u5F55\u4E0B\u7684 JSON \u6587\u4EF6\u8DEF\u5F84\u3002",
  templateInline: "\u5185\u8054\u6A21\u677F JSON",
  templateInlineHint: "\u975E\u7A7A\u65F6\u8986\u76D6\u4E0A\u9762\u7684\u547D\u540D\u6A21\u677F\u3002\u53EF\u7528\u533A\u5757\uFF1Aticket\u3001progress\u3001thinking\u3001tools\u3001result\u3001footer\u3002",
  interaction: "\u5BA1\u6279\u4E0E\u63D0\u95EE",
  forwardApprovals: "\u5DE5\u5177\u5BA1\u6279\u53D1\u5361\u7247\u8BE2\u95EE",
  forwardQuestions: "\u53CD\u95EE\u53D1\u5361\u7247\u8BE2\u95EE",
  answerTimeoutSec: "\u8D85\u65F6\u5931\u8D25\u5173\u95ED\uFF08\u79D2\uFF09",
  attachments: "\u5165\u7AD9\u9644\u4EF6",
  attachmentsEnabled: "\u628A\u5165\u7AD9\u56FE\u7247\u4E0E\u6587\u4EF6\u4FDD\u5B58\u5230\u5DE5\u4F5C\u533A",
  attachmentsHint: "\u4E0B\u8F7D\u9644\u4EF6\u9700\u8981 im:resource \u6743\u9650\uFF0C\u5C5E\u4E8E\u9700\u8981\u7BA1\u7406\u5458\u5BA1\u6279\u7684\u6743\u9650\u3002",
  attachmentsDirectory: "\u6536\u4EF6\u76EE\u5F55\uFF08\u76F8\u5BF9\u5DE5\u4F5C\u533A\uFF09",
  maxBytes: "\u9644\u4EF6\u5927\u5C0F\u4E0A\u9650\uFF08\u5B57\u8282\uFF09",
  save: "\u4FDD\u5B58",
  saving: "\u4FDD\u5B58\u4E2D\u2026",
  saved: "\u5DF2\u4FDD\u5B58",
  saveFailed: "Host \u62D2\u7EDD\u4E86\u8FD9\u6B21\u4FEE\u6539\u3002",
  saveRejected: "Host \u62D2\u7EDD\u4E86\u8FD9\u6B21\u4FEE\u6539\uFF08\u672A\u7ED9\u51FA\u539F\u56E0\uFF09\u3002",
  readOnly: "\u5F53\u524D\u914D\u7F6E\u4E3A\u53EA\u8BFB\u3002",
  loading: "\u52A0\u8F7D\u4E2D\u2026",
  unavailable: "\u8BE5\u63D2\u4EF6\u672A\u5728\u5F53\u524D profile \u4E2D\u542F\u7528\u3002",
  showAdvanced: "\u663E\u793A\u9AD8\u7EA7\u9879",
  hideAdvanced: "\u6536\u8D77\u9AD8\u7EA7\u9879",
  colorBlue: "\u84DD\u8272",
  colorGreen: "\u7EFF\u8272",
  colorOrange: "\u6A59\u8272",
  colorRed: "\u7EA2\u8272",
  colorGrey: "\u7070\u8272",
  colorYellow: "\u9EC4\u8272",
  colorTurquoise: "\u9752\u8272",
  colorViolet: "\u7D2B\u7F57\u5170",
  colorPurple: "\u7D2B\u8272",
  colorIndigo: "\u975B\u84DD",
  colorCarmine: "\u6D0B\u7EA2",
  colorWathet: "\u6D45\u84DD"
};
var TEMPLATE_COLORS = [
  ["blue", "colorBlue"],
  ["green", "colorGreen"],
  ["orange", "colorOrange"],
  ["red", "colorRed"],
  ["grey", "colorGrey"],
  ["yellow", "colorYellow"],
  ["turquoise", "colorTurquoise"],
  ["violet", "colorViolet"],
  ["purple", "colorPurple"],
  ["indigo", "colorIndigo"],
  ["carmine", "colorCarmine"],
  ["wathet", "colorWathet"]
];
var inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  height: 32,
  padding: "0 10px",
  borderRadius: 8,
  border: "1px solid var(--dsw-alias-border-l1)",
  background: "var(--dsw-alias-bg-layer-2)",
  color: "var(--dsw-alias-label-primary)",
  font: "inherit",
  fontSize: 13
};
var textareaStyle = { ...inputStyle, height: "auto", minHeight: 64, padding: "8px 10px", resize: "vertical", lineHeight: "20px" };
function read(section, path, fallback) {
  let current = section;
  for (const key of path) {
    if (current === null || typeof current !== "object") return fallback;
    current = current[key];
  }
  return current === void 0 ? fallback : current;
}
function Field({ label, hint, children }) {
  return h(
    "div",
    { style: { display: "flex", flexDirection: "column", gap: 4, marginBottom: 14 } },
    h("div", { style: { color: "var(--dsw-alias-label-primary)", fontSize: 13, fontWeight: 500 } }, label),
    children,
    hint ? h("div", { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12, lineHeight: "18px" } }, hint) : null
  );
}
function Toggle({ label, checked, onChange, disabled }) {
  return h(
    "label",
    {
      style: {
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "8px 0",
        cursor: disabled ? "not-allowed" : "pointer",
        fontSize: 13,
        color: "var(--dsw-alias-label-primary)"
      }
    },
    h("input", {
      type: "checkbox",
      checked: checked === true,
      disabled,
      onChange: (event) => onChange(event.target.checked),
      style: { width: 16, height: 16, accentColor: "var(--dsw-alias-brand-primary)" }
    }),
    label
  );
}
function Section({ title, children }) {
  return h(
    "section",
    { style: { marginBottom: 28 } },
    h(
      "h3",
      {
        style: {
          margin: "0 0 12px",
          fontSize: 14,
          fontWeight: 600,
          color: "var(--dsw-alias-label-primary)",
          paddingBottom: 8,
          borderBottom: "0.5px solid var(--dsw-alias-border-l2)"
        }
      },
      title
    ),
    children
  );
}
var pluginSources = { form: null, catalog: null, settings: null };
var EMPTY_STORE = { getSnapshot: () => null, subscribe: () => () => {
} };
function useStoreSnapshot(store) {
  const source = store ?? EMPTY_STORE;
  const subscribe = import_react.default.useCallback((listener) => source.subscribe(listener), [source]);
  const getSnapshot = import_react.default.useCallback(() => source.getSnapshot(), [source]);
  return import_react.default.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
function usePageSources(props) {
  const configStore = props.configForm ?? pluginSources.form ?? null;
  const catalogStore = props.catalogStore ?? pluginSources.catalog?.store ?? null;
  const subscribedState = useStoreSnapshot(configStore);
  const subscribedCatalog = useStoreSnapshot(catalogStore);
  const [fallbackState, setFallbackState] = import_react.default.useState(
    () => configStore ? null : typeof props.peekConfig === "function" ? props.peekConfig() : null
  );
  const [fallbackCatalog, setFallbackCatalog] = import_react.default.useState(
    () => catalogStore ? null : typeof props.peekCatalog === "function" ? props.peekCatalog() : pluginSources.catalog?.store.getSnapshot() ?? null
  );
  import_react.default.useEffect(() => {
    if (configStore) return;
    if (typeof props.peekConfig === "function") setFallbackState(props.peekConfig());
  }, [configStore]);
  const loadCatalog = typeof props.loadCatalog === "function" ? props.loadCatalog : pluginSources.catalog?.load;
  const peekCatalog = typeof props.peekCatalog === "function" ? props.peekCatalog : () => pluginSources.catalog?.store.getSnapshot() ?? null;
  import_react.default.useEffect(() => {
    if (typeof loadCatalog !== "function") return;
    let cancelled = false;
    Promise.resolve(loadCatalog()).then(
      () => {
        if (!cancelled) setFallbackCatalog(peekCatalog());
      },
      () => {
      }
    );
    return () => {
      cancelled = true;
    };
  }, [catalogStore, loadCatalog]);
  const refresh = import_react.default.useCallback(() => {
    if (typeof props.peekConfig === "function") setFallbackState(props.peekConfig());
  }, []);
  return {
    state: subscribedState ?? fallbackState,
    catalog: subscribedCatalog ?? fallbackCatalog,
    refresh
  };
}
function createStore(initial) {
  let value = initial;
  const listeners = /* @__PURE__ */ new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      value = next;
      for (const listener of [...listeners]) listener();
    }
  };
}
function createCatalog({ models, presets }) {
  const store = createStore({ status: "idle", models: null, presets: null, error: null });
  const faces = { models, presets };
  let inflight = null;
  const call = async (kind, method) => {
    try {
      const target = faces[kind];
      const fn = target?.[method];
      if (typeof fn !== "function") return { ok: false, reason: `${kind} has no ${method}` };
      const response = await fn.call(target);
      if (response && response.ok === false) {
        return { ok: false, reason: `${response.error?.code ?? "error"}: ${response.error?.message ?? ""}` };
      }
      return { ok: true, value: response?.value ?? response };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  };
  const load = () => {
    if (inflight) return inflight;
    if (store.getSnapshot().status === "ready") return Promise.resolve();
    store.set({ ...store.getSnapshot(), status: "loading", error: null });
    inflight = Promise.all([call("models", "modelCatalog"), call("presets", "list")]).then(([modelsResult, presetsResult]) => {
      const failures = [modelsResult, presetsResult].filter((entry) => !entry.ok).map((entry) => entry.reason);
      store.set({
        status: "ready",
        models: modelsResult.ok ? modelsResult.value : null,
        presets: presetsResult.ok ? presetsResult.value?.presets ?? null : null,
        error: failures.length > 0 ? failures.join("; ") : null
      });
    }).finally(() => {
      inflight = null;
    });
    return inflight;
  };
  return { store, load };
}
var PageBoundary = class extends import_react.default.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error !== null) {
      const message = this.state.error instanceof Error ? this.state.error.message : String(this.state.error);
      return h(
        "div",
        { role: "alert", style: { padding: 16, color: "var(--dsw-alias-state-error-primary)", fontSize: 12 } },
        `Feishu agent settings failed to render: ${message}`
      );
    }
    return this.props.children;
  }
};
function FeishuAgentBody({ state, mutate, t, catalog, loadCatalog, onSaved, settings }) {
  const [advanced, setAdvanced] = import_react.default.useState(false);
  const [draft, setDraft] = import_react.default.useState({});
  const [busy, setBusy] = import_react.default.useState(false);
  const [failed, setFailed] = import_react.default.useState(false);
  const [savedAt, setSavedAt] = import_react.default.useState(0);
  const [saveError, setSaveError] = import_react.default.useState("");
  import_react.default.useEffect(() => {
    if (typeof loadCatalog === "function") loadCatalog();
  }, []);
  if (!state) return null;
  if (state.status === "unavailable") {
    return h("div", { style: { padding: 16, fontSize: 13, color: "var(--dsw-alias-label-secondary)" } }, t("unavailable"));
  }
  if (state.status === "loading" || state.value === void 0) {
    return h("div", { style: { padding: 16, fontSize: 13, color: "var(--dsw-alias-label-secondary)" } }, t("loading"));
  }
  const value = state.value ?? {};
  const writable = state.writable !== false;
  const secretStored = read(value, ["connection", "appSecret"], "") !== "";
  const secretInput = draft.secret ?? "";
  const edit = (path, next) => {
    setDraft((current2) => ({ ...current2, [path.join(".")]: next }));
    setFailed(false);
  };
  const current = (path, fallback) => {
    const key = path.join(".");
    return key in draft ? draft[key] : read(value, path, fallback);
  };
  const onSave = async () => {
    setBusy(true);
    setFailed(false);
    setSaveError("");
    try {
      const ops = buildSaveOps(draft, secretInput);
      if (ops.length === 0) {
        setSavedAt(Date.now());
        return;
      }
      if (settings && typeof settings.mutate === "function") {
        const result = await settings.mutate(ENTRY_ID, ops, state.revision);
        if (result && result.ok === false) {
          setSaveError(`${result.error?.code ?? "error"}\uFF1A${result.error?.message ?? ""}`);
          setFailed(true);
          return;
        }
      } else {
        const accepted = await mutate(ops);
        if (!accepted) {
          setSaveError(t("saveRejected"));
          setFailed(true);
          return;
        }
      }
      setDraft({});
      setSavedAt(Date.now());
      if (typeof onSaved === "function") onSaved();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const disabled = busy || !writable;
  const textField = (path, label, hint, extra = {}) => h(
    Field,
    { label, hint },
    h("input", {
      type: "text",
      value: String(current(path, "") ?? ""),
      disabled,
      placeholder: extra.placeholder,
      onChange: (event) => edit(path, event.target.value),
      style: inputStyle
    })
  );
  const textAreaField = (path, label, hint, rows = 4) => h(
    Field,
    { label, hint },
    h("textarea", {
      value: String(current(path, "") ?? ""),
      disabled,
      rows,
      onChange: (event) => edit(path, event.target.value),
      style: { ...inputStyle, height: "auto", resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }
    })
  );
  const numberField = (path, label, hint) => h(
    Field,
    { label, hint },
    h("input", {
      type: "number",
      value: Number(current(path, 0) ?? 0),
      disabled,
      min: 0,
      onChange: (event) => edit(path, Number(event.target.value)),
      style: inputStyle
    })
  );
  const listField = (path, label, hint) => h(
    Field,
    { label, hint },
    h("textarea", {
      value: (Array.isArray(current(path, [])) ? current(path, []) : []).join("\n"),
      disabled,
      placeholder: "ou_xxxxxxxx",
      onChange: (event) => edit(
        path,
        event.target.value.split("\n").map((line) => line.trim()).filter((line) => line.length > 0)
      ),
      style: textareaStyle
    })
  );
  const selectField = (path, label, options, hint) => h(
    Field,
    { label, hint },
    h(
      "select",
      {
        value: String(current(path, options[0][0]) ?? options[0][0]),
        disabled,
        onChange: (event) => edit(path, event.target.value),
        style: inputStyle
      },
      ...options.map(([optionValue, optionLabel]) => h("option", { key: optionValue, value: optionValue }, t(optionLabel)))
    )
  );
  const modelCatalog = catalog?.models ?? null;
  const presetRoster = catalog?.presets ?? null;
  const hasCatalog = catalog !== null && catalog !== void 0;
  const catalogReady = !hasCatalog || catalog.status === "ready";
  const loadingField = (label, hint) => h(
    Field,
    { label, hint },
    h(
      "select",
      { disabled: true, style: inputStyle },
      h("option", { value: "" }, t("loadingChoices"))
    )
  );
  const selectedProvider = String(current(["session", "provider"], "") ?? "");
  const selectedModel = String(current(["session", "model"], "") ?? "");
  const groups = Array.isArray(modelCatalog) ? [] : modelCatalog?.groups ?? [];
  const findModel = (provider, model) => {
    for (const group of groups) {
      if (provider && group.id !== provider) continue;
      const entry = (group.models ?? []).find((candidate) => candidate.id === model);
      if (entry) return { provider: group.id, entry };
    }
    return null;
  };
  const modelField = () => {
    if (!Array.isArray(modelCatalog?.groups)) {
      return catalogReady ? textField(["session", "model"], t("model"), t("modelHint")) : loadingField(t("model"), t("modelHint"));
    }
    const SEP = "\0";
    const options = [h("option", { key: "__default", value: "" }, t("followDefault"))];
    for (const group of groups) {
      const models = group.models ?? [];
      if (models.length === 0) continue;
      options.push(
        h(
          "optgroup",
          { key: group.id, label: group.name || group.id },
          ...models.map(
            (model) => h("option", { key: `${group.id}:${model.id}`, value: `${group.id}${SEP}${model.id}` }, model.name || model.id)
          )
        )
      );
    }
    let value2 = "";
    if (selectedProvider && selectedModel) {
      value2 = `${selectedProvider}${SEP}${selectedModel}`;
      const known = groups.some(
        (group) => group.id === selectedProvider && (group.models ?? []).some((model) => model.id === selectedModel)
      );
      if (!known) {
        options.push(
          h("option", { key: "__stale", value: value2 }, `${selectedProvider} / ${selectedModel}\uFF08${t("notAvailable")}\uFF09`)
        );
      }
    } else if (selectedModel) {
      const match = findModel("", selectedModel);
      if (match) value2 = `${match.provider}${SEP}${selectedModel}`;
      else options.push(h("option", { key: "__stale", value: "" }, `${selectedModel}\uFF08${t("notAvailable")}\uFF09`));
    } else if (selectedProvider && !groups.some((group) => group.id === selectedProvider)) {
      options.push(h("option", { key: "__stale", value: "" }, `${selectedProvider} / \u2014\uFF08${t("notAvailable")}\uFF09`));
    }
    const onChange = (event) => {
      const raw = event.target.value;
      if (raw === "") {
        setDraft((currentDraft) => ({ ...currentDraft, "session.provider": "", "session.model": "" }));
        setFailed(false);
        return;
      }
      const [provider, model] = raw.split(SEP);
      setDraft((currentDraft) => ({ ...currentDraft, "session.provider": provider, "session.model": model }));
      setFailed(false);
    };
    return h(
      Field,
      { label: t("model"), hint: t("modelHintGrouped") },
      h("select", { value: value2, disabled, onChange, style: inputStyle }, ...options)
    );
  };
  const effortField = () => {
    const match = findModel(selectedProvider, selectedModel);
    const advertised = match?.entry?.reasoning?.efforts;
    const options = [["", t("followDefault")]];
    if (Array.isArray(advertised) && advertised.length > 0) {
      for (const effort of advertised) options.push([effort.id, effort.name || effort.id]);
    } else {
      for (const id of ["low", "medium", "high", "xhigh", "max"]) options.push([id, id]);
    }
    const currentEffort = String(current(["session", "reasoningEffort"], "") ?? "");
    if (currentEffort && !options.some(([value2]) => value2 === currentEffort)) {
      options.push([currentEffort, `${currentEffort}\uFF08${t("notAvailable")}\uFF09`]);
    }
    return h(
      Field,
      { label: t("reasoningEffort"), hint: Array.isArray(advertised) && advertised.length > 0 ? t("reasoningEffortHint") : t("reasoningEffortHintFallback") },
      h(
        "select",
        {
          value: currentEffort,
          disabled,
          onChange: (event) => edit(["session", "reasoningEffort"], event.target.value),
          style: inputStyle
        },
        ...options.map(([value2, label]) => h("option", { key: value2, value: value2 }, label))
      )
    );
  };
  const presetField = () => {
    if (!Array.isArray(presetRoster)) {
      return catalogReady ? textField(["session", "agentPreset"], t("agentPreset"), t("agentPresetHint")) : loadingField(t("agentPreset"), t("agentPresetHint"));
    }
    const options = [["", t("followDefault")]];
    for (const preset of presetRoster) {
      const label = preset.name && preset.name !== preset.id ? `${preset.name}\uFF08${preset.id}\uFF09` : preset.id;
      options.push([preset.id, preset.broken ? `${label} \u2014 ${t("presetBroken")}` : label]);
    }
    const currentPreset = String(current(["session", "agentPreset"], "") ?? "");
    if (currentPreset && !presetRoster.some((preset) => preset.id === currentPreset)) {
      options.push([currentPreset, `${currentPreset}\uFF08${t("notAvailable")}\uFF09`]);
    }
    return h(
      Field,
      { label: t("agentPreset"), hint: t("agentPresetHint") },
      h(
        "select",
        {
          value: currentPreset,
          disabled,
          onChange: (event) => edit(["session", "agentPreset"], event.target.value),
          style: inputStyle
        },
        ...options.map(([value2, label]) => h("option", { key: value2, value: value2 }, label))
      )
    );
  };
  const colorOptions = TEMPLATE_COLORS.map(([color, key]) => [color, key]);
  return h(
    "div",
    { "data-feishu-agent-page": "1", style: { padding: "4px 0 24px" } },
    h(
      "div",
      { style: { marginBottom: 20 } },
      h("h2", { style: { margin: "0 0 6px", fontSize: 16, fontWeight: 600, color: "var(--dsw-alias-label-primary)" } }, t("title")),
      h("p", { style: { margin: 0, fontSize: 13, lineHeight: "20px", color: "var(--dsw-alias-label-secondary)" } }, t("description"))
    ),
    h(
      Section,
      { title: t("connection") },
      textField(["connection", "appId"], t("appId"), t("appIdHint")),
      h(
        Field,
        { label: t("appSecret"), hint: t("appSecretHint") },
        h("input", {
          type: "password",
          value: secretInput,
          disabled,
          placeholder: secretStored ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\uFF08" + t("appSecretStored") + "\uFF09" : "",
          autoComplete: "new-password",
          onChange: (event) => {
            setDraft((currentDraft) => ({ ...currentDraft, secret: event.target.value, clearSecret: false }));
            setFailed(false);
          },
          style: inputStyle
        }),
        secretStored ? h(
          "label",
          { style: { display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "var(--dsw-alias-label-secondary)" } },
          h("input", {
            type: "checkbox",
            checked: draft.clearSecret === true,
            disabled,
            onChange: (event) => {
              setDraft((currentDraft) => ({ ...currentDraft, clearSecret: event.target.checked, secret: "" }));
              setFailed(false);
            }
          }),
          t("appSecretClear")
        ) : null
      ),
      selectField(["connection", "domain"], t("domain"), [
        ["feishu", "domainFeishu"],
        ["lark", "domainLark"]
      ]),
      h(
        "div",
        { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 } },
        selectField(["connection", "logLevel"], t("logLevel"), [
          ["error", "error"],
          ["warn", "warn"],
          ["info", "info"],
          ["debug", "debug"]
        ]),
        h(Toggle, {
          label: t("debug"),
          checked: current(["connection", "debug"], false) === true,
          disabled,
          onChange: (next) => edit(["connection", "debug"], next)
        })
      )
    ),
    h(
      Section,
      { title: t("access") },
      selectField(["access", "mode"], t("mode"), [
        ["open", "modeOpen"],
        ["allowlist", "modeAllowlist"]
      ]),
      String(current(["access", "mode"], "open")) === "allowlist" ? h(
        "div",
        null,
        listField(["access", "allowUsers"], t("allowUsers"), t("allowUsersHint")),
        listField(["access", "allowChats"], t("allowChats"), t("allowChatsHint"))
      ) : null,
      h(Toggle, {
        label: t("requireMention"),
        checked: current(["access", "requireMentionInGroup"], true) === true,
        disabled,
        onChange: (next) => edit(["access", "requireMentionInGroup"], next)
      })
    ),
    h(
      Section,
      { title: t("session") },
      textField(["session", "workspace"], t("workspace"), t("workspaceHint"), { placeholder: "/home/me/Projects/foo" }),
      modelField(),
      effortField(),
      presetField(),
      catalog?.error ? h(
        "div",
        {
          role: "status",
          style: { marginBottom: 14, fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" }
        },
        `${t("catalogUnavailable")}\uFF08${catalog.error}\uFF09`
      ) : null,
      h(
        "div",
        { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 } },
        numberField(["session", "idleTimeoutMin"], t("idleTimeoutMin"), t("idleTimeoutHint")),
        numberField(["session", "maxSessions"], t("maxSessions"))
      ),
      selectField(["session", "busyMode"], t("busyMode"), [
        ["steer", "busySteer"],
        ["queue", "busyQueue"],
        ["reject", "busyReject"]
      ])
    ),
    h(
      Section,
      { title: t("agentPromptSection") },
      textAreaField(["session", "prompt"], t("agentPrompt"), t("agentPromptHint"), 5)
    ),
    h(
      Section,
      { title: t("card") },
      h(Toggle, {
        label: t("showTools"),
        checked: current(["card", "showTools"], true) === true,
        disabled,
        onChange: (next) => edit(["card", "showTools"], next)
      }),
      h(Toggle, {
        label: t("showThinking"),
        checked: current(["card", "showThinking"], true) === true,
        disabled,
        onChange: (next) => edit(["card", "showThinking"], next)
      }),
      h(Toggle, {
        label: t("showFooter"),
        checked: current(["card", "showFooter"], true) === true,
        disabled,
        onChange: (next) => edit(["card", "showFooter"], next)
      }),
      h(Toggle, {
        label: t("showAdvanced"),
        checked: advanced,
        onChange: setAdvanced
      }),
      advanced ? h(
        "div",
        { style: { marginTop: 8 } },
        textField(["card", "template"], t("template"), t("templateHint"), { placeholder: "ticket" }),
        h(
          Field,
          { label: t("templateInline"), hint: t("templateInlineHint") },
          h("textarea", {
            value: String(current(["card", "templateInline"], "") ?? ""),
            disabled,
            onChange: (event) => edit(["card", "templateInline"], event.target.value),
            style: { ...textareaStyle, minHeight: 120, fontFamily: "ui-monospace, monospace", fontSize: 12 }
          })
        ),
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 } },
          selectField(["card", "runningTemplate"], t("runningTemplate"), colorOptions),
          selectField(["card", "successTemplate"], t("successTemplate"), colorOptions),
          selectField(["card", "partialTemplate"], t("partialTemplate"), colorOptions),
          selectField(["card", "failedTemplate"], t("failedTemplate"), colorOptions),
          selectField(["card", "stoppedTemplate"], t("stoppedTemplate"), colorOptions)
        ),
        h(Toggle, {
          label: t("toolsExpanded"),
          checked: current(["card", "toolsExpanded"], false) === true,
          disabled,
          onChange: (next) => edit(["card", "toolsExpanded"], next)
        }),
        h(Toggle, {
          label: t("thinkingExpanded"),
          checked: current(["card", "thinkingExpanded"], false) === true,
          disabled,
          onChange: (next) => edit(["card", "thinkingExpanded"], next)
        }),
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 } },
          numberField(["card", "thinkingMaxChars"], t("thinkingMaxChars")),
          numberField(["card", "toolMaxChars"], t("toolMaxChars")),
          numberField(["card", "updateIntervalMs"], t("updateIntervalMs"), t("updateIntervalHint"))
        )
      ) : null
    ),
    h(
      Section,
      { title: t("interaction") },
      h(Toggle, {
        label: t("forwardApprovals"),
        checked: current(["interaction", "forwardApprovals"], true) === true,
        disabled,
        onChange: (next) => edit(["interaction", "forwardApprovals"], next)
      }),
      h(Toggle, {
        label: t("forwardQuestions"),
        checked: current(["interaction", "forwardQuestions"], true) === true,
        disabled,
        onChange: (next) => edit(["interaction", "forwardQuestions"], next)
      }),
      numberField(["interaction", "answerTimeoutSec"], t("answerTimeoutSec"))
    ),
    h(
      Section,
      { title: t("attachments") },
      h(Toggle, {
        label: t("attachmentsEnabled"),
        checked: current(["attachments", "enabled"], true) === true,
        disabled,
        onChange: (next) => edit(["attachments", "enabled"], next)
      }),
      h("p", { style: { margin: "0 0 12px", fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" } }, t("attachmentsHint")),
      textField(["attachments", "directory"], t("attachmentsDirectory")),
      numberField(["attachments", "maxBytes"], t("maxBytes"))
    ),
    h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 12, marginTop: 8 } },
      h(
        "button",
        {
          type: "button",
          disabled: disabled || Object.keys(draft).length === 0,
          onClick: onSave,
          style: {
            height: 32,
            padding: "0 16px",
            borderRadius: 8,
            border: "none",
            background: "var(--dsw-alias-brand-primary)",
            color: "#fff",
            fontSize: 13,
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.6 : 1
          }
        },
        busy ? t("saving") : t("save")
      ),
      failed ? h(
        "span",
        { role: "alert", style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary)" } },
        saveError || t("saveFailed")
      ) : !writable ? h("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, t("readOnly")) : savedAt > 0 ? h("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, t("saved")) : null
    )
  );
}
function PluginRowConfigPage(props) {
  const t = typeof props.t === "function" ? props.t : (key) => key;
  const form = props.form;
  const { state, catalog, refresh } = usePageSources(props);
  if (props.view === "summary") {
    return h("div", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, t("description"));
  }
  const resolvedState = state ?? (form ? form.state : null);
  const mutate = typeof props.mutate === "function" ? props.mutate : form?.mutate ?? ((ops) => pluginSources.form?.mutate(ops));
  if (!resolvedState || typeof mutate !== "function") {
    return h("div", { style: { padding: 16, fontSize: 13, color: "var(--dsw-alias-label-secondary)" } }, t("unavailable"));
  }
  return h(PageBoundary, null, h(FeishuAgentBody, {
    state: resolvedState,
    mutate,
    t,
    catalog,
    loadCatalog: props.loadCatalog,
    onSaved: refresh,
    settings: pluginSources.settings
  }));
}
function SettingsSectionPage(props) {
  const t = typeof props.t === "function" ? props.t : (key) => key;
  const { state, catalog, refresh } = usePageSources(props);
  const mutate = typeof props.mutate === "function" ? props.mutate : (ops) => pluginSources.form?.mutate(ops);
  if (!state || typeof mutate !== "function") {
    return h("div", { style: { padding: 16, fontSize: 13, color: "var(--dsw-alias-label-secondary)" } }, t("unavailable"));
  }
  return h(PageBoundary, null, h(FeishuAgentBody, {
    state,
    mutate,
    t,
    catalog,
    loadCatalog: props.loadCatalog,
    onSaved: refresh,
    settings: pluginSources.settings
  }));
}
var TITLE_MARKER = "\u98DE\u4E66";
function FeishuGlyph({ size = 14 }) {
  return h("img", {
    src: FEISHU_LOGO_DATA_URI,
    width: size,
    height: size,
    alt: "",
    "aria-hidden": "true",
    draggable: false,
    style: { display: "block", objectFit: "contain" }
  });
}
function SessionRowLeading(props) {
  const sessionId = props.sessionId;
  const title = props.useSessions(
    (list) => list?.byId?.[sessionId]?.title ?? list?.byId?.[sessionId]?.displayTitle ?? null
  );
  if (typeof title !== "string" || !title.startsWith(TITLE_MARKER)) return null;
  return h(FeishuGlyph);
}
var index_default = {
  // `remote` and its two namespaces are separate Cordis services: the container
  // alone cannot read a namespace, and a runtime ctx.inject never resolves one.
  // Both namespaces ship with the web-app bundle, so they are static deps here.
  inject: ["slots", "configForms", "locale", "remote", "remote.session", "remote.agentPresets", "remote.settings"],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), "feishu-agent: settings dictionaries");
    const form = ctx.configForms.get(ENTRY_ID);
    const catalog = createCatalog({
      models: ctx.remote.session,
      presets: ctx.remote.agentPresets
    });
    pluginSources.form = form;
    pluginSources.catalog = catalog;
    pluginSources.settings = ctx.remote.settings;
    ctx.effect(
      () => ctx.configForms.whileServed(
        [ENTRY_ID],
        () => ctx.slots.inject(
          "plugins.row.config",
          () => ctx.slots.register(
            {
              name: "plugins.row.config",
              key: `dsh-feishu-agent#${ENTRY_ID}`,
              locale: NS,
              inject: () => ({
                configForm: form,
                peekConfig: () => form.getSnapshot(),
                catalogStore: catalog.store,
                peekCatalog: () => catalog.store.getSnapshot(),
                loadCatalog: catalog.load,
                mutate: (ops) => form.mutate(ops)
              })
            },
            PluginRowConfigPage
          )
        )
      ),
      "feishu-agent: plugin row config page"
    );
    ctx.effect(
      () => ctx.slots.inject(
        "sidebar.session.row.leading",
        () => ctx.slots.register(
          { name: "sidebar.session.row.leading", id: "feishu-agent-source", order: 10, locale: NS },
          SessionRowLeading
        )
      ),
      "feishu-agent: session row leading mark"
    );
    ctx.effect(
      () => ctx.configForms.whileServed(
        [ENTRY_ID],
        () => ctx.slots.inject(
          "settings.section",
          () => ctx.slots.register(
            {
              name: "settings.section",
              id: ENTRY_ID,
              order: 22,
              label: () => ctx.locale.resolveText({ zh: "\u98DE\u4E66 Agent", en: "Feishu agent" }),
              locale: NS,
              inject: () => ({
                configForm: form,
                peekConfig: () => form.getSnapshot(),
                catalogStore: catalog.store,
                peekCatalog: () => catalog.store.getSnapshot(),
                loadCatalog: catalog.load,
                mutate: (ops) => form.mutate(ops)
              })
            },
            SettingsSectionPage
          )
        )
      ),
      "feishu-agent: settings section"
    );
  }
};

    return module.exports.default ?? module.exports;
  }
});
