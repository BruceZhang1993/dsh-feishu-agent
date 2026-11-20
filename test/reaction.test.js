import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { TurnView } from "../lib/card/renderer.js";
import { resolveTemplate } from "../lib/card/template.js";
import { ConversationManager } from "../lib/session/manager.js";
import { TaskReactions, normalizeEmojiType, terminalMarkFor } from "../lib/reaction.js";
import { SessionRegistry } from "../lib/session/registry.js";

/** Config-shaped object backed by plain values. */
function fakeConfig(values) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { get: () => value }]));
}

/**
 * A Feishu client double that records reaction calls.
 *
 * `failAdd` / `failRemove` let a test reproduce the two ways Feishu says no:
 * an invalid emoji_type (231001) and a reaction that is already gone.
 *
 * @returns {{ client: object, calls: string[] }} the double and its call log.
 */
function fakeClient({ failAdd = null, failRemove = null } = {}) {
  const calls = [];
  let counter = 0;
  return {
    calls,
    client: {
      async addReaction(messageId, emojiType) {
        calls.push(`add:${emojiType}`);
        if (failAdd) throw failAdd;
        counter += 1;
        return `rx_${counter}`;
      },
      async removeReaction(messageId, reactionId) {
        calls.push(`remove:${reactionId}`);
        if (failRemove) throw failRemove;
      },
    },
  };
}

/** Build a TaskReactions over a fake client. */
function makeReactions(overrides = {}, clientOptions = {}) {
  const { calls, client } = fakeClient(clientOptions);
  const warnings = [];
  const reactions = new TaskReactions({
    config: fakeConfig({ enabled: true, typing: "Typing", done: "DONE", failed: "PETRIFIED", ...overrides }),
    client: () => client,
    log: () => {},
    warn: (message) => warnings.push(message),
  });
  return { reactions, calls, warnings };
}

test("an unusable emoji_type falls back to the default instead of failing every call", () => {
  // A blank or whitespace value would be rejected by Feishu with 231001 on
  // every single turn, so the shape is checked before it is ever sent.
  assert.equal(normalizeEmojiType("DONE", "DONE"), "DONE");
  assert.equal(normalizeEmojiType("  CheckMark  ", "DONE"), "CheckMark");
  assert.equal(normalizeEmojiType("", "Typing"), "Typing");
  assert.equal(normalizeEmojiType(undefined, "Typing"), "Typing");
  assert.equal(normalizeEmojiType("not an emoji", "Typing"), "Typing");
  assert.equal(normalizeEmojiType(42, "Typing"), "Typing");
});

test("only a delivered result earns the done mark; every other ending is a failure", () => {
  assert.equal(terminalMarkFor("completed"), "done");
  // A partial answer is a finished task: the agent looked and reported what it
  // found. Marking it as a failure would teach users to ignore the mark.
  assert.equal(terminalMarkFor("partial"), "done");
  assert.equal(terminalMarkFor("failed"), "failed");
  // A user stop is still "no answer", so the three-mark vocabulary holds.
  assert.equal(terminalMarkFor("stopped"), "failed");
  // A rejected message never ran, so nothing is claimed about it at all.
  assert.equal(terminalMarkFor("queued"), "clear");
});

test("a message that never ran only loses its progress mark", async () => {
  const { reactions, calls } = makeReactions();
  await reactions.start("om_queued");
  const cleared = await reactions.finish("om_queued", "clear");
  assert.deepEqual(cleared, { applied: false, emojiType: "", reason: "not-run" });
  // Claiming a failure here would report an execution that never happened.
  assert.deepEqual(calls, ["add:Typing", "remove:rx_1"]);
  assert.equal(reactions.placed.size, 0);
});

test("the progress mark swaps for the terminal one, removing before adding", async () => {
  const { reactions, calls } = makeReactions();
  const started = await reactions.start("om_1");
  assert.deepEqual(started, { applied: true, emojiType: "Typing" });
  assert.deepEqual(calls, ["add:Typing"]);

  const finished = await reactions.finish("om_1", "done");
  assert.deepEqual(finished, { applied: true, emojiType: "DONE" });
  // Order matters: Feishu refuses a duplicate emoji, and a remove after the
  // add would delete the record that was just created.
  assert.deepEqual(calls, ["add:Typing", "remove:rx_1", "add:DONE"]);
});

