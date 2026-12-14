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
var FEISHU_LOGO_DATA_URI = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAALvElEQVR42u1be3BU1Rn/fefcu5tNdjcJIRAeBhQRAYMIiKi0i8iMI6PVKptqRUdHrEUdHat20A5zs1JxxKrY6XSkah+Cre5WsNWpraIkAxQU6ABiBCQRkEcC5P3Y7O495+sfm2hoE7KvAApnZmdnZ+/e/d7f7/y+cwnJLUrgGu7hWu7ht3yC+3Zd3/09FRkyohD6EP50WZSOIU50U8K3d6Ul/7dZ8bSMQN8h5fvUS/bidcZ3c4kzJexT0lHgzFjHpYI8gzzfYxRQt/eU8z7ILDMp3WcABwAGEeOMXpYl+jsKKF3vW7W17ln5rolOGzJCKq1UkszsIpPCWY66y+H4nIhsy7JEIBDQ/WUAI9Vf+zkoQ1Sq6nSd7xHlfPdYYz0MpcFSAsypVRWOV+JIJKILHK7KX9TuvjEw+IIqi1kEiPRJbQkJeZ9ZlAE8e9+WeRsRfq4hFvGgIxIDCZkWlGAQvG4aR869q/PGTh3q8RyzAOoPI4h0jBAg0mUAvTdyysuLvCOuuzAn7wt43CYBWkhDkJCpvaQk0doe2yXskXc27P4DA6hEqD86FaVdAwBg8ubN5pYpU2JVNTWD56nDH6xHR0m0sdEmEganEZqslZ1fWGj8KJZ160vDS97wM8sQkcqkATJSZbdMmRLzM8tRRUW1H7kmfm8yO1/PGpBvsFY2pZwFAAkpGpqb9IeR5ueZ2RMqK2MwU6ZTICO9NkSkLGZBA6hp6/BJc6/RrhWewkKDWcfSMIKgSIz3usSQOw7tCIhAQPsRymRr5IznlcUsAgByhNRzDm1fvkqE5zYfOxYjEianlgqapaBictTvy71wJA0e3BbvMhkBSZRxoBEg0gxwm14oQkMm3D5bu5bnFBSYzNpONQpgK1WT4yjwxw7fC4B95eUZQ56J4QBmSsbiRMTMDGKIt6nkjun7N9Ear2euamq2IWTS2IOIRDQcRjXxfcz8IgHKsixROX48IdQdnABBv19TMrImjkpZBALJ9WFmJgqFhKO0VE3dt+mDjQ41S9U32EzCSKEj8MBsLz0kBl+5cOToDX3WLp9lWDPKdB8yEyWoiCAinYoRLGYRKCsDP/bYoJK6zz7YYbdfROGIZpFE+jEArW1ZNMC4yZ3z7Dvekp+/vKF2yJ5Pqsd+uqfBbGgMc2Gem8ZfkGtfNXPs9mtK8o+GIyphHNC794h4SzWPWF6Ov9kx3PKbe2mnz2KjIkB20kYg0ssO7iheHGvavi/S7iFbEVMCDtAAnAQYYHFY0YWb7WO5FW3Vx6L2WK2lJ2oztGZIIeAwAUPo5jyP84vRI/M3XDw674/F2VVb/b2nRe8CdAm95yse/bMV2N3WjkM3XIqrH/wB7bQsNgLJG8EIENmPHqz84Z+oZeXRhvoTA6WuiUC2gNwbhesfTXBsagO3MtjpAKsowFoTgYkIzAxmEEgIEgYMw0TRQDcmjfHMfm3xrPf8/qAMhUpV0l0gAgAx2LXNGPrPrVj97Ft8USBAts9iI8nuYPt4jfHCsHGrptvm81kFAwzoXjqDBmAQYBBcbzUgzzqErNXNoChDuMAGosqUYNMQQkohhSAppZCmIYRpgCViUSLA7VQrrrsuu7xTeZ16FwAMsqEP12PYut1Yv+Ij/sncmfQmfGygAgpIrOpWYIYCB+VKXLLg4r0fT9vuzr6CWsPH14POkKc2DfdLR+H8uA2cLcAeCWgGNIj/n8z9JmgYrGCaIwY5Kze8fvN9RBSOp3OPRZNFEqVYSILaexje19fhjSf/zHNFBdkAyLISvA8RW/AzEcXme4ruGQIjwoZk6qroncqLJgXvkpq48l4Rx6uK+8SsREDM1lyQ78L1vuKHiajFZ60xTtQWkwVC0hTQB45Ar/0Cyx9fzs8zgwMB0v5gYrRYgEj7eI0xf+DIysvgXOj0eiSz1scrXwtzV0dceZU4WGcN23DmyGEDjJWL7p/2vs9nGRWBq+y0ePKekJnTAB05BlW+Ew8/sAyrm5gLQqWkfBYbnMBmpULMtMEsVo2Y/FxJh66EwynJSVo0KnifqYFR1QF2dyqfBFawNYu8HKFmTTlnkQZoxowynfagoBcjkGlAtrVAbdyDmfOWYMuLK9lXESCbiLjPaGCGHyEiIn2DLHhoUK4bXB9D7pIaGNWRpJWPy8TKcGSLYYMcb5c9NG2b3x9MCLOkvBdgBgwByTGo3Ycx4t1tWLNgBT/NzFmhUlLwszxRNISoVI2zgo6FI8asHv1l+I3cZe1C7ulQqSgPAmwFynNL+/uTzlmkOXGEm9ZmiOOFR5qAPlIPrP0cC+5Yio2vvs8+ESLVFQ3/a4j4Z7+sDJRGn3p105w66/BU+VmTZo8USIXu0J3eL3S8vbjT+z30/P6bBjEgTAlqb4H96X5c/Oa/sebBV/iVHVVcHCqNG+Lr+uCzDCLiLEdIzX38X/ev+HtVqKa1/TxyKIJOgZ4jQOm496+69NykvA+ADGRoMQAhYEBD19aBGtpx94E63PzECl7y1G34NRG1UQAAYG/YXjP46Ze3/L7iPw2zmxobtcMUYE5xa86whekyhheaqxY9MHl7L4gPJ28eSPFoUBGo3QeRV16JxXOewbYnXrMf3Lx575DbHgneN/+X67au21o/u6W5UTkcQnCKcggiRKO2GDbIjbtKpz2ZpPeR1lwgkdrgIHC4FbqqHaOOtsoXN+8qfPLL/UNzjxzcBaHblJQOyUyd+11OkiMQsGNROyd3kHH55DHL5l1/TtLe7/eJMAMkBKQB6OZmqCNt2bne4VfqkRNu5PzhU6Xh9EKrKLQdAbOOQznq43wGEUAC2u7QbHiMqZMnfblswbhHbWWJYNCvT4sI6KlIStHVrlmY2QNQMOIy5A2dhHDTAbTVVyHcfAh2tDU+FSEZn61036xyHCtrFQOxZsoepidOmoWbrvXcQkStfj9LSmFwclIMcHzNJrDmOK8pTbgHngv3wHMR6wijo+UQwk1foaO1BnakGdqOfY2DiQSE4USOpwimd7R9fslYc/p5ePhOH32Syvb8VBmgux0ABrQdV9BwuOApHAVP4SiomI1YRxPsSDOUHQERQZrZcLhyAdMby82HOWW4/t1Tt8ulvjSUB9D3nt7hAPdy0DGDwynECY1ONUgacLoLkOUp6G4yjsRge70wJxTpZUvukj9Vc1iWl0F1ttf+YYXD7TCITsYJEjruiFYnw9P5DesOGygqEuakYix7rlN5DiIpBjg5VriTCmdmz+wAqg/UYYDTADNDnsxzLErD1gRjUC4wfSweWzyXfhVRLJjBlIHhiDgReeEPsiSilgkjsWzoEIioDckMuxd2JdMzexVVYJcHxtjh2Hv9Jfi+dWtceSAzyidAizNZDCoD8OxbuPfjKiw82IghbS2AKaEEQXAGawPF4ZC2FYTDBcrLgh5XjN8uvRtlRFSXCiOdpgG6zxCJmXnwwhVY9Ol+3H6kFVnt7fHWLAVYxOuE4BSV1hrQgHRkAd4soHgg3rn6IjwzdyatBwB/kGWoNKOjcSR1Rqi7ANuqecwrH2JOTR3mH2vHsLYIEI0ArAAi2IK+Ni91K21gArOO/xczwAypCeRwAllOwGOiYVQRyieNwgv3zKK1CoDPYqO8DIr66cRYUgckmJmoFAKhuCGY2bv0XczYcxA31zTiiuY2nB8lIBLrJHA1EIvE44wZEBIwHfE/dBiASUBeNhq8OVg7egjKf3wt/nKem2q4k7C1OM4h9me5SemEiGWxqBwP6h6SzGz+dSPGbqvGxFgU02qbkdPUAu+gfJS0hsGuLJC2UdfSgZ3FhdDCgfXjhmPHnTNQLYmO6G9OX0m/H+iPcD/RUbkUaTGmYJAl/D1zgNQ5V2RmYmaRZfZ6J5EooXpKU6AvY5QBhDKI8i72txLclS5dVcBnxXHEDACV48FBf/pg5pRFQOIdpOuF0/bU+Okm3FkDnF0nyfvibBSc4Y/MiDPMCISzj83hjHx2kFIJCTrNnxVORnFOJyf65aHkk+htzmTVP9Vp0QM73SNhnbCD/guVdnfMfh6uBQAAAABJRU5ErkJggg==";

// client/save-ops.js
var UI_ONLY_KEYS = /* @__PURE__ */ new Set(["secret", "clearSecret"]);
function buildSaveOps(draft) {
  const ops = [];
  for (const [key, value] of Object.entries(draft ?? {})) {
    if (UI_ONLY_KEYS.has(key)) continue;
    const path = String(key).split(".").filter((part) => part.length > 0);
    if (path.length === 0) continue;
    if (value === void 0) continue;
    ops.push({ op: "set", path, value });
  }
  return ops;
}

