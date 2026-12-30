import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { records } from "./support/board-server.ts";
import { confirmedCollab } from "./support/collab.ts";
import { createFauxFixture, hasHc, waitFor } from "./support/pi-faux-harness.mjs";

test("pure faux sessions enforce their own ro and rw tool permissions", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    const parent = fx.createIdleTerminal({ labels: { kind: "agent" } });
    for (const mode of ["ro", "rw"]) {
      const botRef = `worker-${mode}`;
      fx.initBot(botRef, { mode });
      const tools = join(fx.workspace, ".herdr-bots", "bots", botRef, "tools");
      mkdirSync(tools, { recursive: true });
      for (const [name, access] of [["inspect", "ro"], ["edit", "rw"]]) {
        writeFileSync(join(tools, `${name}.mjs`), `export default {
          name: "${name}", description: "${name} fixture", mode: "${access}",
          inputSchema: { type: "object" }, run: () => "${name}ed"
        };`);
      }
      const { logFile } = fx.scenarioForBot(botRef, {
        responses: [{ actions: [
          { bots: ["tools", "ls", "--json"] },
          { bots: ["tools", "run", "inspect", "--json"] },
          { bots: { args: ["tools", "run", "edit", "--json"], allowFailure: mode === "ro" } },
        ] }],
      });
      const name = `${fx.prefix}-${mode}`;
      fx.launchAsync({ botRef, sender: parent.address, task: "check tools", scope: name, name });
      await waitFor(() => fx.readLog(logFile).some(entry => entry.event === "turnComplete"), `${mode} tools`);
      const [list, inspect, edit] = fx.readLog(logFile).filter(entry => entry.event === "botsAction");
      assert.equal(list.status, 0, list.stderr);
      const names = records(JSON.parse(list.stdout)).map(tool => tool.name);
      assert.ok(names.includes("inspect"));
      assert.equal(names.includes("edit"), mode === "rw");
      assert.equal(inspect.status, 0, inspect.stderr);
      assert.equal(JSON.parse(inspect.stdout).data, "inspected");
      if (mode === "ro") {
        assert.equal(edit.status, 1);
        assert.match(JSON.parse(edit.stdout).error, /blocked in ro mode/);
      } else {
        assert.equal(edit.status, 0, edit.stderr);
        assert.equal(JSON.parse(edit.stdout).data, "edited");
      }
    }
  } finally {
    fx.cleanup();
  }
});

test("faux A9.1 standard delegation replies with a file, auto-removes watcher and closes child", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    const scenario = fx.scenarioForBot("worker", {
      responses: [{
        actions: [
          { writeFile: { path: "evidence.md", content: "faux evidence" } },
          { bots: ["reply", "--result", "faux standard done", "--file", "evidence.md", "--json"] },
        ],
      }],
    });
    const parent = fx.createIdleTerminal({ labels: { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` } });
    const scope = `${fx.prefix}-std`;
    const name = `${fx.prefix}-worker`;
    const receipt = fx.launchAsync({ botRef: "worker", sender: parent.address, task: "standard task", scope, name });
    await waitFor(() => fx.hcGet(receipt.watcher) === null, "pure-delivery watcher auto-remove");
    await waitFor(() => {
      const parentDetail = fx.hcGet(parent.address);
      const child = fx.hcGet(receipt.target);
      return parentDetail?.labels?.["bots.inbox_seq"] === "1"
        && child?.labels?.["bots.inbox_seq"] === "1"
        && child?.labels?.["bots.progress_seq"] === "1"
        && child?.labels?.["bots.state"] === "replied";
    }, "reply labels");
    const log = await waitFor(() => {
      const entries = fx.readLog(scenario.logFile);
      return entries.some(entry => entry.event === "botsAction" && entry.args?.[0] === "reply") ? entries : null;
    }, "standard reply action log");
    const replyAction = log.find(entry => entry.event === "botsAction" && entry.args?.[0] === "reply");
    assert.equal(replyAction?.status, 0, JSON.stringify(log));
    const screen = fx.hcRead(parent.address);
    assert.match(screen, /\[RESULT\]/);
    assert.match(screen, /faux standard done/);
    assert.match(screen, /evidence\.md/);
    const closed = fx.command(["close", name, "--json"], { sender: parent.address });
    assert.equal(closed.status, 0, closed.stderr || closed.stdout);
    const results = JSON.parse(closed.stdout);
    assert.equal(results.length, 1);
    assert.equal(results[0].ok, true);
    await waitFor(() => fx.hcGet(receipt.target) === null, "child terminal removal");
  } finally {
    fx.cleanup();
  }
});


test("faux A9.2 follow-up rework increments child inbox_seq and replies twice", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    const scenario = fx.scenarioForBot("worker", {
      responses: [
        { actions: [{ bots: ["reply", "--result", "first pass", "--json"] }] },
        { actions: [{ bots: ["reply", "--result", "rework done", "--json"] }] },
      ],
    });
    const parent = fx.createIdleTerminal({ labels: { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` } });
    const scope = `${fx.prefix}-follow`;
    const name = `${fx.prefix}-worker`;
    const receipt = fx.launchAsync({ botRef: "worker", sender: parent.address, task: "follow-up task", scope, name });
    await waitFor(() => {
      const p = fx.hcGet(parent.address);
      const c = fx.hcGet(receipt.target);
      return p?.labels?.["bots.inbox_seq"] === "1" && c?.labels?.["bots.progress_seq"] === "1" && c?.labels?.["bots.state"] === "replied";
    }, "first reply labels");

    const send = fx.command(["send", scope, "please rework", "--json"], { sender: parent.address });
    const { receipt: sendReceipt, targetInboxSeq, progressSeq } = confirmedCollab(fx.workspace, send);
    assert.equal(sendReceipt.to, receipt.target);
    assert.equal(targetInboxSeq, 2);
    assert.equal(progressSeq, 1);
    assert.equal(fx.hcGet(parent.address)?.labels?.["bots.state"], "sent");

    await waitFor(() => {
      const p = fx.hcGet(parent.address);
      const c = fx.hcGet(receipt.target);
      return p?.labels?.["bots.inbox_seq"] === "2" && c?.labels?.["bots.progress_seq"] === "2" && c?.labels?.["bots.state"] === "replied";
    }, "second reply labels");
    await waitFor(() => fx.readLog(scenario.logFile).filter(entry => entry.event === "botsAction").length === 2, "two reply actions");
    const actions = fx.readLog(scenario.logFile).filter(entry => entry.event === "botsAction");
    assert.equal(actions.length, 2);
    assert.ok(actions.every(entry => entry.status === 0), JSON.stringify(actions));
    const screen = fx.hcRead(parent.address);
    assert.match(screen, /first pass/);
    assert.match(screen, /rework done/);

    const closed = fx.command(["close", receipt.target, "--json"], { sender: parent.address });
    assert.equal(closed.status, 0, closed.stderr || closed.stdout);
    assert.equal(JSON.parse(closed.stdout)[0].ok, true);
    await waitFor(() => fx.hcGet(receipt.target) === null, "follow-up child removal");
  } finally {
    fx.cleanup();
  }
});