test("a failed turn ends on the failure mark", async () => {
  const { reactions, calls } = makeReactions();
  await reactions.start("om_2");
  const finished = await reactions.finish("om_2", "failed");
  assert.deepEqual(finished, { applied: true, emojiType: "PETRIFIED" });
  assert.deepEqual(calls, ["add:Typing", "remove:rx_1", "add:PETRIFIED"]);
});

test("clearing drops the mark without claiming an outcome", async () => {
  const { reactions, calls } = makeReactions();
  await reactions.start("om_3");
  assert.equal(await reactions.clear("om_3"), true);
  assert.deepEqual(calls, ["add:Typing", "remove:rx_1"]);
  // Nothing is tracked afterwards, so a late finish cannot act on stale state.
  assert.equal(reactions.placed.size, 0);
  assert.equal(await reactions.clear("om_3"), false);
});

test("a disabled feature never calls the API", async () => {
  const { reactions, calls } = makeReactions({ enabled: false });
  assert.deepEqual(await reactions.start("om_4"), { applied: false, emojiType: "", reason: "disabled" });
  assert.deepEqual(await reactions.finish("om_4", "done"), { applied: false, emojiType: "", reason: "disabled" });
  assert.deepEqual(calls, []);
});

test("a failing add is absorbed: no throw, nothing tracked, no terminal lie", async () => {
  const error = new Error("reaction type is invalid (code=231001)");
  const { reactions, calls } = makeReactions({}, { failAdd: error });
  const started = await reactions.start("om_5");
  assert.equal(started.applied, false);
  assert.equal(started.reason, "add-failed");
  assert.equal(reactions.placed.size, 0);
  // The follow-up finish must not remove a reaction that was never added.
  const finished = await reactions.finish("om_5", "done");
  assert.equal(finished.applied, false);
  assert.deepEqual(calls, ["add:Typing", "add:DONE"]);
});

test("a failing remove only warns, and the terminal mark still lands", async () => {
  const { reactions, calls, warnings } = makeReactions({}, { failRemove: new Error("message not found (code=231003)") });
  await reactions.start("om_6");
  const finished = await reactions.finish("om_6", "done");
  // The stale typing mark is cosmetic; withholding the outcome would be worse.
  assert.deepEqual(finished, { applied: true, emojiType: "DONE" });
  assert.deepEqual(calls, ["add:Typing", "remove:rx_1", "add:DONE"]);
  assert.equal(warnings.length, 1);
});

test("starting twice on one message adds exactly one reaction", async () => {
  const { reactions, calls } = makeReactions();
  const [first, second] = await Promise.all([reactions.start("om_7"), reactions.start("om_7")]);
  assert.equal(first.applied, true);
  assert.deepEqual(second, { applied: false, emojiType: "", reason: "already-placed" });
  assert.deepEqual(calls, ["add:Typing"]);
});

test("a finish that races an in-flight start still lands in the right order", async () => {
  // The marks are placed fire-and-forget, so a very short turn can finish
  // before the progress mark has actually been added. Without per-message
  // ordering the terminal mark would be added and then overwritten.
  const { calls, client } = fakeClient();
  const slow = {
    async addReaction(messageId, emojiType) {
      // Resolve after a macrotask so the finish call is queued while this runs.
      await new Promise((resolve) => setTimeout(resolve, 5));
      return client.addReaction(messageId, emojiType);
    },
    removeReaction: (messageId, reactionId) => client.removeReaction(messageId, reactionId),
  };
  const reactions = new TaskReactions({
    config: fakeConfig({ enabled: true, typing: "Typing", done: "DONE", failed: "PETRIFIED" }),
    client: () => slow,
    log: () => {},
    warn: () => {},
  });
  const starting = reactions.start("om_8");
  const finishing = reactions.finish("om_8", "done");
  await Promise.all([starting, finishing]);
  assert.deepEqual(calls, ["add:Typing", "remove:rx_1", "add:DONE"]);
  // The message ends up carrying the terminal mark, not the progress one.
  assert.equal(reactions.placed.get("om_8")?.emojiType, "DONE");
});