// client/status-api.js
var API_PATH = "api/feishu-agent";
var DEFAULT_TIMEOUT_MS = 15e3;
var ApiRequestError = class extends Error {
  /**
   * @param {string} message - human-readable reason.
   * @param {{ code?: string, status?: number|null, details?: unknown }} [options] - failure metadata.
   */
  constructor(message, { code = "request-failed", status = null, details = null } = {}) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
};
function apiBase() {
  try {
    if (typeof document === "undefined" || document === null) return "/api/feishu-agent";
    const base = document.baseURI;
    if (typeof base !== "string" || base === "") return "/api/feishu-agent";
    const resolved = new URL(API_PATH, base).pathname;
    return resolved.endsWith("/") ? resolved.slice(0, -1) : resolved;
  } catch {
    return "/api/feishu-agent";
  }
}
function normalizePath(path) {
  const value = String(path ?? "");
  if (value === "") return "";
  return value.startsWith("/") ? value : `/${value}`;
}
function failureFromPayload(payload, status, bodyText) {
  const failure = payload !== null && typeof payload === "object" ? payload.error : null;
  if (typeof failure === "string" && failure !== "") {
    return new ApiRequestError(failure, { code: `http-${status}`, status, details: null });
  }
  const code = failure !== null && typeof failure === "object" && typeof failure.code === "string" && failure.code !== "" ? failure.code : `http-${status}`;
  const reported = failure !== null && typeof failure === "object" && typeof failure.message === "string" ? failure.message : "";
  const fallback = bodyText.trim() !== "" && payload === null ? `HTTP ${status}: ${bodyText.trim().slice(0, 200)}` : `HTTP ${status}`;
  const details = failure !== null && typeof failure === "object" ? failure.details ?? null : null;
  return new ApiRequestError(reported !== "" ? reported : fallback, { code, status, details });
}
async function requestApi(path, options = {}) {
  const method = typeof options.method === "string" && options.method !== "" ? options.method : "GET";
  const timeoutMs = typeof options.timeoutMs === "number" && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? (typeof globalThis.fetch === "function" ? globalThis.fetch : null);
  if (typeof fetchImpl !== "function") {
    throw new ApiRequestError("No fetch implementation is available for the Settings API.", {
      code: "fetch-unavailable",
      status: null
    });
  }
  const url = `${apiBase()}${normalizePath(path)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method,
      credentials: "same-origin",
      redirect: "error",
      headers: { accept: "application/json" },
      signal: controller.signal
    });
    const bodyText = response !== null && typeof response === "object" && typeof response.text === "function" ? await response.text() : "";
    let payload = null;
    if (typeof bodyText === "string" && bodyText !== "") {
      try {
        payload = JSON.parse(bodyText);
      } catch {
        payload = null;
      }
    }
    const status = response !== null && typeof response === "object" && typeof response.status === "number" ? response.status : 200;
    const ok = response !== null && typeof response === "object" && typeof response.ok === "boolean" ? response.ok : status >= 200 && status < 300;
    if (!ok) throw failureFromPayload(payload, status, typeof bodyText === "string" ? bodyText : "");
    if (payload === null) {
      if (typeof bodyText === "string" && bodyText.trim() === "") return null;
      throw new ApiRequestError("The Settings API returned a non-JSON response.", {
        code: "invalid-response",
        status
      });
    }
    if (typeof payload === "object" && payload !== null && payload.ok === false) {
      throw failureFromPayload(payload, status, "");
    }
    if (typeof payload === "object" && payload !== null && "value" in payload) return payload.value;
    return payload;
  } catch (cause) {
    if (cause instanceof ApiRequestError) throw cause;
    if (controller.signal.aborted) {
      throw new ApiRequestError(`The Settings API did not answer within ${timeoutMs} ms.`, {
        code: "timeout",
        status: null
      });
    }
    throw new ApiRequestError(cause instanceof Error ? cause.message : String(cause), {
      code: "network-error",
      status: null
    });
  } finally {
    clearTimeout(timer);
  }
}
function fetchStatus(options = {}) {
  return requestApi("/status", { ...options, method: "GET" });
}
function checkPermissions(options = {}) {
  return requestApi("/permissions/check", { timeoutMs: 3e4, ...options, method: "POST" });
}
function applyPermissions(options = {}) {
  return requestApi("/permissions/apply", { timeoutMs: 3e4, ...options, method: "POST" });
}
function reconnectBridge(options = {}) {
  return requestApi("/reconnect", { timeoutMs: 3e4, ...options, method: "POST" });
}
function fetchAccessEvents(options = {}) {
  return requestApi("/access/events", { ...options, method: "GET" });
}
function allowAccessEvent(id, options = {}) {
  const query = new URLSearchParams({ id: String(id ?? "") });
  return requestApi(`/access/allow?${query.toString()}`, { timeoutMs: 2e4, ...options, method: "POST" });
}
function dismissAccessEvent(id, options = {}) {
  const query = new URLSearchParams({ id: String(id ?? "") });
  return requestApi(`/access/dismiss?${query.toString()}`, { ...options, method: "POST" });
}
function clearAccessEvents(options = {}) {
  return requestApi("/access/clear", { ...options, method: "POST" });
}

// lib/card/template.js
var SECTIONS = ["activity", "ticket", "progress", "thinking", "tools", "result", "footer"];
var PLACEHOLDERS = [
  "title",
  "status",
  "statusIcon",
  "subtitle",
  "template",
  "model",
  "workspace",
  "sessionShort",
  "elapsed",
  "footer",
  "result",
  "progress",
  "ticket"
];
function defaultTemplate() {
  return {
    schema: "2.0",
    config: {
      update_multi: true,
      streaming_mode: false,
      // Fill the message column: a triage conclusion is a paragraph, and the
      // default width wraps it into a tall narrow block.
      width_mode: "fill",
      summary: { content: "{{title}}" }
    },
    header: {
      title: { tag: "plain_text", content: "{{title}}" },
      subtitle: { tag: "plain_text", content: "{{subtitle}}" },
      template: "{{template}}"
    },
    body: {
      elements: [
        { tag: "markdown", id: "activity", content: "" },
        { tag: "markdown", id: "ticket", content: "" },
        { tag: "collapsible_panel", id: "thinking", expanded: false, header: { title: { tag: "markdown", content: "\u{1F4AD} \u601D\u8003\u6458\u8981" } }, elements: [] },
        { tag: "collapsible_panel", id: "tools", expanded: false, header: { title: { tag: "markdown", content: "\u{1F527} \u5DE5\u5177\u8C03\u7528" } }, elements: [] },
        { tag: "markdown", id: "result", content: "" },
        {
          tag: "div",
          id: "footer",
          text: { tag: "plain_text", content: "", text_size: "notation", text_color: "grey" }
        }
      ]
    }
  };
}

// lib/card/guide.js
var PLACEHOLDER_DOCS = [
  {
    name: "title",
    summary: "\u6807\u9898\uFF1A\u72B6\u6001\u56FE\u6807 + \u72B6\u6001\u8BCD + \u6458\u8981\uFF08\u8FD0\u884C\u4E2D\u662F\u8BF7\u6C42\u9996\u884C\uFF0C\u7ED3\u675F\u540E\u662F\u7ED3\u8BBA\u6458\u8981\uFF09",
    example: "\u2705 \u5DF2\u5B8C\u6210 \xB7 \u652F\u4ED8\u56DE\u8C03\u8D85\u65F6\u6392\u67E5"
  },
  {
    name: "status",
    summary: "\u72B6\u6001\u8BCD",
    example: "\u5DF2\u5B8C\u6210"
  },
  {
    name: "statusIcon",
    summary: "\u72B6\u6001\u56FE\u6807",
    example: "\u2705"
  },
  {
    name: "subtitle",
    summary: "\u526F\u6807\u9898\uFF1A\u8FD0\u884C\u4E2D\u662F\u4F1A\u8BDD\u77ED ID\uFF0C\u7ED3\u675F\u540E\u662F\u9644\u6CE8\uFF08\u5982\u505C\u6B62\u539F\u56E0\uFF09\uFF0C\u591A\u6570\u65F6\u5019\u4E3A\u7A7A",
    example: "\u4F1A\u8BDD a1b2c3d4e5f6"
  },
  {
    name: "template",
    summary: '\u5F53\u524D\u72B6\u6001\u5BF9\u5E94\u7684\u6807\u9898\u989C\u8272\u540D\uFF0C\u76F4\u63A5\u7528 `"template": "{{template}}"` \u5373\u53EF\u968F\u72B6\u6001\u53D8\u8272',
    example: "green"
  },
  {
    name: "model",
    summary: "\u672C\u8F6E\u4F7F\u7528\u7684\u6A21\u578B\u6807\u8BC6\uFF0C\u53EF\u80FD\u4E3A\u7A7A",
    example: "deepseek-chat"
  },
  {
    name: "workspace",
    summary: "\u4F1A\u8BDD\u5DE5\u4F5C\u533A\u7684\u5B8C\u6574\u8DEF\u5F84",
    example: "/home/me/Projects/foo"
  },
  {
    name: "sessionShort",
    summary: "DSH \u4F1A\u8BDD ID \u7684\u672B\u5C3E 12 \u4F4D",
    example: "a1b2c3d4e5f6"
  },
  {
    name: "elapsed",
    summary: "\u672C\u8F6E\u5DF2\u8017\u65F6\uFF0C\u968F\u5361\u7247\u66F4\u65B0",
    example: "1m 12s"
  },
  {
    name: "footer",
    summary: "\u7EAF\u6587\u672C\u9875\u811A\uFF1A\u8017\u65F6 \xB7 \u672C\u8F6E\u7D2F\u8BA1 token\uFF08\u2191\u8F93\u5165 \u2193\u8F93\u51FA\uFF09\xB7 \u7F13\u5B58\u547D\u4E2D\u7387 \xB7 \u6A21\u578B \xB7 \u5DE5\u4F5C\u533A\u7F29\u5199",
    example: "\u8017\u65F6 12s \xB7 \u2191121k \u21931.3k tok \xB7 \u7F13\u5B58 96% \xB7 deepseek-chat \xB7 \u2026/Projects/foo"
  },
  {
    name: "result",
    summary: "\u7ED3\u8BBA\u533A markdown\uFF1A\u8FD0\u884C\u4E2D\u662F\u6D41\u5F0F\u6B63\u6587\uFF0C\u7ED3\u675F\u540E\u662F\u6A21\u578B\u7684\u539F\u59CB\u56DE\u7B54\uFF08\u6B63\u6587\u6CA1\u5199\u5904\u7406\u5EFA\u8BAE\u65F6\u8865 advice\uFF09\uFF1B\u5360\u4F4D\u7B26\u5F62\u5F0F\u6C38\u8FDC\u662F\u5355\u4E2A markdown \u5143\u7D20",
    example: "\u5DF2\u5B9A\u4F4D\u5230\u56DE\u8C03\u8D85\u65F6\u539F\u56E0\u2026"
  },
  {
    name: "progress",
    summary: "\u6B65\u9AA4\u5217\u8868 markdown\uFF0C\u6BCF\u884C\u4E00\u4E2A\u6B65\u9AA4\u3002\u884C\u5C3E\u662F\u8FD9\u4E00\u6B65\u7684\u8C03\u7528\u63CF\u8FF0\uFF08Agent \u7ED9\u7684 description\uFF0C\u6CA1\u6709\u5C31\u7ED9\u6700\u80FD\u8BF4\u660E\u610F\u56FE\u7684\u53C2\u6570\uFF09\uFF0C\u4E0D\u662F\u5DE5\u5177\u8F93\u51FA",
    example: "\u{1F4E8} \u6536\u5230\u8BF7\u6C42\n\u2705 \u8C03\u7528 bash \xB7 \u67E5\u770B\u65E5\u5FD7"
  },
  {
    name: "ticket",
    summary: "\u4ECE\u7528\u6237\u6D88\u606F\u91CC\u63D0\u53D6\u7684\u5DE5\u5355\u4FE1\u606F\uFF08\u5DE5\u5355\u53F7 / \u4F18\u5148\u7EA7 / \u6765\u6E90 / \u63D0\u95EE\u4EBA\uFF09",
    example: "**\u5DE5\u5355** T20260101001 \xB7 **\u4F18\u5148\u7EA7** P1"
  }
];
var SECTION_DOCS = [
  {
    name: "activity",
    tag: "markdown",
    summary: "\u8FD0\u884C\u4E2D\u72B6\u6001\u884C\uFF1A\u6B63\u5728\u601D\u8003 / \u6B63\u5728\u751F\u6210\u56DE\u590D / \u5F53\u524D\u5DE5\u5177\u8C03\u7528\u53CA\u5176\u63CF\u8FF0\uFF08\u4E0D\u5C55\u793A\u5177\u4F53\u547D\u4EE4\uFF09\uFF1B\u975E\u8FD0\u884C\u72B6\u6001\u81EA\u52A8\u79FB\u9664\u3002\u9ED8\u8BA4\u6A21\u677F\u628A\u5B83\u653E\u5728\u5361\u7247\u6700\u4E0A\u65B9"
  },
  {
    name: "ticket",
    tag: "markdown",
    summary: "\u5DE5\u5355\u4FE1\u606F\u884C\uFF1B\u8BF7\u6C42\u91CC\u6CA1\u6709\u5DE5\u5355\u5B57\u6BB5\u65F6\u6574\u4E2A\u5143\u7D20\u88AB\u79FB\u9664"
  },
  {
    name: "progress",
    tag: "markdown",
    summary: "\u6B65\u9AA4\u6D41\uFF08\u8C03\u7528\u63CF\u8FF0\uFF0C\u4E0D\u542B\u5DE5\u5177\u8F93\u51FA\uFF09\uFF1B\u6CA1\u6709\u6B65\u9AA4\u65F6\u79FB\u9664\u3002\u9ED8\u8BA4\u6A21\u677F\u4E0D\u542B\u8FD9\u4E00\u5757\uFF0C\u9700\u8981\u65F6\u81EA\u5DF1\u52A0"
  },
  {
    name: "thinking",
    tag: "collapsible_panel",
    summary: "\u601D\u8003\u6458\u8981\u6298\u53E0\u9762\u677F\uFF1B\u53D7\u201C\u663E\u793A\u601D\u8003\u6458\u8981\u9762\u677F\u201D\u5F00\u5173\u4E0E\u5B57\u7B26\u4E0A\u9650\u63A7\u5236\uFF0C\u7A7A\u65F6\u79FB\u9664\u3002\u9ED8\u8BA4\u5C55\u5F00\u7531\u8BBE\u7F6E\u9875\u7684\u201C\u601D\u8003\u9762\u677F\u9ED8\u8BA4\u5C55\u5F00\u201D\u51B3\u5B9A\uFF0C\u6A21\u677F\u91CC\u7684 expanded \u4F1A\u88AB\u8986\u76D6\uFF1B\u6A21\u677F\u91CC\u7684 header.title \u7B49\u6837\u5F0F\u53EF\u4EE5\u8986\u76D6\u9ED8\u8BA4\u9762\u677F\u5916\u89C2"
  },
  {
    name: "tools",
    tag: "collapsible_panel",
    summary: "\u5DE5\u5177\u8C03\u7528\u6298\u53E0\u9762\u677F\uFF1BPTC \u7684 run_code \u5B50\u8C03\u7528\u4F1A\u7F29\u8FDB\u5217\u51FA\uFF0C\u7A7A\u65F6\u79FB\u9664\u3002\u9ED8\u8BA4\u5C55\u5F00\u7531\u8BBE\u7F6E\u9875\u7684\u201C\u5DE5\u5177\u9762\u677F\u9ED8\u8BA4\u5C55\u5F00\u201D\u51B3\u5B9A\uFF0C\u6A21\u677F\u91CC\u7684 expanded \u4F1A\u88AB\u8986\u76D6"
  },
  {
    name: "result",
    tag: "markdown",
    summary: "\u7ED3\u8BBA\u533A\uFF1A\u8FD0\u884C\u4E2D\u662F\u6D41\u5F0F\u6B63\u6587\uFF0C\u7ED3\u675F\u540E\u662F\u6A21\u578B\u7684\u539F\u59CB\u56DE\u7B54\uFF08\u4E0E DSH \u4F1A\u8BDD\u4E00\u81F4\uFF0C\u4EE3\u7801\u5757\u539F\u6837\u5185\u8054\uFF09\uFF0C\u6B63\u6587\u6CA1\u5199\u5904\u7406\u5EFA\u8BAE\u65F6\u8865\u4E0A advice\uFF0C\u7A7A\u65F6\u79FB\u9664\uFF1B\u53EA\u6709\u6CA1\u6709\u56DE\u7B54\u6587\u672C\u652F\u6491\u7684\u5361\u7247\u72EC\u5360\u7ED3\u8BBA\u624D\u4F1A\u628A\u56F4\u680F\u4EE3\u7801\u5757\u62C6\u6210\u9ED8\u8BA4\u6298\u53E0\u7684\u300C\u{1F4BB} \u8BED\u8A00 \xB7 N \u884C\u300D\u4EE3\u7801\u9762\u677F"
  },
  {
    name: "footer",
    tag: "div",
    summary: "\u7070\u8272\u9875\u811A\uFF1A\u672C\u8F6E\u7D2F\u8BA1 token\uFF08\u2191\u8F93\u5165 \u2193\u8F93\u51FA\uFF09\u4E0E\u7F13\u5B58\u547D\u4E2D\u7387\uFF1B\u53D7\u201C\u663E\u793A\u8017\u65F6\u4E0E token \u9875\u811A\u201D\u5F00\u5173\u63A7\u5236\uFF0C\u5185\u5BB9\u548C\u5B57\u53F7\u989C\u8272\u7531\u63D2\u4EF6\u63A5\u7BA1\uFF0C\u7A7A\u65F6\u79FB\u9664"
  }
];
function starterTemplateJson() {
  return JSON.stringify(defaultTemplate(), null, 2);
}
function buildCardAgentPrompt(currentTemplate = "") {
  const placeholders = PLACEHOLDER_DOCS.map((entry) => `  - \`{{${entry.name}}}\`\uFF1A${entry.summary}\u3002\u793A\u4F8B\uFF1A\`${escapeExample(entry.example)}\``).join("\n");
  const sections = SECTION_DOCS.map((entry) => `  - \`"id": "${entry.name}"\`\uFF08\u653E\u5728 ${entry.tag} \u5143\u7D20\u4E0A\uFF09\uFF1A${entry.summary}`).join("\n");
  const existing = String(currentTemplate ?? "").trim();
  return [
    "\u4F60\u662F\u4E00\u4F4D\u98DE\u4E66\u5361\u7247\u6A21\u677F\u8BBE\u8BA1\u52A9\u624B\u3002\u6211\u5728\u7ED9 DSH \u7684 dsh-feishu-agent \u63D2\u4EF6\u5199\u300C\u5361\u7247\u6A21\u677F\u300D\uFF1A\u5B83\u662F\u4E00\u4EFD\u98DE\u4E66\u5361\u7247 2.0 JSON\uFF0C\u63D2\u4EF6\u5728\u6BCF\u6B21\u5361\u7247\u66F4\u65B0\u65F6\u628A\u5360\u4F4D\u7B26\u548C\u533A\u5757\u6807\u8BB0\u66FF\u6362\u6210\u5B9E\u65F6\u5185\u5BB9\u3002\u8BF7\u5E2E\u6211\u4EA7\u51FA\u4E00\u4EFD\u53EF\u4EE5\u76F4\u63A5\u7C98\u8D34\u5230\u63D2\u4EF6\u8BBE\u7F6E\u91CC\u4F7F\u7528\u7684\u6A21\u677F JSON\u3002",
    "",
    "## \u6A21\u677F\u80FD\u7528\u7684\u4E24\u4E2A\u6269\u5C55\u70B9",
    "1. \u5360\u4F4D\u7B26\uFF1A\u4EFB\u610F\u5B57\u7B26\u4E32\u91CC\u7684 `{{\u540D\u5B57}}` \u4F1A\u88AB\u66FF\u6362\uFF1B\u672A\u77E5\u5360\u4F4D\u7B26\u66FF\u6362\u4E3A\u7A7A\u5B57\u7B26\u4E32\u3002\u53EF\u7528\u5360\u4F4D\u7B26\uFF1A",
    placeholders,
    '2. \u533A\u5757\u6807\u8BB0\uFF1A`body.elements` \u91CC\u5E26 `"id": "<\u533A\u5757\u540D>"` \u7684\u5143\u7D20\u4F1A\u88AB\u6574\u6BB5\u66FF\u6362\uFF0C\u5185\u5BB9\u4E3A\u7A7A\u65F6\u6574\u4E2A\u5143\u7D20\u88AB\u79FB\u9664\u3002\u53EF\u7528\u533A\u5757\uFF1A',
    sections,
    "",
    "\u5176\u4F59\u5143\u7D20\u548C\u5C5E\u6027\u539F\u6837\u900F\u4F20\uFF08markdown\u3001div\u3001hr\u3001collapsible_panel \u7B49\u90FD\u53EF\u4EE5\u7528\uFF09\u3002\u6A21\u677F\u91CC\u7684\u8F85\u52A9 `id` \u4F1A\u88AB\u63D2\u4EF6\u6620\u5C04\u6210\u5408\u6CD5\u7684 `element_id`\uFF0C\u4E0D\u4F1A\u539F\u6837\u53D1\u7ED9\u98DE\u4E66\u3002",
    "",
    "## \u786C\u7EA6\u675F\uFF08\u8FDD\u53CD\u4F1A\u62A5\u9519\u3001\u88AB\u98DE\u4E66\u62D2\u7EDD\uFF0C\u6216\u9000\u56DE\u9ED8\u8BA4\u6A21\u677F\uFF09",
    '- \u5FC5\u987B\u662F\u5408\u6CD5 JSON\uFF1A\u6839\u662F\u5BF9\u8C61\uFF0C`"schema": "2.0"`\uFF0C`body.elements` \u662F\u6570\u7EC4\uFF1B\u4E0D\u8981\u5199\u6CE8\u91CA\u3001\u4E0D\u8981\u7559\u5C3E\u9017\u53F7\u3002',
    "- \u5361\u7247 2.0 \u5BF9\u672A\u77E5\u5C5E\u6027\u62A5\u9519\uFF081.0 \u662F\u9759\u9ED8\u5FFD\u7565\uFF09\uFF1B`note` \u7EC4\u4EF6\u5728 2.0 \u5DF2\u79FB\u9664\uFF0C\u9875\u811A\u7528 `div` + `plain_text`\u3002",
    "- \u5355\u5361 JSON \u2264 30KB\uFF1B\u5143\u7D20+\u7EC4\u4EF6 \u2264 200 \u4E2A\uFF1B\u5D4C\u5957 \u2264 5 \u5C42\uFF1B`element_id` \u4EE5\u5B57\u6BCD\u5F00\u5934\u4E14\u4E0D\u8D85\u8FC7 20 \u5B57\u7B26\u3002",
    "- \u540C\u4E00\u4E2A\u533A\u5757\u6807\u8BB0\u53EA\u653E\u4E00\u6B21\uFF0C\u5426\u5219\u4F1A\u6E32\u67D3\u4E24\u4EFD\u3002",
    "- `{{...}}` \u4F1A\u5728\u6574\u4E2A\u6A21\u677F\u7684\u6240\u6709\u5B57\u7B26\u4E32\u91CC\u66FF\u6362\uFF0C\u5305\u62EC `config.summary`\uFF0C\u522B\u7528\u5B83\u8868\u8FBE\u522B\u7684\u542B\u4E49\u3002",
    '- \u9700\u8981\u72B6\u6001\u53D8\u8272\u5C31\u5199 `"template": "{{template}}"`\uFF1B\u5426\u5219\u53EF\u4EE5\u5199\u6B7B `blue` / `green` / `orange` / `red` / `grey`\u3002',
    "",
    "## \u4F60\u7684\u5DE5\u4F5C\u65B9\u5F0F",
    "1. \u5148\u95EE\u6211 1~3 \u4E2A\u95EE\u9898\uFF0C\u786E\u8BA4\uFF1A\u8FD9\u5F20\u5361\u7ED9\u8C01\u770B\u3001\u6700\u60F3\u7A81\u51FA\u4EC0\u4E48\u3001\u54EA\u4E9B\u5185\u5BB9\u53EF\u4EE5\u6298\u53E0\u6216\u7701\u7565\u3001\u6709\u6CA1\u6709\u504F\u597D\u7684\u98CE\u683C\u3002",
    "2. \u4EE5\u63D2\u4EF6\u5185\u7F6E\u7684 `ticket`\uFF08\u5B8C\u6574\u3001\u5E26\u4E24\u4E2A\u6298\u53E0\u9762\u677F\uFF09\u6216 `minimal`\uFF08\u53EA\u7559\u7ED3\u8BBA\u4E0E\u9875\u811A\uFF09\u4E3A\u57FA\u7840\u6539\uFF0C\u4E0D\u8981\u4ECE\u96F6\u53D1\u660E\u7EC4\u4EF6\u3002",
    "3. \u7ED9\u51FA\u4E00\u4EFD\u5B8C\u6574\u6A21\u677F JSON\uFF08```json \u4EE3\u7801\u5757\uFF09\uFF0C\u518D\u7ED9 3~5 \u6761\u8BF4\u660E\uFF1A\u6539\u4E86\u4EC0\u4E48\u3001\u4EE5\u540E\u60F3\u8C03\u6574\u65F6\u6539\u54EA\u91CC\u3002",
    "4. \u4FDD\u8BC1 JSON \u80FD\u76F4\u63A5\u7C98\u8D34\u4F7F\u7528\uFF1B\u4E0D\u8981\u8F93\u51FA JSON \u6CE8\u91CA\u3001\u7701\u7565\u53F7\u6216\u201C\u6B64\u5904\u7701\u7565\u201D\u3002",
    "5. \u5982\u679C\u5F53\u524D\u5DE5\u4F5C\u533A\u91CC\u6709\u8FD9\u4E2A\u63D2\u4EF6\u7684\u4ED3\u5E93\uFF0C\u53EF\u4EE5\u53C2\u8003 `docs/card-template.md`\uFF0C\u5E76\u7528 `node tools/check-card-template.mjs <\u6A21\u677F\u6587\u4EF6>` \u81EA\u68C0\u3002",
    "",
    existing ? "## \u6211\u5F53\u524D\u7684\u6A21\u677F\uFF08\u8BF7\u5728\u6B64\u57FA\u7840\u4E0A\u6539\uFF0C\u4FDD\u7559\u6211\u9700\u8981\u7684\u90E8\u5206\uFF09" : "## \u6211\u5F53\u524D\u7684\u6A21\u677F",
    existing ? "```json" : "\uFF08\u8FD8\u6CA1\u6709\uFF0C\u4ECE\u5185\u7F6E\u6A21\u677F\u5F00\u59CB\uFF09",
    ...existing ? [existing, "```"] : [],
    "",
    "## \u6211\u7684\u9700\u6C42",
    "\uFF08\u5728\u8FD9\u91CC\u8865\u5145\uFF1A\u5361\u7247\u7ED9\u8C01\u770B\u3001\u60F3\u8981\u4EC0\u4E48\u4FE1\u606F\u5BC6\u5EA6\u548C\u98CE\u683C\u3002\u6CA1\u6709\u8865\u5145\u7684\u8BDD\uFF0C\u5148\u95EE\u6211\u3002\uFF09"
  ].join("\n");
}
function escapeExample(text) {
  return String(text ?? "").replace(/\r?\n/g, " / ");
}

