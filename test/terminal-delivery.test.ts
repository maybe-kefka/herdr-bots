import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { infrastructureKind } from "@herdr-bots/board/store/task-delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import {
  cleanupTerminalDeliveries, inspectTerminal, readTerminalDelivery, runTerminalSend, submitTerminalDelivery,
} from "@herdr-bots/hc/delivery";
import { createBoardItem, readBoardItem, saveBoardAnswers, writeBoardItem } from "@herdr-bots/board/store";
import { installFakeHc } from "./support/fake-hc.mjs";

const ok = (value: unknown) => ({ status: 0, stdout: JSON.stringify(value), stderr: "" });
const terminal = (status = "idle", extra = {}) => ok({ address: "t42", state: "live", status: { state: status }, ...extra });

test("inspection pins local addresses, distinguishes offline from failed probes and accepts done", () => {
  const probe = (output: ReturnType<typeof ok>) => inspectTerminal("alias", { infrastructureKind, execute: () => output });
  const done = probe(terminal("done"));
  assert.equal(done.status, "ready");
  assert.equal(done.target, "t42");
  assert.equal(probe(terminal("working")).status, "working");
  assert.equal(inspectTerminal("remote/t1", { execute: () => assert.fail("remote probe") }).status, "fatal");
  for (const [output, reason] of [
    [terminal("idle", { address: "other/t42" }), "invalid_target"],
    [terminal("idle", { state: "finished" }), "exited"],
    [terminal("blocked"), "blocked"], [terminal("error"), "blocked"],
    [terminal("idle", { labels: { kind: "board" } }), "infrastructure"],
    [terminal("idle", { kind: "board", labels: {} }), "infrastructure"],
    [terminal("idle", { kind: "agent", labels: { kind: "board" } }), "infrastructure"],
    [{ ...terminal(), status: 1 }, "probe_failed"],
    [{ ...ok(null), stdout: "bad response" }, "probe_failed"],
    [{ ...ok({}), status: 1, stderr: "server not found" }, "probe_failed"],
    [{ ...ok({}), status: 3, stderr: 'warning\n{"error":{"kind":"not_found"}}' }, "missing"],
    [ok({ error: { data: { kind: "not_found" } } }), "missing"],
    [ok({ error: { data: { kind: "future_error" } } }), "probe_failed"],
  ] as const) {
    const result = probe(output);
    assert.equal(result.status, "fatal");
    assert.equal(result.reason, reason);
  }
});

test("only the Board adapter rejects infrastructure labels when a working target becomes ready", async () => {
  const request = { target: "alias", message: "hello", deadline: 1000 };
  const options = () => {
    let now = 0;
    return {
      now: () => now,
      sleep: async (ms: number) => { now += ms; },
      execute(args: string[]) {
        if (args[0] === "send") return ok({ turn: 3 });
        return args[1] === "alias" ? terminal("working") : terminal("idle", { kind: "board" });
      },
    };
  };
  assert.equal((await runTerminalSend(request, options())).status, "delivered");
  assert.deepEqual(await runTerminalSend(request, { ...options(), infrastructureKind }), {
    status: "fatal", target: "t42", reason: "infrastructure", error: "Cannot deliver to board terminal t42",
  });
});

test("only working and explicit status mismatch recheck the pinned terminal within the deadline", async () => {
  let now = 0;
  const calls: string[][] = [];
  const mismatch = { ...ok({}), status: 10, stderr: '{"error":{"data":{"kind":"status_mismatch"}}}' };
  const results = [terminal("working"), terminal("done"), mismatch, terminal(), ok({ started: null })];
  const clock = { now: () => now, sleep: async (delay: number) => { now += delay; } };
  const request = { target: "alias", message: "- answer", deadline: 5000 };
  const sent = await runTerminalSend(request, { ...clock, execute(args) {
    calls.push(args);
    return results.shift() ?? assert.fail("unexpected retry");
  } });
  assert.equal(sent.status, "delivered");
  assert.deepEqual(calls, [
    ["get", "alias", "--json"], ["get", "t42", "--json"], ["send", "--json", "t42", "--", "- answer"],
    ["get", "t42", "--json"], ["send", "--json", "t42", "--", "- answer"],
  ]);
  assert.ok(now > 0);
  const busy = await runTerminalSend(request, { ...clock, execute: () => terminal("working") });
  assert.equal(busy.status, "retryable");
  assert.equal(now, 5000);
  for (const [output, status] of [
    [{ ...ok({}), stdout: "" }, "unknown"],
    [{ ...ok({}), status: null, error: new Error("timeout") }, "unknown"],
    [{ ...ok({}), status: 1, stderr: "lost connection" }, "unknown"],
    [ok({ error: { kind: "invalid_params" } }), "fatal"],
    [ok({ error: { kind: "future_error" } }), "fatal"],
  ] as const) {
    now = 0;
    let sends = 0;
    const result = await runTerminalSend(request, { ...clock, execute(args) {
      if (args[0] === "get") return terminal();
      sends++;
      return output;
    } });
    assert.equal(result.status, status);
    assert.equal(sends, 1);
  }
});