test("without a connected client the marks are skipped instead of throwing", async () => {
  const reactions = new TaskReactions({
    config: fakeConfig({ enabled: true, typing: "Typing", done: "DONE", failed: "PETRIFIED" }),
    client: () => null,
    log: () => {},
    warn: () => {},
  });
  const started = await reactions.start("om_9");
  assert.equal(started.applied, false);
  assert.equal(started.reason, "add-failed");
  // A disconnected bridge simply has no marks; nothing is retried later.
  assert.equal(reactions.placed.size, 0);
});

/**
 * Build a manager with a registry and a fake Feishu client, so the turn
 * lifecycle can be exercised end to end.
 *
 * @returns {Promise<{ manager: object, calls: string[], cleanup: () => Promise<void> }>} fixture.
 */
async function makeManager() {
  const directory = await mkdtemp(join(tmpdir(), "feishu-agent-reaction-"));
  const registry = new SessionRegistry({ directory });
  await registry.load();
  const { calls, client } = fakeClient();
  const manager = new ConversationManager({
    ctx: { get: () => undefined, on: () => () => {}, agents: {} },
    config: {
      session: fakeConfig({}),
      card: fakeConfig({}),
      reaction: fakeConfig({ enabled: true, typing: "Typing", done: "DONE", failed: "PETRIFIED" }),
    },
    registry,
    storeDir: directory,
    log: () => {},
    warn: () => {},
  });
  manager.attachFeishu(client);
  return {
    manager,
    calls,
    cleanup: async () => {
      await registry.flush();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

/**
 * A turn record built on the real TurnView, so the card render path used by
 * `finishTurn` is the production one and the status it reports is genuine.
 *
 * @param {{ messageId?: string, status?: string }} [options] - turn facts.
 * @returns {object} turn record.
 */
function fakeTurn({ messageId = "om_turn", status = "running" } = {}) {
  const writes = [];
  const view = new TurnView({ sessionId: "session-1", requestText: "查一下订单" });
  view.status = status;
  return {
    writes,
    messageId,
    sessionId: "session-1",
    chatId: "oc_1",
    threadId: "",
    view,
    template: resolveTemplate(fakeConfig({ template: "ticket" }), () => {}, () => ""),
    cardConfig: fakeConfig({}),
    cardId: "card_1",
    cardMessageId: "om_card",
    controller: { finish: async (card) => writes.push(card) },
  };
}
/** Wait for one message's reaction chain plus its continuations to settle. */
async function settle(manager, messageId) {
  for (let i = 0; i < 5; i += 1) {
    const chain = manager.reactions.chains.get(messageId);
    if (chain) await chain;
    await new Promise((resolve) => setImmediate(resolve));
  }
}

test("the finished turn marks its own message with the status the card shows", async () => {
  const { manager, calls, cleanup } = await makeManager();
  try {
    const turn = fakeTurn({ status: "completed" });
    await manager.reactions.start(turn.messageId);
    manager.finishTurn(turn);
    await settle(manager, turn.messageId);
    assert.deepEqual(calls, ["add:Typing", "remove:rx_1", "add:DONE"]);
  } finally {
    await cleanup();
  }
});

test("a failed turn is marked petrified on its message", async () => {
  const { manager, calls, cleanup } = await makeManager();
  try {
    const turn = fakeTurn({ messageId: "om_fail", status: "failed" });
    await manager.reactions.start(turn.messageId);
    manager.finishTurn(turn);
    await settle(manager, turn.messageId);
    assert.deepEqual(calls, ["add:Typing", "remove:rx_1", "add:PETRIFIED"]);
  } finally {
    await cleanup();
  }
});

test("a superseded turn drops its mark without claiming an outcome", async () => {
  const { manager, calls, cleanup } = await makeManager();
  try {
    const turn = fakeTurn({ messageId: "om_super" });
    await manager.reactions.start(turn.messageId);
    manager.turns.set(turn.sessionId, turn);
    manager.supersedeTurn(turn.sessionId);
    await settle(manager, turn.messageId);
    // The work now belongs to the newer card, so a done/failed here would lie.
    assert.deepEqual(calls, ["add:Typing", "remove:rx_1"]);
    assert.equal(manager.turns.has(turn.sessionId), false);
  } finally {
    await cleanup();
  }
});