// lib/permissions.js
var SCOPE_REQUIREMENTS = [
  {
    key: "message.send",
    anyOf: ["im:message", "im:message:send_as_bot", "im:message:send"],
    level: 1,
    label: { zh: "\u6536\u53D1\u5355\u804A\u4E0E\u7FA4\u804A\u6D88\u606F", en: "Send and receive messages" },
    purpose: { zh: "\u53D1\u9001\u8FDB\u5EA6\u5361\u7247\u4E0E\u6587\u672C\u56DE\u590D", en: "Send progress cards and text replies" }
  },
  {
    key: "message.receive.p2p",
    anyOf: ["im:message.p2p_msg:readonly", "im:message.p2p_msg"],
    level: 1,
    label: { zh: "\u63A5\u6536\u5355\u804A\u6D88\u606F", en: "Receive direct messages" },
    purpose: { zh: "\u79C1\u804A\u6D88\u606F\u89E6\u53D1\u7684\u4F1A\u8BDD", en: "Start sessions from direct messages" }
  },
  {
    key: "message.receive.groupAt",
    anyOf: ["im:message.group_at_msg:readonly", "im:message.group_at_msg", "im:message.group_at_msg.include_bot:readonly"],
    level: 1,
    label: { zh: "\u63A5\u6536\u7FA4\u91CC @ \u673A\u5668\u4EBA\u7684\u6D88\u606F", en: "Receive group @-mentions" },
    purpose: { zh: "\u7FA4\u804A @ \u89E6\u53D1\u7684\u4F1A\u8BDD", en: "Start sessions from group @-mentions" }
  },
  {
    key: "message.receive.groupAll",
    anyOf: ["im:message.group_msg", "im:message.group_msg.include_bot:read"],
    level: 2,
    label: { zh: "\u63A5\u6536\u7FA4\u804A\u5168\u90E8\u6D88\u606F", en: "Receive every group message" },
    purpose: {
      zh: '\u5173\u95ED"\u7FA4\u91CC\u53EA\u54CD\u5E94 @"\u540E\u624D\u9700\u8981\uFF1B\u4E0D\u6388\u6743\u65F6\u8BF7\u4FDD\u6301\u8BE5\u5F00\u5173\u6253\u5F00',
      en: 'Only needed when "only react to @-mentions" is off'
    },
    feature: "groupAllMessages"
  },
  {
    key: "chat.read",
    anyOf: ["im:chat:readonly", "im:chat:read", "im:chat"],
    level: 1,
    label: { zh: "\u8BFB\u7FA4\u4FE1\u606F", en: "Read chat information" },
    purpose: { zh: "\u5224\u65AD\u4F1A\u8BDD\u662F\u5426\u4E3A\u8BDD\u9898\u7FA4\uFF0C\u51B3\u5B9A\u56DE\u590D\u65B9\u5F0F", en: "Detect topic groups to route replies correctly" }
  },
  {
    key: "card.write",
    anyOf: ["cardkit:card:write"],
    level: 1,
    label: { zh: "\u521B\u5EFA\u4E0E\u66F4\u65B0\u5361\u7247\u5B9E\u4F53", en: "Create and update card entities" },
    purpose: { zh: "\u5B9E\u65F6\u66F4\u65B0\u7684\u8FDB\u5EA6\u5361\u7247\u7684\u5173\u952E\u6743\u9650", en: "Live-updating progress cards" }
  },
  {
    // The reaction API accepts either the broad message scope or its own
    // write-only scope. Both spellings are listed because a tenant may carry
    // only the narrow one, and reporting that as "missing" would be wrong.
    //
    // Optional on purpose: `im:message:send_as_bot` alone satisfies sending
    // but not reactions, so a tenant that works today would suddenly be
    // reported incomplete. Reactions are cosmetic and degrade to "no marks",
    // which is exactly the shape the other optional capabilities use.
    key: "message.reaction",
    anyOf: ["im:message", "im:message.reactions:write_only"],
    level: 1,
    optional: true,
    feature: "reactions",
    label: { zh: "\u7ED9\u6D88\u606F\u6DFB\u52A0\u8868\u60C5\u56DE\u590D", en: "Add emoji reactions to messages" },
    purpose: {
      zh: "\u5728\u89E6\u53D1\u4EFB\u52A1\u7684\u90A3\u6761\u6D88\u606F\u4E0A\u6807\u8BC6\u6267\u884C\u4E2D / \u5B8C\u6210 / \u5931\u8D25\uFF1B\u672A\u6388\u6743\u65F6\u6CA1\u6709\u8868\u60C5\u56DE\u6267\uFF0C\u5176\u5B83\u529F\u80FD\u4E0D\u53D7\u5F71\u54CD",
      en: "Mark the triggering message as running / done / failed; without it there are no marks and nothing else changes"
    }
  },
  {
    key: "resource.download",
    anyOf: ["im:resource"],
    level: 2,
    label: { zh: "\u4E0B\u8F7D\u6D88\u606F\u4E2D\u7684\u56FE\u7247\u4E0E\u6587\u4EF6", en: "Download message attachments" },
    purpose: {
      zh: "\u4FDD\u5B58\u7528\u6237\u53D1\u6765\u7684\u9644\u4EF6\uFF1B\u672A\u6388\u6743\u65F6\u9644\u4EF6\u529F\u80FD\u964D\u7EA7",
      en: "Save inbound attachments; without it attachment handling degrades"
    },
    optional: true,
    feature: "attachments"
  },
  {
    key: "message.quoted.private",
    anyOf: ["im:message:readonly", "im:message"],
    level: 1,
    optional: true,
    feature: "quotedContext",
    label: { zh: "\u8BFB\u53D6\u5355\u804A\u91CC\u88AB\u5F15\u7528\u6D88\u606F\u7684\u5185\u5BB9", en: "Read quoted message content in direct messages" },
    purpose: { zh: "\u628A\u88AB\u5F15\u7528\u6D88\u606F\u4F5C\u4E3A\u4E0A\u4E0B\u6587\u4EA4\u7ED9 Agent", en: "Pass the quoted message to the agent as context" }
  },
  // Feishu documents group-message reads for an app identity as a pair: the
  // direct-message read scope above *and* `im:message.group_msg`. Both entries
  // stay optional, so a tenant that never wanted quoted context can still be
  // reported complete.
  {
    key: "message.quoted.group",
    anyOf: ["im:message.group_msg"],
    level: 2,
    optional: true,
    feature: "quotedContext",
    label: { zh: "\u8BFB\u53D6\u7FA4\u804A\u91CC\u88AB\u5F15\u7528\u6D88\u606F\u7684\u5185\u5BB9", en: "Read quoted message content in groups" },
    purpose: {
      zh: "\u7FA4\u804A\u4E2D\u8BFB\u53D6\u88AB\u5F15\u7528\u6D88\u606F\u9700\u8981\u8BE5\u9879\uFF1B\u672A\u6388\u6743\u65F6\u88AB\u5F15\u7528\u5185\u5BB9\u964D\u7EA7\u4E3A\u4E0D\u53EF\u8BFB\u63D0\u793A",
      en: "Needed to read quoted messages in groups; without it the quoted content degrades to an unavailable notice"
    }
  }
];
var FEATURE_GATES = {
  /** Receiving every group message only matters when @-mentions are not required. */
  groupAllMessages: (features) => {
    const needed = features.requireMentionInGroup === false;
    return { needed, required: needed };
  },
  attachments: (features, requirement) => ({
    needed: features.attachmentsEnabled !== false,
    required: requirement.optional !== true
  }),
  /** Quoted context is on unless explicitly switched off; both scopes stay optional. */
  quotedContext: (features, requirement) => ({
    needed: features.quotedContext !== false,
    required: requirement.optional !== true
  }),
  /** Reaction marks are on unless switched off, and are never a hard requirement. */
  reactions: (features, requirement) => ({
    needed: features.reactions !== false,
    required: requirement.optional !== true
  })
};
function requirementsFor(features = {}) {
  const resolved = [];
  for (const requirement of SCOPE_REQUIREMENTS) {
    let needed = true;
    let required = requirement.optional !== true;
    const gate = requirement.feature ? FEATURE_GATES[requirement.feature] : void 0;
    if (gate) ({ needed, required } = gate(features, requirement));
    if (needed) resolved.push({ ...requirement, needed, required });
  }
  return resolved;
}
function scopeConsoleUrl(consoleBase, scopeName) {
  if (!consoleBase || !scopeName) return consoleBase || "";
  const separator = consoleBase.includes("?") ? "&" : "?";
  return `${consoleBase}${separator}q=${encodeURIComponent(scopeName)}&op_from=openapi`;
}
function maskAppId(appId) {
  const value = String(appId ?? "");
  if (value.length <= 10) return value;
  return `${value.slice(0, 9)}\u2026${value.slice(-4)}`;
}

