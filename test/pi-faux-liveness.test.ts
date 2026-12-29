import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { confirmedCollab } from "./support/collab.ts";
import { createFauxFixture, hasHc, waitFor } from "./support/pi-faux-harness.mjs";

function captureTerminal(fx: ReturnType<typeof createFauxFixture>, label: string, labels: Record<string, string>) {
  const output = join(fx.root, `${label}.out`);
  const script = `
    const fs = require("node:fs");
    const output = ${JSON.stringify(output)};
    const status = state => process.stdout.write("\\x1b]7501;state=" + state + ":app=fixture\\x07");
    status("idle");
    process.stdin.on("data", data => {
      // Acknowledge the turn so hc send can return before the board writes its label.
      status("working");
      fs.appendFileSync(output, data.toString());
      status("idle");
    });
    process.stdin.resume();
  `;
  const terminal = fx.runRawTerminal(process.execPath, ["-e", script], {
    name: `${fx.prefix}-${label}`,
    labels,
  });
  return { ...terminal, output };
}

function readOutput(path: string): string {
  try { return readFileSync(path, "utf8"); } catch { return ""; }
}

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

async function startBoard(fx: ReturnType<typeof createFauxFixture>, overrides: Record<string, unknown> = {}) {
  const controller = createBoardServer({
    home: fx.workspace,
    host: "127.0.0.1",
    port: 0,
    hcEnabled: true,
    env: fx.baseEnv,
    livenessIdleDebounceMs: 240,
    livenessCheckIntervalMs: 30,
    pollIntervalMs: 5000,
    deliveryIntervalMs: 5000,
    ...overrides,
  });
  await controller.start();
  return controller;
}

async function stopBoard(controller: BoardServerController | null): Promise<void> {
  if (!controller) return;
  await controller.stop().catch(() => undefined);
}

test("faux liveness revives a transcript-only child with one nudge and receives its reply without STALLED", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  let board: BoardServerController | null = null;
  try {
    fx.initBot("worker");
    const scope = `${fx.prefix}-nudge`;
    const parent = captureTerminal(fx, "parent", { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` });
    const scenario = fx.scenarioForBot("worker", {
      responses: [
        { plain: "first pass without reply" },
        { actions: [{ bots: ["reply", "--result", "recovered after nudge", "--json"] }] },
      ],
    });
    board = await startBoard(fx);
    const receipt = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "implement ticket", scope, name: `${fx.prefix}-worker`,
    });
    await waitFor(() => fx.readLog(scenario.logFile).some(entry => entry.event === "turnComplete"),
      "first faux turn completes", 20000);
    await waitFor(() => fx.readLog(scenario.logFile)
      .filter(entry => entry.event === "received" && /\[HARNESS_NUDGE\]/.test(entry.message)).length === 1,
    "faux child receives nudge", 20000);
    await waitFor(() => fx.hcGet(receipt.target)?.labels?.["bots.nudged_seq"] === "1", "nudged label", 10000);
    await waitFor(() => {
      const child = fx.hcGet(receipt.target);
      const parentDetail = fx.hcGet(parent.address);
      return child?.labels?.["bots.progress_seq"] === "1"
        && child?.labels?.["bots.state"] === "replied"
        && parentDetail?.labels?.["bots.inbox_seq"] === "1"
        && readOutput(parent.output).includes("[RESULT]");
    }, "reply reaches parent through board nudge", 25000);
    await waitFor(() => fx.readLog(scenario.logFile)
      .some(entry => entry.event === "botsAction" && entry.args?.[0] === "reply" && entry.status === 0),
    "reply action succeeds", 15000);

    await new Promise(resolvePromise => setTimeout(resolvePromise, 750));
    const log = fx.readLog(scenario.logFile);
    const received = log.filter(entry => entry.event === "received").map(entry => entry.message);
    assert.equal(received.filter(message => message.includes("[HARNESS_NUDGE]")).length, 1);
    assert.equal(received.some(message => message.includes("[STALLED]")), false);
    const child = fx.hcGet(receipt.target);
    assert.equal(child?.labels?.["bots.nudged_seq"], "1");
    assert.equal(child?.labels?.["bots.stalled_seq"], undefined);
    const parentOut = readOutput(parent.output);
    assert.match(parentOut, /\[RESULT\] scope=.* \| recovered after nudge/);
    assert.equal(parentOut.includes("[STALLED]"), false);
    assert.equal(parentOut.includes("[HARNESS_NUDGE]"), false);
  } finally {
    await stopBoard(board);
    fx.cleanup();
  }
});

test("faux liveness reports one STALLED to the owner when the child stays silent after nudge", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  let board: BoardServerController | null = null;
  try {
    fx.initBot("worker");
    const scope = `${fx.prefix}-stall`;
    const parent = captureTerminal(fx, "parent", { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` });
    const scenario = fx.scenarioForBot("worker", {
      responses: [
        { plain: "first pass without reply" },
        { plain: "still ignoring the reminder" },
      ],
    });
    board = await startBoard(fx);
    const receipt = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "stay silent", scope, name: `${fx.prefix}-worker`,
    });
    const expected = `[STALLED] scope=${scope} target=${receipt.target} | 子代理在提醒后仍未回报，当前处于 idle，请检查 hc read ${receipt.target} 或用 bots send 介入。`;
    await waitFor(() => readOutput(parent.output).includes("[STALLED]"), "stalled notice reaches parent", 30000);
    await waitFor(() => fx.hcGet(receipt.target)?.labels?.["bots.stalled_seq"] === "1", "stalled label", 10000);
    const child = fx.hcGet(receipt.target);
    assert.equal(child?.labels?.["bots.nudged_seq"], "1");
    assert.equal(child?.labels?.["bots.stalled_seq"], "1");
    assert.equal(readOutput(parent.output).includes(expected), true, readOutput(parent.output));
    await new Promise(resolvePromise => setTimeout(resolvePromise, 900));
    const parentOut = readOutput(parent.output);
    assert.equal(countOccurrences(parentOut, "[STALLED]"), 1);
    assert.equal(parentOut.includes("[HARNESS_NUDGE]"), false);
    const received = fx.readLog(scenario.logFile).filter(entry => entry.event === "received").map(entry => entry.message);
    assert.equal(received.filter(message => message.includes("[HARNESS_NUDGE]")).length, 1);
  } finally {
    await stopBoard(board);
    fx.cleanup();
  }
});