test("a single detached holder waits through a draft and keeps a private receipt for concurrent callers", async t => {
  const home = mkdtempSync(join(tmpdir(), "delivery-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  const draftFile = join(home, "draft");
  writeFileSync(draftFile, "typing");
  fake.update(state => state.terminals.push({ address: "t42", state: "live", status: "idle", draftFile }));
  const request = { home, entry: runtimeEntries().botsEntry, target: "t42", message: "hello", env: fake.env(), waitMs: 100 };
  const queued = submitTerminalDelivery(request);
  assert.equal(queued.status, "queued");
  assert.ok(queued.id);
  const again = submitTerminalDelivery({ ...request, id: queued.id });
  assert.equal(again.status, "queued");
  rmSync(draftFile);
  const settled = async (id: string) => {
    for (let i = 0; i < 200; i++) {
      const result = readTerminalDelivery(home, id);
      if (result.status !== "queued") return result.status;
      await delay(25);
    }
    assert.fail("delivery did not settle");
  };
  assert.equal(await settled(queued.id), "delivered");
  const receipt = join(home, ".herdr-bots", "runtime", "deliveries", queued.id, "receipt.json");
  if (process.platform !== "win32") assert.equal(statSync(receipt).mode & 0o777, 0o600);
  rmSync(receipt);
  assert.equal(await settled(queued.id), "unknown");
  assert.equal(submitTerminalDelivery({ ...request, id: queued.id }).status, "unknown");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send").length, 1);
  writeFileSync(draftFile, "typing");
  const expired = submitTerminalDelivery({ ...request, timeoutMs: 800 });
  assert.equal(await settled(expired.id), "unknown");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send").length, 2);
});

test("the internal delivery holder rejects Board labels before sending", t => {
  const home = mkdtempSync(join(tmpdir(), "delivery-infrastructure-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  fake.update(state => state.terminals.push({
    address: "t42", state: "live", status: "idle", kind: "agent", labels: { kind: "board" },
  }));
  const result = submitTerminalDelivery({
    home, entry: runtimeEntries().boardEntry, target: "t42", message: "private", env: fake.env(), waitMs: 3000,
  });
  assert.equal(result.status, "fatal");
  assert.equal(result.reason, "infrastructure");
  assert.equal(fake.logs().some(entry => entry.cmd === "send"), false);
});

test("a holder can guard the target without a confirmation callback", t => {
  const home = mkdtempSync(join(tmpdir(), "guarded-delivery-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  fake.update(state => state.terminals.push({ address: "t42", state: "live", status: "idle" }));
  const entry = join(home, "holder.mjs");
  const module = new URL(import.meta.resolve("@herdr-bots/hc/delivery"));
  writeFileSync(entry, `
    import { runTerminalDeliveryHolder } from ${JSON.stringify(module.href)};
    const [, , , home, id] = process.argv;
    await runTerminalDeliveryHolder({ home, id, canSend: (target, context) => target === context.owner });
  `);
  const result = submitTerminalDelivery({
    home, entry, target: "t42", message: "stale", env: fake.env(), context: { owner: "t43" }, waitMs: 2000,
  });
  assert.equal(result.status, "fatal");
  assert.equal(result.reason, "invalid_target");
  assert.deepEqual(fake.logs().map(entry => entry.cmd), ["get"]);
});

test("malformed task contexts cannot send or confirm an Ask or collaboration", t => {
  const home = mkdtempSync(join(tmpdir(), "task-context-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  const target = "t42";
  fake.update(state => state.terminals.push({ address: target, state: "live", status: "idle" }));
  const entry = join(home, "holder.mjs");
  const store = new URL(import.meta.resolve("@herdr-bots/board/store"));
  writeFileSync(entry, `
    import { runDeliveryHolder } from ${JSON.stringify(store.href)};
    const [, , , home, id] = process.argv;
    await runDeliveryHolder(home, id, () => "collaboration");
  `);
  const item = createBoardItem({ home, title: "Waiting", replyTo: target });
  const answered = saveBoardAnswers(home, item.id, {});
  const pending = writeBoardItem(home, {
    ...answered, delivery: { ...answered.delivery, id: "waiting", status: "delivering" },
  });
  const request = { home, entry, target, env: fake.env(), message: "Invalid task", waitMs: 3000 };
  const results = [
    submitTerminalDelivery({ ...request, id: "waiting", context: { ownerTaskId: null, askId: item.id } }),
    submitTerminalDelivery({ ...request, context: { kind: "collab", eventId: "ev-1", ownerEpoch: 1, target } }),
    submitTerminalDelivery({ ...request, context: { ownerTaskId: 42 } }),
    submitTerminalDelivery({ ...request, context: { ownerTaskId: "../invalid", eventId: "ev-1", ownerEpoch: 1, target } }),
  ];
  assert.deepEqual(readBoardItem(home, item.id), pending);
  for (const result of results) {
    assert.equal(result.status, "fatal");
    assert.equal(result.reason, "invalid_target");
    assert.equal(result.confirmation, undefined);
  }
  assert.equal(fake.logs().filter(log => log.cmd === "send").length, 0);
});

test("a lost pre-send receipt stays retryable and expired deliveries are collected", t => {
  const home = mkdtempSync(join(tmpdir(), "pre-send-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  const outcome = submitTerminalDelivery({
    home, entry: runtimeEntries().botsEntry, target: "t42", env: fake.env(), message: "unsent", timeoutMs: 0, waitMs: 2000,
  });
  assert.equal(outcome.status, "retryable");
  assert.equal(fake.logs().length, 0);
  const dir = join(home, ".herdr-bots", "runtime", "deliveries", outcome.id);
  rmSync(join(dir, "receipt.json"));
  assert.equal(readTerminalDelivery(home, outcome.id).status, "retryable");
  cleanupTerminalDeliveries(home, Date.now() + 2 * 86_400_000);
  assert.equal(existsSync(dir), false);
});

test("expiry while recording the intent leaves the delivery unsent", async () => {
  let now = 0;
  const result = await runTerminalSend({ target: "t42", message: "late", deadline: 100 }, {
    now: () => now,
    execute(args) {
      assert.equal(args[0], "get");
      return terminal();
    },
    onSending() { now = 101; },
  });
  assert.equal(result.status, "retryable");
});