// lib/card/validate.js
var ELEMENT_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,19}$/;
var MARKDOWN_SECTIONS = ["activity", "ticket", "progress", "result"];
var DEFAULT_LIMITS = Object.freeze({
  maxBytes: 3e4,
  warnBytes: 28e3,
  maxElements: 200,
  maxDepth: 5
});
function validateCardTemplate(input, options = {}) {
  const limits = resolveLimits(options);
  let template = input;
  if (typeof input === "string") {
    try {
      template = JSON.parse(input);
    } catch (error) {
      return createReport([{ code: "json-syntax", message: String(error?.message ?? error) }], [], emptyStats());
    }
  }
  if (!isPlainObject(template)) {
    return createReport(
      [{ code: "not-object", message: '\u6A21\u677F\u6839\u8282\u70B9\u5FC5\u987B\u662F JSON \u5BF9\u8C61\uFF08\u5F62\u5982 { "schema": "2.0", ... }\uFF09' }],
      [],
      emptyStats()
    );
  }
  const errors = [];
  const warnings = [];
  const stats = emptyStats();
  stats.bytes = serializedBytes(template);
  if (template.schema !== "2.0") {
    errors.push({
      code: "schema",
      message: template.schema === void 0 ? '\u7F3A\u5C11 schema\uFF1A\u5FC5\u987B\u663E\u5F0F\u5199\u6210 "2.0"\uFF08\u98DE\u4E66\u5361\u7247 2.0\uFF1B\u7701\u7565\u4E0D\u4F1A\u81EA\u52A8\u5347\u7EA7\uFF09' : `schema \u5FC5\u987B\u662F "2.0"\uFF08\u5F53\u524D\u662F ${describeValue(template.schema)}\uFF09\uFF1B1.0 \u6A21\u677F\u5728\u5361\u7247 2.0 \u4E0B\u4F1A\u88AB\u62D2\u7EDD`,
      path: "schema"
    });
  }
  const body = isPlainObject(template.body) ? template.body : null;
  const elements = body && Array.isArray(body.elements) ? body.elements : null;
  if (elements) {
    walkElements(elements, 1, "body.elements", {
      errors,
      warnings,
      stats,
      seenElements: /* @__PURE__ */ new WeakSet(),
      seenSections: /* @__PURE__ */ new Map(),
      duplicateSections: /* @__PURE__ */ new Set()
    });
  } else {
    errors.push({
      code: "body-elements",
      message: "body.elements \u5FC5\u987B\u662F\u6570\u7EC4\uFF1A\u5361\u7247\u6B63\u6587\u5143\u7D20\u90FD\u653E\u5728 body.elements \u91CC",
      path: "body.elements"
    });
  }
  collectPlaceholderIssues(template, { warnings, stats });
  collectLimitIssues(stats, limits, { errors, warnings });
  return createReport(errors, warnings, stats);
}
function walkElements(list, depth, path, state) {
  list.forEach((element, index) => {
    const elementPath = `${path}[${index}]`;
    if (!isPlainObject(element)) {
      state.errors.push({
        code: "element-not-object",
        message: `\u5143\u7D20\u5FC5\u987B\u662F\u5BF9\u8C61\uFF08\u5F53\u524D\u662F ${describeValue(element)}\uFF09`,
        path: elementPath
      });
      return;
    }
    if (state.seenElements.has(element)) return;
    state.seenElements.add(element);
    state.stats.elementCount += 1;
    if (depth > state.stats.maxDepth) state.stats.maxDepth = depth;
    if (element.tag === "note") {
      state.errors.push({
        code: "note-removed",
        message: 'note \u7EC4\u4EF6\u5728\u5361\u7247 2.0 \u4E2D\u5DF2\u79FB\u9664\uFF1B\u9875\u811A\u8BF7\u6539\u7528 div + plain_text\uFF08text_size: "notation"\uFF09',
        path: `${elementPath}.tag`
      });
    }
    checkElementId(element, elementPath, state.errors);
    if (typeof element.id === "string" && SECTIONS.includes(element.id)) {
      recordSection(element, elementPath, state);
    }
    for (const key of ["elements", "columns"]) {
      const nested = element[key];
      if (Array.isArray(nested)) walkElements(nested, depth + 1, `${elementPath}.${key}`, state);
    }
  });
}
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
      code: "duplicate-section",
      message: `\u533A\u5757 "${name}" \u91CD\u590D\u51FA\u73B0\uFF1A\u63D2\u4EF6\u4F1A\u628A\u6BCF\u4E00\u5904\u90FD\u66FF\u6362\u6210\u8BE5\u533A\u5757\u5185\u5BB9\uFF0C\u5361\u7247\u4F1A\u91CD\u590D\u6E32\u67D3`,
      path: `${elementPath}.id`
    });
  }
  if (MARKDOWN_SECTIONS.includes(name) && element.tag !== "markdown") {
    state.errors.push({
      code: "section-tag",
      message: `\u533A\u5757 "${name}" \u6240\u5728\u5143\u7D20\u7684 tag \u5FC5\u987B\u662F "markdown"\uFF08\u5F53\u524D\u662F ${describeValue(element.tag)}\uFF09\uFF1A\u63D2\u4EF6\u4F1A\u8986\u76D6\u8BE5\u5143\u7D20\u7684 content\uFF0C\u975E markdown \u5143\u7D20\u4F1A\u88AB\u98DE\u4E66\u62D2\u7EDD`,
      path: `${elementPath}.id`
    });
  }
}
function checkElementId(element, elementPath, errors) {
  if (!Object.prototype.hasOwnProperty.call(element, "element_id")) return;
  const value = element.element_id;
  if (typeof value === "string" && ELEMENT_ID_PATTERN.test(value)) return;
  errors.push({
    code: "element-id",
    message: `element_id ${describeValue(value)} \u4E0D\u5408\u6CD5\uFF1A\u5FC5\u987B\u4EE5\u5B57\u6BCD\u5F00\u5934\uFF0C\u53EA\u80FD\u5305\u542B\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\uFF0C\u4E14\u4E0D\u8D85\u8FC7 20 \u4E2A\u5B57\u7B26`,
    path: `${elementPath}.element_id`
  });
}
function collectPlaceholderIssues(template, state) {
  const seen = /* @__PURE__ */ new Set();
  visitStrings(template, "", /* @__PURE__ */ new WeakSet(), (value, path) => {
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
          code: "unknown-placeholder",
          message: `\u672A\u77E5\u5360\u4F4D\u7B26 {{${name}}} \u5728\u6E32\u67D3\u65F6\u4F1A\u88AB\u66FF\u6362\u4E3A\u7A7A\u5B57\u7B26\u4E32\uFF1B\u53EF\u7528\u5360\u4F4D\u7B26\uFF1A${PLACEHOLDERS.join("\u3001")}`,
          path
        });
      }
    }
  });
}
function visitStrings(value, path, seen, visit) {
  if (typeof value === "string") {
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
function collectLimitIssues(stats, limits, state) {
  if (stats.bytes > limits.warnBytes) {
    state.warnings.push({
      code: "size-close",
      message: `\u6A21\u677F\u5E8F\u5217\u5316\u540E ${stats.bytes} \u5B57\u8282\uFF0C\u8D85\u8FC7 ${limits.warnBytes} \u5B57\u8282\u7684\u544A\u8B66\u7EBF\uFF1B\u63D2\u4EF6\u6E32\u67D3\u540E\u4F1A\u88C1\u526A\u5185\u5BB9\uFF0C\u5EFA\u8BAE\u7CBE\u7B80`
    });
  }
  if (stats.elementCount > limits.maxElements) {
    state.warnings.push({
      code: "element-count",
      message: `\u5143\u7D20/\u7EC4\u4EF6\u5171 ${stats.elementCount} \u4E2A\uFF0C\u8D85\u8FC7 ${limits.maxElements} \u4E2A\u7684\u4E0A\u9650\uFF0C\u98DE\u4E66\u53EF\u80FD\u62D2\u7EDD\u6E32\u67D3`
    });
  }
  if (stats.maxDepth > limits.maxDepth) {
    state.warnings.push({
      code: "depth",
      message: `\u5143\u7D20\u5D4C\u5957 ${stats.maxDepth} \u5C42\uFF0C\u8D85\u8FC7 ${limits.maxDepth} \u5C42\u4E0A\u9650`
    });
  }
  if (stats.bytes > limits.maxBytes) {
    state.errors.push({
      code: "too-large",
      message: `\u6A21\u677F\u5E8F\u5217\u5316\u540E ${stats.bytes} \u5B57\u8282\uFF0C\u8D85\u8FC7\u98DE\u4E66\u5355\u5361 ${limits.maxBytes} \u5B57\u8282\u4E0A\u9650\uFF0C\u4F1A\u88AB\u62D2\u7EDD\u53D1\u9001`
    });
  }
}
function createReport(errors, warnings, stats) {
  return { ok: errors.length === 0, errors, warnings, stats };
}
function emptyStats() {
  return {
    bytes: 0,
    elementCount: 0,
    maxDepth: 0,
    sections: [],
    duplicateSections: [],
    placeholders: [],
    unknownPlaceholders: []
  };
}
function resolveLimits(options) {
  const source = isPlainObject(options) ? options : {};
  const pick = (key) => Number.isFinite(source[key]) ? source[key] : DEFAULT_LIMITS[key];
  return {
    maxBytes: pick("maxBytes"),
    warnBytes: pick("warnBytes"),
    maxElements: pick("maxElements"),
    maxDepth: pick("maxDepth")
  };
}
function serializedBytes(template) {
  let text;
  try {
    text = JSON.stringify(template);
  } catch {
    return 0;
  }
  if (typeof text !== "string") return 0;
  return new TextEncoder().encode(text).length;
}
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function describeValue(value) {
  if (typeof value === "string") return `"${value}"`;
  if (value === void 0) return "\u7F3A\u5931";
  if (value === null) return "null";
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
  if (Array.isArray(value)) return "\u6570\u7EC4";
  if (typeof value === "object") return "\u5BF9\u8C61";
  return `(${typeof value})`;
}
function joinPath(path, key) {
  if (path === "") return key;
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

// client/index.jsx
var h = import_react.default.createElement;
var ENTRY_ID = "feishu-agent";
var NS = "settings.feishu-agent";
var EN = {
  title: "Feishu agent",
  description: "Connect Feishu over the long connection. Private chats and group @-mentions start sessions; every request gets a live progress card. Check the connection and Feishu permissions right here.",
  connection: "Connection",
  botEnabled: "Feishu bot",
  botEnabledHint: "Global switch. Turned off, the bridge closes its long connection and stops receiving or answering Feishu messages; this page and the stored credentials keep working. Saving applies it immediately.",
  binDir: "lark-cli directory",
  binDirHint: "Absolute directory holding lark-cli. Leave empty to use the installation the Feishu connector manages; set it only when this Host has several and the bridge must use a specific one.",
  accountSourceTitle: "Where the account comes from",
  accountSourceBody: "The Feishu connection belongs to the official @deepseek-ai/dsh-feishu connector: it owns lark-cli, the app the account is linked to, and the single event bus Feishu allows per app. This plugin only decides whether to attach to that bus, so there are no App ID or secret fields here. Install the connector and connect the account on its plugin page; this page then shows the live state.",
  accountSourceOpen: "Open the Feishu connector",
  domainFeishu: "Feishu (China)",
  domainLark: "Lark (international)",
  debug: "Log every event",
  access: "Access",
  mode: "Who may trigger",
  accessEventsHint: "Messages refused by the allowlist are listed here for a while: one click adds the sender (and, for a group, the chat) to the lists below and saves them. Nobody in the group sees anything.",
  accessEventsEmpty: "No refused messages yet. They appear here as soon as someone the allowlist blocks tries to reach the bot.",
  accessEventsRefresh: "Refresh",
  accessEventsClear: "Clear all",
  accessEventsUnavailable: "This Host does not serve the Settings web API, so refusals cannot be listed here.",
  accessEventsOnlyAllowlist: 'Records appear here while "who may trigger" is set to the allowlist. With open access nobody is refused.',
  accessEventGroup: "Group",
  accessEventP2p: "Direct",
  accessEventCount: "{count} times",
  accessEventChat: "Chat",
  accessEventReasonChat: "the chat is not in the allowed group chats",
  accessEventReasonSender: "the sender is not in the allowed users",
  accessEventReasonUser: "the sender is not in the allowed users",
  accessAllow: "Allow",
  accessDismiss: "Dismiss",
  accessAllowed: "Added to the allowlist and saved. The next message from them goes through.",
  accessAllowAlready: "Already allowed; the record was simply removed.",
  modeOpen: "Anyone who can reach the bot",
  modeAllowlist: "Only the listed users and chats",
  allowUsers: "Allowed users",
  allowUsersHint: "One open_id per line (ou_\u2026). `feishu:` prefix is accepted. Everyone who talks to the bot must be here, including senders in a listed group.",
  allowChats: "Allowed group chats",
  allowChatsHint: "One chat id per line (oc_\u2026). A listed group only works for users who are also in the allowed-users list.",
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
  agentPromptGlobal: "Global prompt",
  agentPromptHint: "Appended only to Agents this plugin creates, never to other DSH sessions. Edits apply to the next turn. Use it for calling conventions.",
  agentPromptOverride: "Replace the built-in DSH system prompt",
  agentPromptOverrideHint: "On, the text above replaces the DSH persona and base instructions for Agents this plugin creates. Tool usage instructions are always kept \u2014 including the PTC run_code SDK and MCP instructions \u2014 along with file-reference guidance, the Feishu conversation context and the card reply convention. Off, it is appended as before. Empty text always falls back to appending.",
  card: "Card",
  showTools: "Show the tool-call panel",
  showThinking: "Show the thinking panel",
  foldCodeBlocks: "Fold code blocks in a card-only conclusion",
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
  templateInlineHint: "When non-empty this overrides the named template. Sections: activity, ticket, progress, thinking, tools, result, footer.",
  templateHelpTitle: "Not comfortable writing template JSON?",
  templateHelpTeaser: "Template JSON is hand-written:",
  templateHelpBody: "Let a DSH Agent draft it from your description, load the built-in template as a starting point, or copy the guidance prompt into any session.",
  templateHelpAgent: "Ask an Agent to write it",
  templateHelpStarter: "Load the built-in template",
  templateHelpCopy: "Copy the guidance prompt",
  templateHelpCopied: "Guidance prompt copied. Paste it into any DSH session.",
  templateHelpSession: "Opened a session with the guidance prompt filled in. Add your requirements, then send it.",
  templateHelpSessionFailed: "Could not open a session, so the guidance prompt was copied instead.",
  templateHelpConfirmReplace: "Replace the current template JSON with the built-in template?",
  templateHelpReference: "Quick reference",
  templateHelpPlaceholders: "Placeholders",
  templateHelpSections: "Sections",
  templateHelpDocs: "Full tutorial: docs/card-template.md \xB7 Agent guide: docs/card-template-agent.md (both ship inside the plugin package).",
  templateInlineEmpty: "Empty uses the named template above (ticket / minimal).",
  templateInlineValid: "Template is valid",
  templateInlineInvalid: "Template has errors",
  templateInlineWarnings: "Warnings",
  interaction: "Approvals and questions",
  forwardApprovals: "Ask for tool approval on a card",
  forwardQuestions: "Ask questions on a card",
  answerTimeoutSec: "Wait before failing closed (seconds)",
  attachments: "Inbound attachments",
  attachmentsEnabled: "Save inbound images and files into the workspace",
  attachmentsHint: "Downloading attachments needs the im:resource scope, which requires administrator approval.",
  attachmentsDirectory: "Inbox directory (workspace-relative)",
  maxBytes: "Maximum attachment size (bytes)",
  reaction: "Message reactions",
  reactionEnabled: "Add emoji reactions to the message that triggered the turn",
  reactionHint: "Feishu reactions take emoji_type identifiers, not Unicode emoji: Typing while the turn runs, then DONE on success or PETRIFIED on failure. Emoji catalogue: Feishu Open Platform \u2192 Message reactions.",
  reactionTyping: "Running emoji_type",
  reactionTypingHint: "Default Typing. Must be a Feishu emoji_type identifier, not a Unicode emoji.",
  reactionDone: "Success emoji_type",
  reactionDoneHint: "Default DONE. Must be a Feishu emoji_type identifier, not a Unicode emoji.",
  reactionFailed: "Failure emoji_type",
  reactionFailedHint: "Default PETRIFIED. Must be a Feishu emoji_type identifier, not a Unicode emoji.",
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
  settingsTabs: "Settings groups",
  tabConnection: "Connection",
  tabPermissions: "Access & permissions",
  tabSession: "Session",
  tabCard: "Card",
  tabInteraction: "Interaction",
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
  colorWathet: "Wathet",
  statusLabel: "Connection status",
  statusConnected: "Connected",
  statusConnecting: "Connecting",
  statusReconnecting: "Reconnecting",
  statusDisconnected: "Disconnected",
  statusError: "Error",
  statusNoCli: "lark-cli not found",
  statusSignedOut: "Account not connected",
  statusBusTaken: "Event bus taken by another process",
  statusDisabled: "Switched off",
  statusDisabledHint: "The global switch is off. Turn it on above and save to resume receiving Feishu messages.",
  statusDetail: "Detail",
  statusAppId: "App",
  statusDomain: "Domain",
  statusBot: "Bot",
  statusCli: "CLI",
  statusLastEvent: "Last event",
  statusConversations: "Conversations",
  statusVersion: "Version",
  statusRefresh: "Refresh",
  statusReconnect: "Reconnect",
  statusNever: "Never",
  statusUnavailable: "This Host does not serve the Settings page web API.",
  statusLoadFailed: "Could not read the connection status.",
  permissionsTitle: "Permissions",
  permissionsIntro: "The bridge needs the following Feishu app scopes. Check the tenant status here and request administrator authorization without leaving this page.",
  permissionsCheck: "Check Feishu permissions",
  permissionsRecheck: "Check again",
  permissionsApply: "Request authorization",
  permissionsChecking: "Checking permissions\u2026",
  permissionsApplying: "Requesting authorization\u2026",
  permissionsComplete: "All required permissions are granted.",
  permissionsIncomplete: "Missing required permissions",
  permissionsOptionalMissing: "Optional permissions are missing; the bridge keeps working with reduced features.",
  permissionsGranted: "Granted",
  permissionsPending: "Not granted yet",
  permissionsUndeclared: "Not enabled for this app",
  permissionsRequiredBadge: "Required",
  permissionsOptionalBadge: "Optional",
  permissionsOpenConsole: "Open developer console",
  permissionsApplied: "Authorization requested. A tenant administrator still has to approve it.",
  permissionsApplyDuplicate: "A request is already waiting for administrator approval.",
  permissionsApplyCooldown: "The approval quota for this app version is exhausted; try again later.",
  permissionsApplyNoPending: "There is nothing left to request.",
  permissionsApplyAlreadyComplete: "Every required permission is already granted.",
  permissionsApplyNotApplicable: "The current state cannot be requested through the API.",
  permissionsApplyOverLimit: "The per-version approval quota is exhausted; enable the scope in the developer console.",
  permissionsApplySuperScope: "This is a high-sensitivity scope; enable it in the developer console.",
  permissionsFailed: "The permission operation failed.",
  permissionsNotConfigured: "The Feishu connector has no connected account yet. Connect one on its plugin page, then check again.",
  permissionsUnavailable: "Cannot check permissions: this Host does not serve the Settings page web API.",
  permissionsCheckedAt: "Checked at",
  permissionsPendingScopes: "Waiting for approval",
  permissionsUndeclaredScopes: "Not enabled in the console",
  permissionsWaitingApproval: "A tenant administrator can approve this request.",
  scopeMessageSend: "Send and receive messages",
  scopeMessageReceiveP2p: "Receive direct messages",
  scopeMessageReceiveGroupAt: "Receive group @-mentions",
  scopeMessageReceiveGroupAll: "Receive every group message",
  scopeChatRead: "Read chat information",
  scopeCardWrite: "Create and update cards",
  scopeMessageReaction: "Add emoji reactions to messages",
  scopeResourceDownload: "Download attachments",
  scopeMessageQuotedPrivate: "Read quoted messages in direct messages",
  scopeMessageQuotedGroup: "Read quoted messages in groups"
};
var ZH = {
  title: "\u98DE\u4E66 Agent",
  description: "\u901A\u8FC7\u957F\u8FDE\u63A5\u63A5\u5165\u98DE\u4E66\u3002\u79C1\u804A\u4E0E\u7FA4\u804A @ \u90FD\u4F1A\u5F00\u542F\u4F1A\u8BDD\uFF0C\u6BCF\u6761\u8BF7\u6C42\u5F97\u5230\u4E00\u5F20\u5B9E\u65F6\u66F4\u65B0\u7684\u8FDB\u5EA6\u5361\u7247\uFF1B\u8FD9\u91CC\u53EF\u4EE5\u67E5\u770B\u8FDE\u63A5\u72B6\u6001\u5E76\u6821\u9A8C\u98DE\u4E66\u6743\u9650\u3002",
  connection: "\u8FDE\u63A5",
  botEnabled: "\u542F\u7528\u98DE\u4E66\u673A\u5668\u4EBA",
  botEnabledHint: "\u5168\u5C40\u5F00\u5173\u3002\u5173\u95ED\u540E\u63D2\u4EF6\u4F1A\u65AD\u5F00\u98DE\u4E66\u957F\u8FDE\u63A5\uFF0C\u4E0D\u518D\u63A5\u6536\u6216\u56DE\u590D\u4EFB\u4F55\u6D88\u606F\uFF1B\u8BBE\u7F6E\u9875\u4E0E\u5DF2\u4FDD\u5B58\u7684\u51ED\u636E\u4ECD\u7136\u53EF\u7528\u3002\u4FDD\u5B58\u540E\u7ACB\u5373\u751F\u6548\u3002",
  binDir: "lark-cli \u76EE\u5F55",
  binDirHint: "\u5B58\u653E lark-cli \u53EF\u6267\u884C\u6587\u4EF6\u7684\u7EDD\u5BF9\u76EE\u5F55\u3002\u7559\u7A7A\u8868\u793A\u4F7F\u7528\u98DE\u4E66\u8FDE\u63A5\u5668\u7BA1\u7406\u7684\u90A3\u4E00\u4EFD\uFF1B\u53EA\u6709\u672C\u673A\u5B58\u5728\u591A\u4E2A\u5B89\u88C5\u3001\u5FC5\u987B\u6307\u5B9A\u67D0\u4E00\u4E2A\u65F6\u624D\u9700\u8981\u586B\u3002",
  accountSourceTitle: "\u8D26\u53F7\u6765\u81EA\u54EA\u91CC",
  accountSourceBody: "\u98DE\u4E66\u8FDE\u63A5\u7531\u5B98\u65B9 @deepseek-ai/dsh-feishu \u8FDE\u63A5\u5668\u8D1F\u8D23\uFF1A\u5B83\u7BA1\u7406 lark-cli\u3001\u8D26\u53F7\u7ED1\u5B9A\u7684\u5E94\u7528\uFF0C\u4EE5\u53CA\u98DE\u4E66\u5141\u8BB8\u7684\u6BCF\u4E2A\u5E94\u7528\u552F\u4E00\u7684\u90A3\u4E2A\u4E8B\u4EF6\u603B\u7EBF\u3002\u672C\u63D2\u4EF6\u53EA\u51B3\u5B9A\u8981\u4E0D\u8981\u63A5\u4E0A\u90A3\u6761\u603B\u7EBF\uFF0C\u6240\u4EE5\u8FD9\u91CC\u6CA1\u6709 App ID / Secret \u8F93\u5165\u6846\u3002\u5728\u8FDE\u63A5\u5668\u7684\u63D2\u4EF6\u9875\u5B89\u88C5\u5E76\u8FDE\u63A5\u8D26\u53F7\u540E\uFF0C\u672C\u9875\u4F1A\u663E\u793A\u5B9E\u65F6\u72B6\u6001\u3002",
  accountSourceOpen: "\u6253\u5F00\u98DE\u4E66\u8FDE\u63A5\u5668",
  domainFeishu: "\u98DE\u4E66\uFF08\u4E2D\u56FD\uFF09",
  domainLark: "Lark\uFF08\u56FD\u9645\uFF09",
  debug: "\u8BB0\u5F55\u6BCF\u4E2A\u4E8B\u4EF6",
  access: "\u8BBF\u95EE\u63A7\u5236",
  mode: "\u8C01\u53EF\u4EE5\u89E6\u53D1",
  accessEventsHint: "\u767D\u540D\u5355\u6321\u56DE\u7684\u6D88\u606F\u4F1A\u4E34\u65F6\u8BB0\u5728\u8FD9\u91CC\uFF1A\u70B9\u4E00\u4E0B\u5C31\u628A\u8FD9\u4E2A\u4EBA\uFF08\u7FA4\u804A\u8FD8\u4F1A\u628A\u7FA4\uFF09\u52A0\u8FDB\u4E0B\u9762\u7684\u540D\u5355\u5E76\u4FDD\u5B58\uFF0C\u7FA4\u91CC\u7684\u4EBA\u770B\u4E0D\u5230\u4EFB\u4F55\u63D0\u793A\u3002",
  accessEventsEmpty: "\u8FD8\u6CA1\u6709\u88AB\u6321\u56DE\u7684\u8BB0\u5F55\u3002\u6709\u4EBA\u88AB\u767D\u540D\u5355\u62E6\u4F4F\u65F6\uFF0C\u8FD9\u91CC\u4F1A\u7ACB\u523B\u51FA\u73B0\u4E00\u6761\u3002",
  accessEventsRefresh: "\u5237\u65B0",
  accessEventsClear: "\u5168\u90E8\u6E05\u7A7A",
  accessEventsUnavailable: "\u5F53\u524D Host \u6CA1\u6709\u63D0\u4F9B\u8BBE\u7F6E\u7F51\u9875\u63A5\u53E3\uFF0C\u8FD9\u91CC\u8BFB\u4E0D\u5230\u88AB\u6321\u56DE\u7684\u8BB0\u5F55\u3002",
  accessEventsOnlyAllowlist: "\u53EA\u6709\u300C\u4EC5\u767D\u540D\u5355\u300D\u6A21\u5F0F\u624D\u4F1A\u8BB0\u5F55\u88AB\u6321\u56DE\u7684\u6D88\u606F\uFF1B\u5F00\u653E\u6A21\u5F0F\u4E0B\u6CA1\u4EBA\u4F1A\u88AB\u62D2\u7EDD\u3002",
  accessEventGroup: "\u7FA4\u804A",
  accessEventP2p: "\u79C1\u804A",
  accessEventCount: "\u7B2C {count} \u6B21",
  accessEventChat: "\u7FA4",
  accessEventReasonChat: "\u7FA4\u4E0D\u5728\u5141\u8BB8\u7684\u7FA4\u91CC",
  accessEventReasonSender: "\u53D1\u6D88\u606F\u7684\u4EBA\u4E0D\u5728\u5141\u8BB8\u7684\u7528\u6237\u91CC",
  accessEventReasonUser: "\u53D1\u6D88\u606F\u7684\u4EBA\u4E0D\u5728\u5141\u8BB8\u7684\u7528\u6237\u91CC",
  accessAllow: "\u52A0\u5165\u767D\u540D\u5355",
  accessDismiss: "\u5FFD\u7565",
  accessAllowed: "\u5DF2\u52A0\u5165\u767D\u540D\u5355\u5E76\u4FDD\u5B58\uFF0C\u4ED6\u4E0B\u4E00\u6761\u6D88\u606F\u5C31\u80FD\u6B63\u5E38\u89E6\u53D1\u3002",
  accessAllowAlready: "\u672C\u6765\u5C31\u5728\u767D\u540D\u5355\u91CC\uFF0C\u5DF2\u628A\u8FD9\u6761\u8BB0\u5F55\u6E05\u6389\u3002",
  modeOpen: "\u4EFB\u4F55\u80FD\u7528\u673A\u5668\u4EBA\u7684\u4EBA",
  modeAllowlist: "\u4EC5\u767D\u540D\u5355\u4E2D\u7684\u7528\u6237\u4E0E\u7FA4",
  allowUsers: "\u5141\u8BB8\u7684\u7528\u6237",
  allowUsersHint: "\u6BCF\u884C\u4E00\u4E2A open_id\uFF08ou_\u2026\uFF09\uFF0C\u4E5F\u63A5\u53D7 `feishu:` \u524D\u7F00\u3002\u6240\u6709\u548C\u673A\u5668\u4EBA\u5BF9\u8BDD\u7684\u4EBA\u90FD\u8981\u5217\u5728\u8FD9\u91CC\uFF0C\u5305\u62EC\u767D\u540D\u5355\u7FA4\u91CC @ \u673A\u5668\u4EBA\u7684\u6210\u5458\u3002",
  allowChats: "\u5141\u8BB8\u7684\u7FA4",
  allowChatsHint: "\u6BCF\u884C\u4E00\u4E2A chat_id\uFF08oc_\u2026\uFF09\u3002\u5217\u5165\u7684\u7FA4\u53EA\u5BF9\u540C\u65F6\u5728\u300C\u5141\u8BB8\u7684\u7528\u6237\u300D\u91CC\u7684\u6210\u5458\u751F\u6548\u3002",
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
  agentPromptGlobal: "\u5168\u5C40\u63D0\u793A\u8BCD",
  agentPromptHint: "\u53EA\u6CE8\u5165\u5230\u672C\u63D2\u4EF6\u521B\u5EFA\u7684 Agent\uFF0C\u4E0D\u4F1A\u5F71\u54CD DSH \u5176\u4ED6\u4F1A\u8BDD\uFF1B\u4FEE\u6539\u540E\u4E0B\u4E00\u8F6E\u751F\u6548\u3002\u9002\u5408\u5199\u8C03\u7528\u7EA6\u5B9A\u3002",
  agentPromptOverride: "\u66FF\u6362 DSH \u5185\u7F6E\u7CFB\u7EDF\u63D0\u793A\u8BCD",
  agentPromptOverrideHint: "\u52FE\u9009\u540E\uFF0C\u4E0A\u9762\u7684\u6587\u672C\u4F1A\u66FF\u6362\u672C\u63D2\u4EF6\u521B\u5EFA\u7684 Agent \u7684 DSH \u4EBA\u683C\u4E0E\u57FA\u7840\u6307\u4EE4\u3002\u5DE5\u5177\u4F7F\u7528\u8BF4\u660E\u59CB\u7EC8\u4FDD\u7559\u2014\u2014\u5305\u62EC PTC \u7684 run_code SDK \u548C MCP \u670D\u52A1\u5668\u8BF4\u660E\u2014\u2014\u6587\u4EF6\u5F15\u7528\u89C4\u8303\u3001\u98DE\u4E66\u4F1A\u8BDD\u4E0A\u4E0B\u6587\u548C\u5361\u7247\u56DE\u590D\u7EA6\u5B9A\u4E5F\u4F1A\u9644\u52A0\u3002\u4E0D\u52FE\u9009\u5219\u4E0E\u539F\u6765\u4E00\u6837\u8FFD\u52A0\uFF1B\u7559\u7A7A\u65F6\u81EA\u52A8\u56DE\u5230\u9644\u52A0\u6A21\u5F0F\u3002",
  card: "\u5361\u7247",
  showTools: "\u663E\u793A\u5DE5\u5177\u8C03\u7528\u9762\u677F",
  showThinking: "\u663E\u793A\u601D\u8003\u6458\u8981\u9762\u677F",
  foldCodeBlocks: "\u4EE3\u7801\u5757\u6298\u53E0\uFF08\u4EC5\u5361\u7247\u72EC\u5360\u7ED3\u8BBA\uFF09",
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
  templateInlineHint: "\u975E\u7A7A\u65F6\u8986\u76D6\u4E0A\u9762\u7684\u547D\u540D\u6A21\u677F\u3002\u53EF\u7528\u533A\u5757\uFF1Aactivity\u3001ticket\u3001progress\u3001thinking\u3001tools\u3001result\u3001footer\u3002",
  templateHelpTitle: "\u4E0D\u4F1A\u5199\u6A21\u677F JSON\uFF1F",
  templateHelpTeaser: "\u5361\u7247\u6A21\u677F\u9700\u8981\u624B\u5199 JSON\uFF1A",
  templateHelpBody: "\u8BA9 DSH Agent \u6309\u4F60\u7684\u63CF\u8FF0\u4EE3\u5199\uFF1B\u6216\u4ECE\u5185\u7F6E\u6A21\u677F\u5F00\u59CB\u6539\uFF1B\u4E5F\u53EF\u4EE5\u590D\u5236\u5F15\u5BFC\u63D0\u793A\u8BCD\uFF0C\u7C98\u8D34\u5230\u4EFB\u610F Agent \u4F1A\u8BDD\u91CC\u3002",
  templateHelpAgent: "\u8BA9 Agent \u5E2E\u6211\u5199",
  templateHelpStarter: "\u586B\u5165\u5185\u7F6E\u6A21\u677F",
  templateHelpCopy: "\u590D\u5236\u5F15\u5BFC\u63D0\u793A\u8BCD",
  templateHelpCopied: "\u5F15\u5BFC\u63D0\u793A\u8BCD\u5DF2\u590D\u5236\uFF0C\u7C98\u8D34\u5230\u4EFB\u610F DSH \u4F1A\u8BDD\u5373\u53EF\u3002",
  templateHelpSession: "\u5DF2\u6253\u5F00\u4F1A\u8BDD\u5E76\u586B\u597D\u5F15\u5BFC\u63D0\u793A\u8BCD\uFF0C\u8865\u5145\u4F60\u7684\u9700\u6C42\u540E\u53D1\u9001\u5373\u53EF\u3002",
  templateHelpSessionFailed: "\u6CA1\u80FD\u6253\u5F00\u65B0\u4F1A\u8BDD\uFF0C\u5DF2\u6539\u4E3A\u590D\u5236\u5F15\u5BFC\u63D0\u793A\u8BCD\u3002",
  templateHelpConfirmReplace: "\u7528\u5185\u7F6E\u6A21\u677F\u66FF\u6362\u5F53\u524D\u6A21\u677F JSON\uFF1F",
  templateHelpReference: "\u901F\u67E5\u8868",
  templateHelpPlaceholders: "\u5360\u4F4D\u7B26",
  templateHelpSections: "\u533A\u5757",
  templateHelpDocs: "\u5B8C\u6574\u6559\u7A0B\uFF1Adocs/card-template.md \xB7 Agent \u5F15\u5BFC\uFF1Adocs/card-template-agent.md\uFF08\u90FD\u968F\u63D2\u4EF6\u5305\u53D1\u5E03\uFF09\u3002",
  templateInlineEmpty: "\u7559\u7A7A\u5219\u4F7F\u7528\u4E0A\u9762\u7684\u547D\u540D\u6A21\u677F\uFF08ticket / minimal\uFF09\u3002",
  templateInlineValid: "\u6821\u9A8C\u901A\u8FC7",
  templateInlineInvalid: "\u6A21\u677F\u6709\u9519\u8BEF",
  templateInlineWarnings: "\u63D0\u9192",
  interaction: "\u5BA1\u6279\u4E0E\u63D0\u95EE",
  forwardApprovals: "\u5DE5\u5177\u5BA1\u6279\u53D1\u5361\u7247\u8BE2\u95EE",
  forwardQuestions: "\u53CD\u95EE\u53D1\u5361\u7247\u8BE2\u95EE",
  answerTimeoutSec: "\u8D85\u65F6\u5931\u8D25\u5173\u95ED\uFF08\u79D2\uFF09",
  attachments: "\u5165\u7AD9\u9644\u4EF6",
  attachmentsEnabled: "\u628A\u5165\u7AD9\u56FE\u7247\u4E0E\u6587\u4EF6\u4FDD\u5B58\u5230\u5DE5\u4F5C\u533A",
  attachmentsHint: "\u4E0B\u8F7D\u9644\u4EF6\u9700\u8981 im:resource \u6743\u9650\uFF0C\u5C5E\u4E8E\u9700\u8981\u7BA1\u7406\u5458\u5BA1\u6279\u7684\u6743\u9650\u3002",
  attachmentsDirectory: "\u6536\u4EF6\u76EE\u5F55\uFF08\u76F8\u5BF9\u5DE5\u4F5C\u533A\uFF09",
  maxBytes: "\u9644\u4EF6\u5927\u5C0F\u4E0A\u9650\uFF08\u5B57\u8282\uFF09",
  reaction: "\u6D88\u606F\u8868\u60C5\u56DE\u590D",
  reactionEnabled: "\u7ED9\u89E6\u53D1\u4EFB\u52A1\u7684\u6D88\u606F\u52A0\u8868\u60C5\u56DE\u590D",
  reactionHint: "\u98DE\u4E66\u7684\u56DE\u590D\u63A5\u53E3\u4F7F\u7528 emoji_type \u8868\u60C5\u6807\u8BC6\uFF08\u4E0D\u662F Unicode emoji\uFF09\uFF1A\u6267\u884C\u4E2D\u300CTyping\u300D\uFF0C\u5B8C\u6210\u540E\u300CDONE\u300D\uFF0C\u5931\u8D25\u6539\u300CPETRIFIED\u300D\u3002\u8868\u60C5\u6E05\u5355\u89C1\u98DE\u4E66\u5F00\u653E\u5E73\u53F0\u7684\u300C\u6D88\u606F\u8868\u60C5\u56DE\u590D\u300D\u6587\u6863\u3002",
  reactionTyping: "\u6267\u884C\u4E2D\u7684 emoji_type",
  reactionTypingHint: "\u9ED8\u8BA4 Typing\u3002\u586B\u98DE\u4E66 emoji_type \u6807\u8BC6\uFF0C\u4E0D\u662F Unicode emoji\u3002",
  reactionDone: "\u5B8C\u6210\u65F6\u7684 emoji_type",
  reactionDoneHint: "\u9ED8\u8BA4 DONE\u3002\u586B\u98DE\u4E66 emoji_type \u6807\u8BC6\uFF0C\u4E0D\u662F Unicode emoji\u3002",
  reactionFailed: "\u5931\u8D25\u65F6\u7684 emoji_type",
  reactionFailedHint: "\u9ED8\u8BA4 PETRIFIED\u3002\u586B\u98DE\u4E66 emoji_type \u6807\u8BC6\uFF0C\u4E0D\u662F Unicode emoji\u3002",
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
  settingsTabs: "\u8BBE\u7F6E\u5206\u7EC4",
  tabConnection: "\u8FDE\u63A5",
  tabPermissions: "\u6743\u9650\u4E0E\u8BBF\u95EE",
  tabSession: "\u4F1A\u8BDD",
  tabCard: "\u5361\u7247",
  tabInteraction: "\u4EA4\u4E92",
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
  colorWathet: "\u6D45\u84DD",
  statusLabel: "\u8FDE\u63A5\u72B6\u6001",
  statusConnected: "\u5DF2\u8FDE\u63A5",
  statusConnecting: "\u8FDE\u63A5\u4E2D",
  statusReconnecting: "\u91CD\u8FDE\u4E2D",
  statusDisconnected: "\u672A\u8FDE\u63A5",
  statusError: "\u5F02\u5E38",
  statusNoCli: "\u672A\u627E\u5230 lark-cli",
  statusSignedOut: "\u8D26\u53F7\u672A\u8FDE\u63A5",
  statusBusTaken: "\u4E8B\u4EF6\u603B\u7EBF\u88AB\u5176\u4ED6\u8FDB\u7A0B\u5360\u7528",
  statusDisabled: "\u5DF2\u5173\u95ED",
  statusDisabledHint: "\u5168\u5C40\u5F00\u5173\u5DF2\u5173\u95ED\u3002\u6253\u5F00\u4E0A\u65B9\u5F00\u5173\u5E76\u4FDD\u5B58\u540E\uFF0C\u673A\u5668\u4EBA\u4F1A\u91CD\u65B0\u8FDE\u63A5\u98DE\u4E66\u3002",
  statusDetail: "\u8BE6\u60C5",
  statusAppId: "\u5E94\u7528",
  statusDomain: "\u57DF\u540D",
  statusBot: "\u673A\u5668\u4EBA",
  statusCli: "CLI",
  statusLastEvent: "\u6700\u8FD1\u4E8B\u4EF6",
  statusConversations: "\u4F1A\u8BDD\u6570",
  statusVersion: "\u7248\u672C",
  statusRefresh: "\u5237\u65B0",
  statusReconnect: "\u91CD\u65B0\u8FDE\u63A5",
  statusNever: "\u4ECE\u672A",
  statusUnavailable: "\u5F53\u524D\u5BBF\u4E3B\u672A\u63D0\u4F9B\u8BBE\u7F6E\u9875 Web API\u3002",
  statusLoadFailed: "\u8BFB\u53D6\u8FDE\u63A5\u72B6\u6001\u5931\u8D25\u3002",
  permissionsTitle: "\u6743\u9650",
  permissionsIntro: "\u673A\u5668\u4EBA\u9700\u8981\u4EE5\u4E0B\u98DE\u4E66\u5E94\u7528\u6743\u9650\u3002\u53EF\u5728\u6B64\u6821\u9A8C\u79DF\u6237\u6388\u6743\u72B6\u6001\uFF0C\u5E76\u76F4\u63A5\u53D1\u8D77\u7BA1\u7406\u5458\u6388\u6743\uFF0C\u65E0\u9700\u79BB\u5F00\u672C\u9875\u3002",
  permissionsCheck: "\u6821\u9A8C\u98DE\u4E66\u6743\u9650",
  permissionsRecheck: "\u91CD\u65B0\u6821\u9A8C",
  permissionsApply: "\u53D1\u8D77\u6388\u6743\u7533\u8BF7",
  permissionsChecking: "\u6B63\u5728\u6821\u9A8C\u6743\u9650\u2026",
  permissionsApplying: "\u6B63\u5728\u53D1\u8D77\u6388\u6743\u2026",
  permissionsComplete: "\u5FC5\u9700\u6743\u9650\u5DF2\u9F50\u5168\u3002",
  permissionsIncomplete: "\u7F3A\u5C11\u5FC5\u9700\u6743\u9650",
  permissionsOptionalMissing: "\u90E8\u5206\u53EF\u9009\u6743\u9650\u672A\u6388\u6743\uFF0C\u673A\u5668\u4EBA\u5C06\u4EE5\u964D\u7EA7\u80FD\u529B\u7EE7\u7EED\u8FD0\u884C\u3002",
  permissionsGranted: "\u5DF2\u6388\u6743",
  permissionsPending: "\u5C1A\u672A\u6388\u6743",
  permissionsUndeclared: "\u5E94\u7528\u672A\u5F00\u901A",
  permissionsRequiredBadge: "\u5FC5\u9700",
  permissionsOptionalBadge: "\u53EF\u9009",
  permissionsOpenConsole: "\u6253\u5F00\u5F00\u53D1\u8005\u540E\u53F0",
  permissionsApplied: "\u5DF2\u53D1\u8D77\u6388\u6743\u7533\u8BF7\uFF0C\u4ECD\u9700\u79DF\u6237\u7BA1\u7406\u5458\u5BA1\u6279\u3002",
  permissionsApplyDuplicate: "\u5DF2\u6709\u7533\u8BF7\u5728\u7B49\u5F85\u7BA1\u7406\u5458\u5BA1\u6279\u3002",
  permissionsApplyCooldown: "\u8BE5\u5E94\u7528\u7248\u672C\u7684\u5BA1\u6279\u914D\u989D\u5DF2\u7528\u5B8C\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002",
  permissionsApplyNoPending: "\u6CA1\u6709\u5F85\u7533\u8BF7\u7684\u6743\u9650\u3002",
  permissionsApplyAlreadyComplete: "\u5FC5\u9700\u6743\u9650\u5747\u5DF2\u6388\u6743\u3002",
  permissionsApplyNotApplicable: "\u5F53\u524D\u72B6\u6001\u65E0\u6CD5\u901A\u8FC7 API \u53D1\u8D77\u7533\u8BF7\u3002",
  permissionsApplyOverLimit: "\u8BE5\u5E94\u7528\u7248\u672C\u7684\u5BA1\u6279\u914D\u989D\u5DF2\u7528\u5B8C\uFF0C\u8BF7\u5728\u5F00\u53D1\u8005\u540E\u53F0\u5F00\u901A\u3002",
  permissionsApplySuperScope: "\u8FD9\u662F\u9AD8\u654F\u611F\u6743\u9650\uFF0C\u53EA\u80FD\u5728\u5F00\u53D1\u8005\u540E\u53F0\u5F00\u901A\u3002",
  permissionsFailed: "\u6743\u9650\u64CD\u4F5C\u5931\u8D25\u3002",
  permissionsNotConfigured: "\u98DE\u4E66\u8FDE\u63A5\u5668\u8FD8\u6CA1\u6709\u5DF2\u8FDE\u63A5\u7684\u8D26\u53F7\u3002\u53BB\u5B83\u7684\u63D2\u4EF6\u9875\u8FDE\u63A5\u540E\u91CD\u65B0\u6821\u9A8C\u3002",
  permissionsUnavailable: "\u65E0\u6CD5\u6821\u9A8C\uFF08\u5BBF\u4E3B\u672A\u63D0\u4F9B\u8BBE\u7F6E\u9875 Web API\uFF09\u3002",
  permissionsCheckedAt: "\u6821\u9A8C\u65F6\u95F4",
  permissionsPendingScopes: "\u7B49\u5F85\u5BA1\u6279",
  permissionsUndeclaredScopes: "\u540E\u53F0\u672A\u5F00\u901A",
  permissionsWaitingApproval: "\u53EF\u7531\u79DF\u6237\u7BA1\u7406\u5458\u5BA1\u6279\u8BE5\u7533\u8BF7\u3002",
  scopeMessageSend: "\u6536\u53D1\u5355\u804A\u4E0E\u7FA4\u804A\u6D88\u606F",
  scopeMessageReceiveP2p: "\u63A5\u6536\u5355\u804A\u6D88\u606F",
  scopeMessageReceiveGroupAt: "\u63A5\u6536\u7FA4\u91CC @ \u673A\u5668\u4EBA\u7684\u6D88\u606F",
  scopeMessageReceiveGroupAll: "\u63A5\u6536\u7FA4\u804A\u5168\u90E8\u6D88\u606F",
  scopeChatRead: "\u8BFB\u7FA4\u4FE1\u606F",
  scopeCardWrite: "\u521B\u5EFA\u4E0E\u66F4\u65B0\u5361\u7247",
  scopeMessageReaction: "\u7ED9\u6D88\u606F\u6DFB\u52A0\u8868\u60C5\u56DE\u590D",
  scopeResourceDownload: "\u4E0B\u8F7D\u6D88\u606F\u9644\u4EF6",
  scopeMessageQuotedPrivate: "\u8BFB\u53D6\u5355\u804A\u91CC\u88AB\u5F15\u7528\u6D88\u606F\u7684\u5185\u5BB9",
  scopeMessageQuotedGroup: "\u8BFB\u53D6\u7FA4\u804A\u91CC\u88AB\u5F15\u7528\u6D88\u606F\u7684\u5185\u5BB9"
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
var secondaryButtonStyle = {
  height: 30,
  padding: "0 12px",
  borderRadius: 8,
  border: "1px solid var(--dsw-alias-border-l1)",
  background: "var(--dsw-alias-bg-layer-1)",
  color: "var(--dsw-alias-label-primary)",
  fontSize: 12,
  cursor: "pointer"
};
var helpPanelStyle = {
  marginBottom: 14,
  padding: "12px 14px",
  borderRadius: 10,
  border: "1px dashed var(--dsw-alias-border-l2)",
  background: "var(--dsw-alias-bg-layer-2)",
  display: "flex",
  flexDirection: "column",
  gap: 8
};
var STATUS_POLL_INTERVAL_MS = 5e3;
var STATUS_PHASE_KEYS = {
  connected: "statusConnected",
  connecting: "statusConnecting",
  "no-cli": "statusNoCli",
  "signed-out": "statusSignedOut",
  "bus-taken": "statusBusTaken",
  error: "statusError",
  disabled: "statusDisabled"
};
var STATUS_PHASE_COLORS = {
  connected: "var(--dsw-alias-state-success-primary)",
  connecting: "var(--dsw-alias-state-warn-primary)",
  "no-cli": "var(--dsw-alias-state-warn-primary)",
  "signed-out": "var(--dsw-alias-state-warn-primary)",
  "bus-taken": "var(--dsw-alias-state-error-primary)",
  error: "var(--dsw-alias-state-error-primary)",
  disabled: "var(--dsw-alias-label-secondary)"
};
var SCOPE_LABEL_KEYS = {
  "message.send": "scopeMessageSend",
  "message.receive.p2p": "scopeMessageReceiveP2p",
  "message.receive.groupAt": "scopeMessageReceiveGroupAt",
  "message.receive.groupAll": "scopeMessageReceiveGroupAll",
  "chat.read": "scopeChatRead",
  "card.write": "scopeCardWrite",
  "message.reaction": "scopeMessageReaction",
  "resource.download": "scopeResourceDownload",
  "message.quoted.private": "scopeMessageQuotedPrivate",
  "message.quoted.group": "scopeMessageQuotedGroup"
};
var APPLY_CODE_KEYS = {
  applied: "permissionsApplied",
  duplicate: "permissionsApplyDuplicate",
  cooldown: "permissionsApplyCooldown",
  "no-pending": "permissionsApplyNoPending",
  "already-complete": "permissionsApplyAlreadyComplete",
  "not-applicable": "permissionsApplyNotApplicable",
  "over-limit": "permissionsApplyOverLimit",
  "super-scope": "permissionsApplySuperScope"
};
var SCOPE_STATUS_LABEL_KEYS = {
  granted: "permissionsGranted",
  pending: "permissionsPending",
  undeclared: "permissionsUndeclared"
};
var SCOPE_STATUS_COLORS = {
  granted: "var(--dsw-alias-state-success-primary)",
  pending: "var(--dsw-alias-state-warn-primary)",
  undeclared: "var(--dsw-alias-state-error-primary)",
  unknown: "var(--dsw-alias-label-secondary)"
};
var statusCardStyle = {
  marginBottom: 16,
  padding: "12px 14px",
  borderRadius: 10,
  border: "1px solid var(--dsw-alias-border-l1)",
  background: "var(--dsw-alias-bg-layer-2)",
  display: "flex",
  flexDirection: "column",
  gap: 10
};
var statusHeadStyle = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" };
var statusDotStyle = { width: 8, height: 8, borderRadius: "50%", display: "inline-block", flexShrink: 0 };
var statusGridStyle = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "6px 14px" };
var metaCellStyle = { display: "flex", flexDirection: "column", gap: 1, minWidth: 0 };
var metaLabelStyle = { fontSize: 11, lineHeight: "16px", color: "var(--dsw-alias-label-secondary)" };
var metaValueStyle = { fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-primary)", wordBreak: "break-word" };
var metaMonoStyle = { ...metaValueStyle, fontFamily: "ui-monospace, monospace", fontSize: 11 };
var statusActionsStyle = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" };
var permissionsPanelStyle = { display: "flex", flexDirection: "column", gap: 10 };
var permissionsIntroStyle = { margin: 0, fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" };
var permissionRowStyle = {
  padding: "8px 10px",
  borderRadius: 8,
  background: "var(--dsw-alias-bg-layer-2)",
  display: "flex",
  flexDirection: "column",
  gap: 3,
  minWidth: 0
};
var badgeStyle = {
  padding: "0 6px",
  borderRadius: 6,
  border: "1px solid var(--dsw-alias-border-l1)",
  fontSize: 10,
  lineHeight: "16px",
  color: "var(--dsw-alias-label-secondary)",
  whiteSpace: "nowrap"
};
var permissionScopesStyle = {
  fontFamily: "ui-monospace, monospace",
  fontSize: 10,
  lineHeight: "15px",
  color: "var(--dsw-alias-label-secondary)",
  wordBreak: "break-all"
};
var permissionDetailStyle = { fontSize: 11, lineHeight: "16px", color: "var(--dsw-alias-label-secondary)", wordBreak: "break-word" };
var permissionLinkStyle = { fontSize: 11, lineHeight: "16px", color: "var(--dsw-alias-brand-primary)", textDecoration: "none" };
var permissionsBannerStyles = {
  complete: {
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--dsw-alias-state-success-primary)",
    color: "var(--dsw-alias-state-success-primary)",
    fontSize: 12,
    lineHeight: "18px"
  },
  incomplete: {
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--dsw-alias-state-warn-primary)",
    color: "var(--dsw-alias-state-warn-primary)",
    fontSize: 12,
    lineHeight: "18px"
  },
  neutral: {
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--dsw-alias-border-l1)",
    color: "var(--dsw-alias-label-secondary)",
    fontSize: 12,
    lineHeight: "18px"
  }
};
var permissionsPrimaryButtonStyle = {
  height: 30,
  padding: "0 14px",
  borderRadius: 8,
  border: "none",
  background: "var(--dsw-alias-brand-primary)",
  color: "#fff",
  fontSize: 12,
  cursor: "pointer"
};
function formatTimestamp(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "";
  }
}
function maskDisplayAppId(raw) {
  const value = String(raw ?? "");
  if (value === "") return "";
  return value.includes("\u2026") ? value : maskAppId(value);
}
function statusFailureOf(cause) {
  if (cause instanceof ApiRequestError) {
    return {
      code: cause.code,
      status: cause.status,
      message: cause.message,
      // A 404 means the deployment has no Settings API at all; that is a
      // neutral state, not a red error the user should chase.
      unavailable: cause.status === 404
    };
  }
  return {
    code: "request-failed",
    status: null,
    message: cause instanceof Error ? cause.message : String(cause),
    unavailable: false
  };
}
function permissionsFailureOf(cause) {
  const requestError = cause instanceof ApiRequestError ? cause : null;
  const message = requestError !== null ? requestError.message : cause instanceof Error ? cause.message : String(cause);
  if (requestError !== null && requestError.status === 404) {
    return { kind: "unavailable", code: "http-404", message, feishuCode: null };
  }
  const code = requestError !== null && typeof requestError.code === "string" ? requestError.code : "request-failed";
  const details = requestError !== null && requestError.details !== null && typeof requestError.details === "object" ? requestError.details : null;
  const feishuCode = details !== null && Number.isFinite(Number(details.feishuCode)) ? Number(details.feishuCode) : null;
  if (code === "no-cli") return { kind: "not-configured", code, message, feishuCode: null };
  if (code === "not-configured") return { kind: "not-configured", code, message, feishuCode: null };
  if (code === "apply-failed" || code === "feishu-error") return { kind: "feishu", code, message, feishuCode };
  return { kind: "failed", code, message, feishuCode: null };
}
function scopeStatusOf(requirement) {
  if (requirement === null || typeof requirement !== "object") return "unknown";
  if (requirement.satisfied === true) return "granted";
  if (requirement.satisfied === false) {
    const pending = Array.isArray(requirement.pendingAlternatives) ? requirement.pendingAlternatives : [];
    return pending.length > 0 ? "pending" : "undeclared";
  }
  return "unknown";
}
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
var SETTINGS_TABS = [
  { key: "connection", label: "tabConnection" },
  { key: "permissions", label: "tabPermissions" },
  { key: "session", label: "tabSession" },
  { key: "card", label: "tabCard" },
  { key: "interaction", label: "tabInteraction" }
];
var tabBarStyle = {
  display: "flex",
  flexWrap: "wrap",
  gap: 4,
  marginBottom: 18,
  borderBottom: "0.5px solid var(--dsw-alias-border-l2)"
};
function tabButtonStyle(active) {
  return {
    padding: "8px 12px",
    marginBottom: -1,
    border: "none",
    borderBottom: active ? "2px solid var(--dsw-alias-brand-primary)" : "2px solid transparent",
    borderRadius: "6px 6px 0 0",
    background: "transparent",
    color: active ? "var(--dsw-alias-label-primary)" : "var(--dsw-alias-label-secondary)",
    fontSize: 13,
    fontWeight: active ? 600 : 500,
    cursor: "pointer"
  };
}
function TabBar({ active, onSelect, onKeyDown, t, uid }) {
  return h(
    "div",
    { role: "tablist", "aria-label": t("settingsTabs"), style: tabBarStyle, onKeyDown },
    ...SETTINGS_TABS.map(
      ({ key, label }) => h(
        "button",
        {
          key,
          type: "button",
          role: "tab",
          id: "feishu-agent-tab-" + key + "-" + uid,
          "aria-controls": "feishu-agent-panel-" + key + "-" + uid,
          "aria-selected": active === key,
          tabIndex: active === key ? 0 : -1,
          onClick: () => onSelect(key),
          style: tabButtonStyle(active === key)
        },
        t(label)
      )
    )
  );
}
function TabPanel({ tab, active, uid, children }) {
  const open = active === tab;
  return h(
    "div",
    {
      role: "tabpanel",
      id: "feishu-agent-panel-" + tab + "-" + uid,
      "aria-labelledby": "feishu-agent-tab-" + tab + "-" + uid,
      hidden: !open,
      // The hidden attribute is enough in a browser reset, but an author rule
      // on the host page could outrank the UA style; the inline display keeps
      // it decisive.
      style: open ? void 0 : { display: "none" }
    },
    children
  );
}
function ReferenceTable({ title, rows }) {
  return h(
    "div",
    null,
    h("div", { style: { fontSize: 12, fontWeight: 600, marginBottom: 4, color: "var(--dsw-alias-label-primary)" } }, title),
    h(
      "table",
      { style: { width: "100%", borderCollapse: "collapse", fontSize: 11, lineHeight: "16px" } },
      h(
        "tbody",
        null,
        ...rows.map(
          ([name, meaning]) => h(
            "tr",
            { key: name },
            h(
              "td",
              {
                style: {
                  padding: "2px 8px 2px 0",
                  verticalAlign: "top",
                  whiteSpace: "nowrap",
                  fontFamily: "ui-monospace, monospace",
                  color: "var(--dsw-alias-label-primary)"
                }
              },
              name
            ),
            h(
              "td",
              { style: { padding: "2px 0", verticalAlign: "top", color: "var(--dsw-alias-label-secondary)" } },
              meaning
            )
          )
        )
      )
    )
  );
}
var pluginSources = { form: null, catalog: null, settings: null };
var pluginActions = { openAgentSession: null };
async function copyText(text) {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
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
    inflight = Promise.all([call("models", "catalog"), call("presets", "list")]).then(([modelsResult, presetsResult]) => {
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
function BridgeStatusCard({ t, refreshToken, onStatus }) {
  const [status, setStatus] = import_react.default.useState(null);
  const [failure, setFailure] = import_react.default.useState(null);
  const [loading, setLoading] = import_react.default.useState(false);
  const [reconnecting, setReconnecting] = import_react.default.useState(false);
  const disposed = import_react.default.useRef(false);
  const inflight = import_react.default.useRef(false);
  import_react.default.useEffect(() => () => {
    disposed.current = true;
  }, []);
  import_react.default.useEffect(() => {
    if (typeof onStatus === "function") onStatus(status);
  }, [status, onStatus]);
  const load = import_react.default.useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    try {
      const value = await fetchStatus();
      if (disposed.current) return;
      setStatus(value === null || typeof value !== "object" ? null : value);
      setFailure(null);
    } catch (cause) {
      if (disposed.current) return;
      setFailure(statusFailureOf(cause));
    } finally {
      inflight.current = false;
      if (!disposed.current) setLoading(false);
    }
  }, []);
  import_react.default.useEffect(() => {
    load();
    const timer = setInterval(() => load(), STATUS_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load]);
  import_react.default.useEffect(() => {
    if (refreshToken > 0) load();
  }, [refreshToken, load]);
  const onReconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      const value = await reconnectBridge();
      if (disposed.current) return;
      if (value !== null && typeof value === "object" && value.status !== null && typeof value.status === "object") {
        setStatus(value.status);
      } else {
        await load();
      }
      setFailure(null);
    } catch (cause) {
      if (!disposed.current) setFailure(statusFailureOf(cause));
    } finally {
      if (!disposed.current) setReconnecting(false);
    }
  };
  const phase = status !== null && typeof status.phase === "string" ? status.phase : failure !== null ? "error" : "unknown";
  const phaseKey = STATUS_PHASE_KEYS[phase];
  const phaseLabel = failure !== null && status === null ? failure.unavailable ? t("statusUnavailable") : t("statusLoadFailed") : status === null ? t("loading") : phaseKey ? t(phaseKey) : t("statusLoadFailed");
  const neverLoaded = status === null;
  const dotColor = neverLoaded && failure !== null ? failure.unavailable ? "var(--dsw-alias-label-secondary)" : "var(--dsw-alias-state-error-primary)" : STATUS_PHASE_COLORS[phase] ?? "var(--dsw-alias-label-secondary)";
  const appIdText = maskDisplayAppId(status !== null && typeof status.appId === "string" ? status.appId : "") || "\u2014";
  const brandText = status !== null && typeof status.brand === "string" && status.brand === "lark" ? t("domainLark") : t("domainFeishu");
  const cliPath = status !== null && typeof status.cliPath === "string" && status.cliPath !== "" ? status.cliPath : "";
  const hintText = status !== null && typeof status.hint === "string" ? status.hint : "";
  const botName = status !== null && typeof status.botName === "string" ? status.botName : "";
  const lastEventText = status !== null && typeof status.lastEventAt === "number" && status.lastEventAt > 0 ? formatTimestamp(status.lastEventAt) || t("statusNever") : t("statusNever");
  const conversationsText = status !== null && Number.isFinite(status.conversations) ? String(status.conversations) : "\u2014";
  const versionText = status !== null && typeof status.version === "string" && status.version !== "" ? status.version : "\u2014";
  const detailText = status !== null && status.phase === "disabled" ? t("statusDisabledHint") : status !== null && (status.phase === "error" || status.phase === "bus-taken" || status.phase === "no-cli" || status.phase === "signed-out") && typeof status.detail === "string" ? status.detail : "";
  const meta = [
    { key: "app", label: t("statusAppId"), value: appIdText, mono: true },
    { key: "domain", label: t("statusDomain"), value: brandText, mono: false }
  ];
  if (botName !== "") meta.push({ key: "bot", label: t("statusBot"), value: botName, mono: false });
  if (cliPath !== "") meta.push({ key: "cli", label: t("statusCli"), value: cliPath, mono: true });
  meta.push(
    { key: "lastEvent", label: t("statusLastEvent"), value: lastEventText, mono: false },
    { key: "conversations", label: t("statusConversations"), value: conversationsText, mono: true },
    { key: "version", label: t("statusVersion"), value: versionText, mono: true }
  );
  const failureText = failure === null ? "" : failure.unavailable ? t("statusUnavailable") : (t("statusLoadFailed") + " " + (failure.message !== "" ? failure.message : "")).trim();
  const reconnectDisabled = reconnecting || status === null || status.phase === "connecting" || status.phase === "disabled";
  return h(
    "div",
    { "data-feishu-bridge-status": phase, style: statusCardStyle },
    h(
      "div",
      { style: statusHeadStyle },
      h("span", { style: { ...statusDotStyle, background: dotColor } }),
      h("span", { style: { fontSize: 13, fontWeight: 600, color: "var(--dsw-alias-label-primary)" } }, t("statusLabel")),
      h("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, "\xB7 " + phaseLabel)
    ),
    failureText !== "" ? h(
      "div",
      {
        role: "status",
        style: {
          fontSize: 12,
          lineHeight: "18px",
          color: failure !== null && failure.unavailable ? "var(--dsw-alias-label-secondary)" : "var(--dsw-alias-state-error-primary)"
        }
      },
      failureText
    ) : null,
    // The bus-taken and missing-scope cases come with a hint: the failure text
    // alone says what broke, not what to do about it.
    hintText !== "" ? h("div", { style: { fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" } }, hintText) : null,
    detailText !== "" ? h("div", { style: permissionDetailStyle }, t("statusDetail") + " \xB7 " + detailText) : null,
    h(
      "div",
      { style: statusGridStyle },
      ...meta.map(
        (entry) => h(
          "div",
          { key: entry.key, style: metaCellStyle },
          h("span", { style: metaLabelStyle }, entry.label),
          h("span", { style: entry.mono ? metaMonoStyle : metaValueStyle }, entry.value)
        )
      )
    ),
    h(
      "div",
      { style: statusActionsStyle },
      h(
        "button",
        {
          type: "button",
          disabled: loading,
          onClick: () => load(),
          style: { ...secondaryButtonStyle, opacity: loading ? 0.6 : 1, cursor: loading ? "not-allowed" : "pointer" }
        },
        t("statusRefresh")
      ),
      h(
        "button",
        {
          type: "button",
          disabled: reconnectDisabled,
          onClick: onReconnect,
          style: { ...secondaryButtonStyle, opacity: reconnectDisabled ? 0.6 : 1, cursor: reconnectDisabled ? "not-allowed" : "pointer" }
        },
        reconnecting ? t("statusReconnecting") : t("statusReconnect")
      )
    )
  );
}
function AccountSourceNote({ t }) {
  return h(
    "div",
    {
      "data-feishu-account-source": "1",
      style: {
        ...statusCardStyle,
        gap: 6,
        marginBottom: 12,
        background: "var(--dsw-alias-bg-secondary)"
      }
    },
    h(
      "div",
      { style: { fontSize: 13, fontWeight: 600, color: "var(--dsw-alias-label-primary)" } },
      t("accountSourceTitle")
    ),
    h(
      "div",
      { style: { fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" } },
      t("accountSourceBody")
    ),
    h(
      "div",
      { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
      h(
        "button",
        {
          type: "button",
          style: { ...secondaryButtonStyle, cursor: "pointer" },
          onClick: () => {
            try {
              pluginActions.openPluginsPage?.("@deepseek-ai/dsh-feishu");
            } catch {
            }
          }
        },
        t("accountSourceOpen")
      )
    )
  );
}
function PermissionsPanel({ t, features }) {
  const [phase, setPhase] = import_react.default.useState("idle");
  const [checked, setChecked] = import_react.default.useState(null);
  const [applied, setApplied] = import_react.default.useState(null);
  const [failure, setFailure] = import_react.default.useState(null);
  const disposed = import_react.default.useRef(false);
  import_react.default.useEffect(() => () => {
    disposed.current = true;
  }, []);
  const performApply = import_react.default.useCallback(async () => {
    setPhase("applying");
    setFailure(null);
    try {
      const value = await applyPermissions();
      if (disposed.current) return;
      setApplied(value !== null && typeof value === "object" ? value : null);
      if (value !== null && typeof value === "object" && value.check !== null && typeof value.check === "object") {
        setChecked(value.check);
      }
    } catch (cause) {
      if (!disposed.current) setFailure(permissionsFailureOf(cause));
    } finally {
      if (!disposed.current) setPhase("idle");
    }
  }, []);
  const runCheck = import_react.default.useCallback(async () => {
    if (phase !== "idle") return;
    setPhase("checking");
    setFailure(null);
    setApplied(null);
    try {
      const value = await checkPermissions();
      if (disposed.current) return;
      setChecked(value !== null && typeof value === "object" ? value : null);
      if (value !== null && typeof value === "object" && value.complete === false && value.canApply === true) {
        await performApply();
      }
    } catch (cause) {
      if (!disposed.current) setFailure(permissionsFailureOf(cause));
    } finally {
      if (!disposed.current) setPhase("idle");
    }
  }, [phase, performApply]);
  const onApply = () => {
    if (phase !== "idle") return;
    performApply();
  };
  const requirements = checked !== null && Array.isArray(checked.requirements) ? checked.requirements : requirementsFor(features);
  const consoleBase = checked !== null && typeof checked.consoleBase === "string" ? checked.consoleBase : "";
  const missingRequired = checked !== null && Array.isArray(checked.missingRequired) ? checked.missingRequired : [];
  const missingOptional = checked !== null && Array.isArray(checked.missingOptional) ? checked.missingOptional : [];
  const pendingScopes = checked !== null && Array.isArray(checked.pendingScopes) ? checked.pendingScopes : [];
  const undeclaredScopes = checked !== null && Array.isArray(checked.undeclaredScopes) ? checked.undeclaredScopes : [];
  const busy = phase !== "idle";
  const canApply = checked !== null && checked.complete === false && checked.canApply === true;
  const scopeRow = (requirement) => {
    const state = scopeStatusOf(requirement);
    const alternatives = Array.isArray(requirement.anyOf) ? requirement.anyOf.map(String) : [];
    const labelKey = SCOPE_LABEL_KEYS[requirement.key];
    const label = labelKey ? t(labelKey) : String(requirement.label?.zh ?? requirement.label?.en ?? requirement.key ?? "");
    const stateLabelKey = SCOPE_STATUS_LABEL_KEYS[state];
    const stateLabel = stateLabelKey ? t(stateLabelKey) : "";
    const grantedScope = requirement.grantedScope === null || requirement.grantedScope === void 0 ? "" : String(requirement.grantedScope);
    const undeclaredScope = Array.isArray(requirement.undeclaredAlternatives) && requirement.undeclaredAlternatives.length > 0 ? String(requirement.undeclaredAlternatives[0]) : alternatives[0] ?? "";
    const details = [];
    if (state === "granted" && grantedScope !== "") {
      details.push(h("div", { key: "granted", style: permissionDetailStyle }, "\u2713 " + grantedScope));
    } else if (state === "pending") {
      details.push(h("div", { key: "pending", style: permissionDetailStyle }, t("permissionsWaitingApproval")));
    } else if (state === "undeclared") {
      details.push(
        h(
          "div",
          { key: "undeclared", style: permissionDetailStyle },
          consoleBase !== "" && undeclaredScope !== "" ? h(
            "a",
            {
              href: scopeConsoleUrl(consoleBase, undeclaredScope),
              target: "_blank",
              rel: "noreferrer",
              style: permissionLinkStyle
            },
            t("permissionsOpenConsole")
          ) : h("span", null, t("permissionsUndeclared"))
        )
      );
    }
    return h(
      "div",
      { key: String(requirement.key ?? label), "data-feishu-scope-status": state, style: permissionRowStyle },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
        h(
          "span",
          { style: { fontSize: 12, lineHeight: "18px", fontWeight: 500, color: "var(--dsw-alias-label-primary)" } },
          label
        ),
        h("span", { style: badgeStyle }, requirement.required ? t("permissionsRequiredBadge") : t("permissionsOptionalBadge")),
        stateLabel !== "" ? h(
          "span",
          { style: { marginLeft: "auto", fontSize: 11, lineHeight: "16px", color: SCOPE_STATUS_COLORS[state] } },
          stateLabel
        ) : null
      ),
      h("div", { style: permissionScopesStyle }, alternatives.join(" \xB7 ")),
      ...details
    );
  };
  const banner = checked === null || typeof checked.complete !== "boolean" ? null : h(
    "div",
    { role: "status", style: checked.complete ? permissionsBannerStyles.complete : permissionsBannerStyles.incomplete },
    checked.complete ? t("permissionsComplete") : t("permissionsIncomplete") + " \xB7 " + missingRequired.length
  );
  const metaNodes = [];
  if (checked !== null && typeof checked.checkedAt === "number" && checked.checkedAt > 0) {
    metaNodes.push(
      h(
        "div",
        { key: "checkedAt", style: permissionDetailStyle },
        t("permissionsCheckedAt") + " \xB7 " + (formatTimestamp(checked.checkedAt) || "\u2014")
      )
    );
  }
  if (pendingScopes.length > 0) {
    metaNodes.push(
      h(
        "div",
        { key: "pendingScopes", style: permissionDetailStyle },
        t("permissionsPendingScopes") + " \xB7 ",
        h("span", { style: permissionScopesStyle }, pendingScopes.join(" \xB7 "))
      )
    );
  }
  if (undeclaredScopes.length > 0) {
    metaNodes.push(
      h(
        "div",
        { key: "undeclaredScopes", style: permissionDetailStyle },
        t("permissionsUndeclaredScopes") + " \xB7 ",
        h("span", { style: permissionScopesStyle }, undeclaredScopes.join(" \xB7 "))
      )
    );
  }
  let appliedNode = null;
  if (applied !== null) {
    const codeKey = APPLY_CODE_KEYS[applied.code];
    const appliedText = codeKey ? t(codeKey) : t("permissionsApplied");
    const message = typeof applied.message === "string" && applied.message !== "" && applied.message !== appliedText ? applied.message : "";
    appliedNode = h(
      "div",
      { role: "status", style: applied.code === "applied" ? permissionsBannerStyles.complete : permissionsBannerStyles.neutral },
      message === "" ? appliedText : appliedText + " \xB7 " + message
    );
  }
  let failureNode = null;
  if (failure !== null) {
    let text = "";
    let muted = false;
    if (failure.kind === "unavailable") {
      text = t("permissionsUnavailable");
      muted = true;
    } else if (failure.kind === "not-configured") {
      text = t("permissionsNotConfigured");
      muted = true;
    } else if (failure.kind === "feishu") {
      const hint = failure.feishuCode === 212003 ? t("permissionsApplyOverLimit") : failure.feishuCode === 212001 ? t("permissionsApplySuperScope") : "";
      text = [failure.message, hint].filter((part) => typeof part === "string" && part !== "").join(" \xB7 ");
    } else {
      text = (t("permissionsFailed") + " " + failure.message).trim();
    }
    failureNode = h(
      "div",
      {
        role: "alert",
        style: {
          fontSize: 12,
          lineHeight: "18px",
          color: muted ? "var(--dsw-alias-label-secondary)" : "var(--dsw-alias-state-error-primary)",
          wordBreak: "break-word"
        }
      },
      text
    );
  }
  const primaryLabel = phase === "checking" ? t("permissionsChecking") : phase === "applying" ? t("permissionsApplying") : checked !== null ? t("permissionsRecheck") : t("permissionsCheck");
  return h(
    "div",
    { "data-feishu-permissions": phase, style: permissionsPanelStyle },
    h("p", { style: permissionsIntroStyle }, t("permissionsIntro")),
    banner,
    missingOptional.length > 0 ? h("div", { style: permissionDetailStyle }, t("permissionsOptionalMissing") + " \xB7 " + missingOptional.length) : null,
    h("div", { style: { display: "flex", flexDirection: "column", gap: 6 } }, ...requirements.map(scopeRow)),
    ...metaNodes,
    appliedNode,
    failureNode,
    h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
      h(
        "button",
        {
          type: "button",
          disabled: busy,
          onClick: runCheck,
          style: {
            ...permissionsPrimaryButtonStyle,
            opacity: busy ? 0.6 : 1,
            cursor: busy ? "not-allowed" : "pointer"
          }
        },
        primaryLabel
      ),
      canApply ? h(
        "button",
        {
          type: "button",
          disabled: busy,
          onClick: onApply,
          style: {
            ...secondaryButtonStyle,
            opacity: busy ? 0.6 : 1,
            cursor: busy ? "not-allowed" : "pointer"
          }
        },
        t("permissionsApply")
      ) : null
    )
  );
}
var ACCESS_EVENT_POLL_MS = 8e3;
function AccessEventsPanel({ t, mode, onAllowed }) {
  const [events, setEvents] = import_react.default.useState(null);
  const [failure, setFailure] = import_react.default.useState("");
  const [busy, setBusy] = import_react.default.useState("");
  const [flash, setFlash] = import_react.default.useState("");
  const disposed = import_react.default.useRef(false);
  const inflight = import_react.default.useRef(false);
  import_react.default.useEffect(() => () => {
    disposed.current = true;
  }, []);
  const load = import_react.default.useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const value = await fetchAccessEvents();
      if (disposed.current) return;
      setEvents(Array.isArray(value?.events) ? value.events : []);
      setFailure("");
    } catch (cause) {
      if (disposed.current) return;
      const unavailable = cause instanceof ApiRequestError && cause.status === 404;
      setFailure(unavailable ? t("accessEventsUnavailable") : cause instanceof Error ? cause.message : String(cause));
    } finally {
      inflight.current = false;
    }
  }, []);
  const watching = mode === "allowlist";
  import_react.default.useEffect(() => {
    if (!watching) return void 0;
    void load();
    const timer = setInterval(() => load(), ACCESS_EVENT_POLL_MS);
    return () => clearInterval(timer);
  }, [load, watching]);
  const act = async (rowId, action) => {
    if (busy !== "") return;
    setBusy(rowId);
    setFlash("");
    try {
      const value = action === "allow" ? await allowAccessEvent(rowId) : await dismissAccessEvent(rowId);
      if (disposed.current) return;
      setEvents(Array.isArray(value?.events) ? value.events : []);
      setFailure("");
      if (action === "allow") {
        setFlash(value?.allowed?.alreadyPresent === true ? t("accessAllowAlready") : t("accessAllowed"));
        if (typeof onAllowed === "function") onAllowed(value?.allowed ?? {});
      }
    } catch (cause) {
      if (disposed.current) return;
      setFailure(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (!disposed.current) setBusy("");
    }
  };
  const onClear = async () => {
    if (busy !== "") return;
    setBusy("*");
    setFlash("");
    try {
      await clearAccessEvents();
      if (!disposed.current) {
        setEvents([]);
        setFailure("");
      }
    } catch (cause) {
      if (!disposed.current) setFailure(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (!disposed.current) setBusy("");
    }
  };
  const rows = Array.isArray(events) ? events : null;
  const allowlistOff = mode !== "allowlist";
  const head = h(
    "div",
    { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 } },
    h(
      "div",
      { style: { flex: 1, fontSize: 12, color: "var(--dsw-alias-label-secondary)", lineHeight: "18px" } },
      t("accessEventsHint")
    ),
    h(
      "button",
      { type: "button", disabled: busy !== "" || rows === null || rows.length === 0, onClick: onClear, style: { ...secondaryButtonStyle, opacity: busy !== "" ? 0.6 : 1 } },
      t("accessEventsClear")
    ),
    h(
      "button",
      { type: "button", disabled: busy !== "", onClick: () => {
        void load();
      }, style: { ...secondaryButtonStyle, opacity: busy !== "" ? 0.6 : 1 } },
      t("accessEventsRefresh")
    )
  );
  if (allowlistOff) {
    return h(
      "div",
      { style: { marginBottom: 14 } },
      h(
        "div",
        { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", lineHeight: "18px" } },
        t("accessEventsOnlyAllowlist")
      )
    );
  }
  if (rows === null) {
    return h(
      "div",
      { style: { marginBottom: 14, fontSize: 12, color: "var(--dsw-alias-label-secondary)" } },
      failure !== "" ? failure : t("loading")
    );
  }
  if (rows.length === 0) {
    return h(
      "div",
      { "data-feishu-access-events": "empty", style: { marginBottom: 14 } },
      head,
      h(
        "div",
        { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", lineHeight: "18px" } },
        failure !== "" ? failure : t("accessEventsEmpty")
      )
    );
  }
  return h(
    "div",
    { "data-feishu-access-events": "list", style: { marginBottom: 16 } },
    head,
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: 8 } },
      ...rows.map(
        (row) => h(
          "div",
          {
            key: String(row.id),
            "data-feishu-access-event": String(row.id),
            style: {
              border: "0.5px solid var(--dsw-alias-border-l2)",
              borderRadius: 8,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              background: "var(--dsw-alias-bg-l2, transparent)"
            }
          },
          h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 } },
            h(
              "span",
              { style: { fontSize: 11, padding: "1px 6px", borderRadius: 4, background: "var(--dsw-alias-bg-l3, rgba(0,0,0,0.06))", color: "var(--dsw-alias-label-secondary)" } },
              row.chatType === "group" ? t("accessEventGroup") : t("accessEventP2p")
            ),
            // The name is what the admin recognises; the open_id is what the
            // allowlist stores, so both are shown — the name first, at reading
            // size, and the id beside it in the same monospace face as the chat.
            h(
              "span",
              { style: { fontSize: 13, fontWeight: 600, color: "var(--dsw-alias-label-primary)" } },
              row.senderName !== "" ? row.senderName : row.senderOpenId
            ),
            row.senderName !== "" ? h(
              "span",
              { style: { fontSize: 11, color: "var(--dsw-alias-label-secondary)", fontFamily: "ui-monospace, monospace" } },
              row.senderOpenId
            ) : null,
            row.count > 1 ? h("span", { style: { fontSize: 11, color: "var(--dsw-alias-label-secondary)" } }, t("accessEventCount").replace("{count}", String(row.count))) : null,
            h(
              "span",
              { style: { flex: 1, minWidth: 0, fontSize: 11, color: "var(--dsw-alias-label-secondary)", textAlign: "right" } },
              formatTimestamp(row.lastAt)
            )
          ),
          row.chatType === "group" ? h(
            "div",
            { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", fontFamily: "ui-monospace, monospace" } },
            `${t("accessEventChat")} ${row.chatName !== "" ? `${row.chatName} ` : ""}${row.chatId}`
          ) : null,
          h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 } },
            h(
              "span",
              { style: { fontSize: 11, color: "var(--dsw-alias-state-warn-primary, var(--dsw-alias-label-secondary))" } },
              row.reason === "chat-not-allowlisted" ? t("accessEventReasonChat") : row.reason === "sender-not-allowlisted" ? t("accessEventReasonSender") : t("accessEventReasonUser")
            ),
            row.text !== "" ? h("span", { style: { flex: 1, minWidth: 120, fontSize: 11, color: "var(--dsw-alias-label-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, `\u300C${row.text}\u300D`) : h("span", { style: { flex: 1 } }),
            h(
              "button",
              {
                type: "button",
                disabled: busy !== "",
                onClick: () => {
                  void act(String(row.id), "allow");
                },
                style: { ...permissionsPrimaryButtonStyle, height: 26, opacity: busy !== "" ? 0.6 : 1, cursor: busy !== "" ? "not-allowed" : "pointer" }
              },
              t("accessAllow")
            ),
            h(
              "button",
              {
                type: "button",
                disabled: busy !== "",
                onClick: () => {
                  void act(String(row.id), "dismiss");
                },
                style: { ...secondaryButtonStyle, height: 26, opacity: busy !== "" ? 0.6 : 1 }
              },
              t("accessDismiss")
            )
          )
        )
      )
    ),
    flash !== "" ? h("div", { role: "status", style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } }, flash) : null,
    failure !== "" ? h("div", { role: "alert", style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary)" } }, failure) : null
  );
}
function FeishuAgentBody({ state, mutate, t, catalog, loadCatalog, onSaved, settings }) {
  const [advanced, setAdvanced] = import_react.default.useState(false);
  const [draft, setDraft] = import_react.default.useState({});
  const [busy, setBusy] = import_react.default.useState(false);
  const [failed, setFailed] = import_react.default.useState(false);
  const [savedAt, setSavedAt] = import_react.default.useState(0);
  const [saveError, setSaveError] = import_react.default.useState("");
  const [helpNote, setHelpNote] = import_react.default.useState("");
  const [statusRefreshToken, setStatusRefreshToken] = import_react.default.useState(0);
  const [activeTab, setActiveTab] = import_react.default.useState("connection");
  const tabUid = import_react.default.useId();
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
  const edit = (path, next) => {
    setDraft((current2) => ({ ...current2, [path.join(".")]: next }));
    setFailed(false);
  };
  const current = (path, fallback) => {
    const key = path.join(".");
    return key in draft ? draft[key] : read(value, path, fallback);
  };
  const inlineTemplate = String(current(["card", "templateInline"], "") ?? "");
  const inlineReport = inlineTemplate.trim().length > 0 ? validateCardTemplate(inlineTemplate) : null;
  const templatePrompt = () => buildCardAgentPrompt(String(current(["card", "templateInline"], "") ?? ""));
  const onOpenAgent = async () => {
    const prompt = templatePrompt();
    let opened = false;
    try {
      opened = pluginActions.openAgentSession?.(prompt) === true;
    } catch {
      opened = false;
    }
    if (opened) {
      setHelpNote(t("templateHelpSession"));
      return;
    }
    const copied = await copyText(prompt);
    setHelpNote(copied ? t("templateHelpCopied") : t("templateHelpSessionFailed"));
  };
  const onCopyPrompt = async () => {
    const copied = await copyText(templatePrompt());
    setHelpNote(copied ? t("templateHelpCopied") : t("templateHelpSessionFailed"));
  };
  const onLoadStarter = () => {
    const existing = String(current(["card", "templateInline"], "") ?? "");
    if (existing.trim().length > 0 && typeof window !== "undefined" && typeof window.confirm === "function") {
      if (!window.confirm(t("templateHelpConfirmReplace"))) return;
    }
    edit(["card", "templateInline"], starterTemplateJson());
    setHelpNote("");
  };
  const templateStatus = () => {
    if (inlineReport === null) {
      return h(
        "div",
        { style: { marginTop: 6, fontSize: 11, color: "var(--dsw-alias-label-secondary)" } },
        t("templateInlineEmpty")
      );
    }
    const stats = inlineReport.stats;
    const summaryText = `${stats.bytes} B \xB7 ${stats.elementCount} \u5143\u7D20 \xB7 ${stats.sections.length} \u533A\u5757 \xB7 ${stats.placeholders.length} \u5360\u4F4D\u7B26`;
    const rows = [];
    if (inlineReport.errors.length > 0) {
      rows.push(
        h(
          "div",
          { key: "head", style: { color: "var(--dsw-alias-state-error-primary)", fontSize: 12 } },
          `${t("templateInlineInvalid")} \xB7 ${summaryText}`
        )
      );
      inlineReport.errors.slice(0, 4).forEach((issue, index) => {
        rows.push(
          h(
            "div",
            {
              key: `error-${index}`,
              style: {
                color: "var(--dsw-alias-state-error-primary)",
                fontSize: 11,
                lineHeight: "16px"
              }
            },
            `${issue.code}${issue.path ? ` @ ${issue.path}` : ""}\uFF1A${issue.message}`
          )
        );
      });
      if (inlineReport.errors.length > 4) {
        rows.push(
          h(
            "div",
            { key: "error-more", style: { fontSize: 11, color: "var(--dsw-alias-label-secondary)" } },
            `\u2026\u8FD8\u6709 ${inlineReport.errors.length - 4} \u6761\u9519\u8BEF`
          )
        );
      }
    } else {
      rows.push(
        h(
          "div",
          { key: "head", style: { color: "var(--dsw-alias-state-success-primary)", fontSize: 12 } },
          `\u2713 ${t("templateInlineValid")} \xB7 ${summaryText}`
        )
      );
      inlineReport.warnings.slice(0, 4).forEach((issue, index) => {
        rows.push(
          h(
            "div",
            {
              key: `warning-${index}`,
              style: { color: "var(--dsw-alias-state-warn-primary)", fontSize: 11, lineHeight: "16px" }
            },
            `${t("templateInlineWarnings")} \xB7 ${issue.code}${issue.path ? ` @ ${issue.path}` : ""}\uFF1A${issue.message}`
          )
        );
      });
    }
    return h("div", { style: { marginTop: 6, display: "flex", flexDirection: "column", gap: 2 } }, ...rows);
  };
  const onSave = async () => {
    setBusy(true);
    setFailed(false);
    setSaveError("");
    try {
      const ops = buildSaveOps(draft);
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
      setStatusRefreshToken((token) => token + 1);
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
  const onTabKeyDown = (event) => {
    const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (offset === 0) return;
    event.preventDefault();
    const index = SETTINGS_TABS.findIndex((entry) => entry.key === activeTab);
    const next = SETTINGS_TABS[(index + offset + SETTINGS_TABS.length) % SETTINGS_TABS.length];
    setActiveTab(next.key);
    if (typeof document !== "undefined") document.getElementById("feishu-agent-tab-" + next.key + "-" + tabUid)?.focus();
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
    h(TabBar, { active: activeTab, onSelect: setActiveTab, onKeyDown: onTabKeyDown, t, uid: tabUid }),
    h(
      TabPanel,
      { tab: "connection", active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t("connection") },
        h(
          "div",
          {
            "data-feishu-bot-switch": current(["connection", "enabled"], true) === false ? "off" : "on",
            style: { ...statusCardStyle, gap: 2, marginBottom: 12 }
          },
          h(Toggle, {
            label: t("botEnabled"),
            checked: current(["connection", "enabled"], true) !== false,
            disabled,
            onChange: (next) => edit(["connection", "enabled"], next)
          }),
          h(
            "div",
            { style: { fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" } },
            t("botEnabledHint")
          )
        ),
        h(BridgeStatusCard, {
          t,
          refreshToken: statusRefreshToken
        }),
        h(AccountSourceNote, { t }),
        // The CLI location is the only connection setting this plugin owns. It
        // is normally empty: the connector manages one installation, and pinning
        // a directory is only for a deployment with several.
        textField(["connection", "binDir"], t("binDir"), t("binDirHint")),
        h(Toggle, {
          label: t("debug"),
          checked: current(["connection", "debug"], false) === true,
          disabled,
          onChange: (next) => edit(["connection", "debug"], next)
        })
      )
    ),
    h(
      TabPanel,
      { tab: "permissions", active: activeTab, uid: tabUid },
      h(
        Section,
        { title: t("permissionsTitle") },
        h(PermissionsPanel, {
          t,
          features: {
            requireMentionInGroup: current(["access", "requireMentionInGroup"], true) === true,
            attachmentsEnabled: current(["attachments", "enabled"], true) === true,
            quotedContext: current(["session", "context", "quoted"], true) !== false
          }
        })
      ),
      h(
        Section,
        { title: t("access") },
        selectField(["access", "mode"], t("mode"), [
          ["open", "modeOpen"],
          ["allowlist", "modeAllowlist"]
        ]),
        // Recent refusals come first: in allowlist mode they are the actionable
        // part of this section (who was turned away, and the button that fixes
        // it), while the two textareas below stay the authoritative lists.
        h(AccessEventsPanel, {
          t,
          mode: String(current(["access", "mode"], "open")),
          // The button writes the real configuration underneath this form. Two
          // things have to follow it: a buffered edit of either list is dropped
          // (otherwise pressing Save later would write the pre-click values back
          // over what the button just added), and the snapshot is refreshed so
          // the textareas show the stored lists.
          onAllowed: () => {
            setDraft((currentDraft) => {
              const next = { ...currentDraft };
              delete next["access.allowUsers"];
              delete next["access.allowChats"];
              return next;
            });
            if (typeof onSaved === "function") onSaved();
          }
        }),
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
      )
    ),
    h(
      TabPanel,
      { tab: "session", active: activeTab, uid: tabUid },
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
        h(Toggle, {
          label: t("agentPromptOverride"),
          checked: current(["session", "promptOverride"], false) === true,
          disabled,
          onChange: (next) => edit(["session", "promptOverride"], next)
        }),
        textAreaField(
          ["session", "prompt"],
          current(["session", "promptOverride"], false) === true ? t("agentPromptGlobal") : t("agentPrompt"),
          current(["session", "promptOverride"], false) === true ? t("agentPromptOverrideHint") : t("agentPromptHint"),
          5
        )
      )
    ),
    h(
      TabPanel,
      { tab: "card", active: activeTab, uid: tabUid },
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
          label: t("foldCodeBlocks"),
          checked: current(["card", "foldCodeBlocks"], true) === true,
          disabled,
          onChange: (next) => edit(["card", "foldCodeBlocks"], next)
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
        advanced ? null : h(
          "div",
          { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 4 } },
          h(
            "span",
            { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } },
            t("templateHelpTeaser")
          ),
          h(
            "button",
            { type: "button", disabled, onClick: onOpenAgent, style: secondaryButtonStyle },
            t("templateHelpAgent")
          )
        ),
        advanced ? h(
          "div",
          { style: { marginTop: 8 } },
          h(
            "div",
            { style: helpPanelStyle },
            h(
              "div",
              { style: { fontSize: 13, fontWeight: 600, color: "var(--dsw-alias-label-primary)" } },
              t("templateHelpTitle")
            ),
            h(
              "p",
              { style: { margin: 0, fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" } },
              t("templateHelpBody")
            ),
            h(
              "div",
              { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
              h(
                "button",
                { type: "button", disabled, onClick: onOpenAgent, style: secondaryButtonStyle },
                t("templateHelpAgent")
              ),
              h(
                "button",
                { type: "button", disabled, onClick: onLoadStarter, style: secondaryButtonStyle },
                t("templateHelpStarter")
              ),
              h(
                "button",
                { type: "button", disabled, onClick: onCopyPrompt, style: secondaryButtonStyle },
                t("templateHelpCopy")
              )
            ),
            helpNote ? h(
              "div",
              { role: "status", style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" } },
              helpNote
            ) : null,
            h(
              "details",
              null,
              h(
                "summary",
                { style: { cursor: "pointer", fontSize: 12, color: "var(--dsw-alias-label-secondary)" } },
                t("templateHelpReference")
              ),
              h(
                "div",
                {
                  style: {
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                    gap: 16,
                    marginTop: 8
                  }
                },
                h(ReferenceTable, {
                  title: t("templateHelpPlaceholders"),
                  rows: PLACEHOLDER_DOCS.map((entry) => [`{{${entry.name}}}`, entry.summary])
                }),
                h(ReferenceTable, {
                  title: t("templateHelpSections"),
                  rows: SECTION_DOCS.map((entry) => [entry.name, entry.summary])
                })
              )
            ),
            h(
              "div",
              { style: { fontSize: 11, lineHeight: "16px", color: "var(--dsw-alias-label-secondary)" } },
              t("templateHelpDocs")
            )
          ),
          textField(["card", "template"], t("template"), t("templateHint"), { placeholder: "ticket" }),
          h(
            Field,
            { label: t("templateInline"), hint: t("templateInlineHint") },
            h("textarea", {
              value: inlineTemplate,
              disabled,
              onChange: (event) => edit(["card", "templateInline"], event.target.value),
              style: { ...textareaStyle, minHeight: 120, fontFamily: "ui-monospace, monospace", fontSize: 12 }
            }),
            templateStatus()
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
      )
    ),
    h(
      TabPanel,
      { tab: "interaction", active: activeTab, uid: tabUid },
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
        Section,
        { title: t("reaction") },
        h(Toggle, {
          label: t("reactionEnabled"),
          checked: current(["reaction", "enabled"], true) === true,
          disabled,
          onChange: (next) => edit(["reaction", "enabled"], next)
        }),
        h("p", { style: { margin: "0 0 12px", fontSize: 12, lineHeight: "18px", color: "var(--dsw-alias-label-secondary)" } }, t("reactionHint")),
        h(
          "div",
          { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 } },
          textField(["reaction", "typing"], t("reactionTyping"), t("reactionTypingHint"), { placeholder: "Typing" }),
          textField(["reaction", "done"], t("reactionDone"), t("reactionDoneHint"), { placeholder: "DONE" }),
          textField(["reaction", "failed"], t("reactionFailed"), t("reactionFailedHint"), { placeholder: "PETRIFIED" })
        )
      )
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
var RESULT_FENCE_LANGUAGES = ["result", "feishu-result"];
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
function HideResultFence() {
  return null;
}
var index_default = {
  // `remote` and its namespaces are separate Cordis services: the container
  // alone cannot read a namespace, and a runtime ctx.inject never resolves one.
  // The namespaces ship with the web-app bundle, so they are static deps here.
  inject: ["slots", "configForms", "locale", "remote", "remote.models", "remote.agentPresets", "remote.settings"],
  apply(ctx) {
    ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), "feishu-agent: settings dictionaries");
    pluginActions.openAgentSession = (prompt) => {
      try {
        const service = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : void 0;
        const uiWorkspace = service ?? ctx.uiWorkspace;
        if (!uiWorkspace || typeof uiWorkspace.startSession !== "function") return false;
        uiWorkspace.startSession(void 0, { prompt, whenDraftExists: "append" });
        return true;
      } catch {
        return false;
      }
    };
    const form = ctx.configForms.get(ENTRY_ID);
    const catalog = createCatalog({
      models: ctx.remote.models,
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
    for (const key of RESULT_FENCE_LANGUAGES) {
      ctx.effect(
        () => ctx.slots.inject(
          "conversation.chat.markdown.fence",
          () => ctx.slots.register(
            {
              name: "conversation.chat.markdown.fence",
              key,
              id: `feishu-agent/result-fence/${key}`
            },
            HideResultFence
          )
        ),
        `feishu-agent: hide ${key} fence`
      );
    }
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