test("faux A9.3 pipeline roles hand off across a nested tree and close --tree reclaims it", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    fx.createTeam("pipe", {
      leader: { spawn: ["a"] },
      a: { spawn: ["b"] },
      b: { spawn: ["c"] },
      c: { spawn: [] },
    });
    const runId = randomUUID();
    const parent = fx.createIdleTerminal({
      labels: { kind: "agent", role: "leader", team: "pipe", run: runId, scope: `${fx.prefix}-parent` },
    });
    const nameA = `${fx.prefix}-a`;
    const nameB = `${fx.prefix}-b`;
    const nameC = `${fx.prefix}-c`;
    const logC = fx.scenarioForRole("c", {
      responses: [
        { actions: [{ writeFile: { path: "c.ready", content: "ready" } }] },
        { actions: [{ bots: ["reply", "--result", "final from C", "--json"] }] },
      ],
    });
    const logB = fx.scenarioForRole("b", {
      responses: [
        {
          actions: [
            { bots: ["run", "--role", "c", "--cwd", ".", "--bg", "--async", "--no-repo",
              "--name", nameC, "--scope", `${fx.prefix}-c`, "--task", "await handoff",
              "--reply-to", parent.address, "--json"] },
            { waitFile: { path: "c.ready", timeoutMs: 20000 } },
            { writeFile: { path: "b.ready", content: "ready" } },
          ],
        },
        {
          actions: [
            { writeFile: { path: "relay.md", content: "relay evidence" } },
            { bots: ["send", "c", "handoff from B", "--handoff", "--scope", "pipe-b", "--file", "relay.md", "--json"] },
          ],
        },
      ],
    });
    const logA = fx.scenarioForRole("a", {
      responses: [{
        actions: [
          { bots: ["run", "--role", "b", "--cwd", ".", "--bg", "--async", "--no-repo",
            "--name", nameB, "--scope", `${fx.prefix}-b`, "--task", "await handoff", "--json"] },
          { waitFile: { path: "b.ready", timeoutMs: 25000 } },
          { bots: ["send", "b", "handoff from A", "--handoff", "--scope", "pipe-a", "--json"] },
        ],
      }],
    });
    const receiptA = fx.launchAsync({
      role: "a",
      teamEnv: fx.teamEnv("pipe", runId, "leader", ["a"]),
      sender: parent.address,
      task: "start pipeline",
      scope: `${fx.prefix}-a`,
      name: nameA,
    });
    const addressB = await waitFor(() => fx.findByName(nameB), "faux role b terminal");
    const addressC = await waitFor(() => fx.findByName(nameC), "faux role c terminal");
    await waitFor(() => {
      const p = fx.hcGet(parent.address);
      const a = fx.hcGet(receiptA.target);
      const b = fx.hcGet(addressB);
      const c = fx.hcGet(addressC);
      return p?.labels?.["bots.inbox_seq"] === "1"
        && a?.labels?.["bots.progress_seq"] === "1" && a?.labels?.["bots.state"] === "sent"
        && b?.labels?.["bots.inbox_seq"] === "2" && b?.labels?.["bots.progress_seq"] === "2" && b?.labels?.["bots.state"] === "sent"
        && c?.labels?.["bots.inbox_seq"] === "2" && c?.labels?.["bots.progress_seq"] === "2" && c?.labels?.["bots.state"] === "replied";
    }, "pipeline sequence labels", 30000);

    const a = fx.hcGet(receiptA.target);
    const b = fx.hcGet(addressB);
    const c = fx.hcGet(addressC);
    for (const detail of [a, b, c]) {
      assert.equal(detail?.labels?.run, runId);
      assert.equal(detail?.labels?.team, "pipe");
    }
    assert.equal(a?.labels?.role, "a");
    assert.equal(b?.labels?.role, "b");
    assert.equal(c?.labels?.role, "c");
    assert.equal(a?.labels?.owner, parent.address);
    assert.equal(b?.labels?.owner, receiptA.target);
    assert.equal(c?.labels?.owner, addressB);
    assert.equal(c?.labels?.reply_to, parent.address);
    assert.equal(a?.parent, parent.address);
    assert.equal(b?.parent, receiptA.target);
    assert.equal(c?.parent, addressB);
    const receivedC = fx.readLog(logC.logFile).filter(entry => entry.event === "received").map(entry => entry.message);
    assert.match(receivedC.at(-1) ?? "", /\[HANDOFF\] scope=pipe-b \| handoff from B \| ref=.*relay\.md/);
    const receiveB = fx.readLog(logB.logFile).filter(entry => entry.event === "received").map(entry => entry.message);
    assert.match(receiveB.at(-1) ?? "", /\[HANDOFF\] scope=pipe-a \| handoff from A/);
    assert.ok(fx.readLog(logA.logFile).some(entry => entry.event === "botsAction" && entry.args?.[0] === "send" && entry.status === 0));
    assert.ok(fx.readLog(logB.logFile).some(entry => entry.event === "botsAction" && entry.args?.[0] === "run" && entry.status === 0));
    assert.match(fx.hcRead(parent.address), /final from C/);

    const closed = fx.command(["close", receiptA.target, "--tree", "--json"], { sender: parent.address });
    assert.equal(closed.status, 0, closed.stderr || closed.stdout);
    const results = JSON.parse(closed.stdout) as Array<Record<string, unknown>>;
    assert.deepEqual(new Set(results.map(entry => entry.address)), new Set([receiptA.target, addressB, addressC]));
    assert.ok(results.every(entry => entry.ok === true));
    await waitFor(() => fx.hcGet(receiptA.target) === null && fx.hcGet(addressB) === null && fx.hcGet(addressC) === null,
      "tree terminals removal");
    assert.ok(fx.hcGet(parent.address));
  } finally {
    fx.cleanup();
  }
});