test("faux liveness reports CRASHED immediately when a child exits after receiving its task", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  let board: BoardServerController | null = null;
  try {
    fx.initBot("worker");
    const scope = `${fx.prefix}-crash`;
    const parent = captureTerminal(fx, "parent", { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` });
    fx.scenarioForBot("worker", {
      responses: [{ actions: [{ exit: 1 }] }],
    });
    board = await startBoard(fx, { livenessIdleDebounceMs: 15000 });
    const receipt = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "exit before reporting", scope, name: `${fx.prefix}-worker`,
    });
    const expected = `[CRASHED] scope=${scope} target=${receipt.target} exit=1 | 子代理在回报前已退出/异常，请检查并处理。`;
    await waitFor(() => readOutput(parent.output).includes("[CRASHED]"), "crashed notice reaches parent", 15000);
    await waitFor(() => fx.hcGet(receipt.target)?.labels?.["bots.stalled_seq"] === "1", "stalled label", 5000);
    const child = fx.hcGet(receipt.target);
    assert.equal(child?.state, "finished");
    assert.equal(child?.exit_code, 1);
    assert.equal(child?.labels?.["bots.nudged_seq"], undefined);
    assert.equal(child?.labels?.["bots.stalled_seq"], "1");
    const parentOut = readOutput(parent.output);
    assert.equal(parentOut.includes(expected), true, parentOut);
    assert.equal(parentOut.includes("[HARNESS_NUDGE]"), false);
    await new Promise(resolvePromise => setTimeout(resolvePromise, 600));
    assert.equal(countOccurrences(readOutput(parent.output), "[CRASHED]"), 1);
  } finally {
    await stopBoard(board);
    fx.cleanup();
  }
});

test("launching with --no-board disables centralized monitoring while reply and close stay usable", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    const scope = `${fx.prefix}-noboard`;
    const parent = captureTerminal(fx, "parent", { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` });
    const scenario = fx.scenarioForBot("worker", {
      responses: [{ plain: "done without replying yet" }],
    });
    const receipt = fx.launchAsync({
      botRef: "worker", sender: parent.address, task: "no board task", scope, name: `${fx.prefix}-worker`,
    });
    await waitFor(() => fx.readLog(scenario.logFile).some(entry => entry.event === "turnComplete"),
      "faux turn completes without board", 20000);
    await new Promise(resolvePromise => setTimeout(resolvePromise, 700));
    const child = fx.hcGet(receipt.target);
    assert.equal(child?.labels?.["bots.nudged_seq"], undefined);
    assert.equal(child?.labels?.["bots.stalled_seq"], undefined);
    assert.equal(fx.readLog(scenario.logFile).some(entry => entry.event === "received"
      && entry.message.includes("[HARNESS_NUDGE]")), false);
    assert.equal(existsSync(join(fx.workspace, ".herdr-bots", "runtime", "board", "server.json")), false);
    const reply = fx.command(["reply", "--result", "manual reply without board", "--json"], { sender: receipt.target });
    assert.equal(confirmedCollab(fx.workspace, reply).receipt.to, parent.address);
    await waitFor(() => readOutput(parent.output).includes("[RESULT] scope=" + scope + " | manual reply without board"),
      "manual reply delivered without board", 10000);
    const closed = fx.command(["close", receipt.target, "--json"], { sender: parent.address });
    assert.equal(closed.status, 0, closed.stderr || closed.stdout);
    await waitFor(() => fx.hcGet(receipt.target) === null, "no-board child cleanup", 10000);
  } finally {
    fx.cleanup();
  }
});