test("faux A9.4 blocked reply sends [BLOCKED] and marks the child blocked", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  try {
    fx.initBot("worker");
    const scenario = fx.scenarioForBot("worker", {
      responses: [{ actions: [{ bots: ["reply", "--blocked", "need approval", "--json"] }] }],
    });
    const parent = fx.createIdleTerminal({ labels: { kind: "agent", role: "leader", scope: `${fx.prefix}-parent` } });
    const scope = `${fx.prefix}-blocked`;
    const name = `${fx.prefix}-worker`;
    const receipt = fx.launchAsync({ botRef: "worker", sender: parent.address, task: "blocked task", scope, name });
    await waitFor(() => {
      const p = fx.hcGet(parent.address);
      const c = fx.hcGet(receipt.target);
      return p?.labels?.["bots.inbox_seq"] === "1" && c?.labels?.["bots.progress_seq"] === "1" && c?.labels?.["bots.state"] === "blocked";
    }, "blocked labels");
    const blockedAction = await waitFor(() => fx.readLog(scenario.logFile).find(entry => entry.event === "botsAction"), "blocked action log");
    assert.equal(blockedAction.status, 0);
    const screen = fx.hcRead(parent.address);
    assert.match(screen, /\[BLOCKED\]/);
    assert.match(screen, /need approval/);
    const closed = fx.command(["close", name, "--json"], { sender: parent.address });
    assert.equal(closed.status, 0, closed.stderr || closed.stdout);
    await waitFor(() => fx.hcGet(receipt.target) === null, "blocked child removal");
  } finally {
    fx.cleanup();
  }
});
