import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createBoardServer, type BoardServerController } from "@herdr-bots/board/server";
import { readAskItem, record } from "./support/board-server.ts";
import { BOARD_ENTRY, createFauxFixture, hasHc, waitFor } from "./support/pi-faux-harness.mjs";

function captureTerminal(fx: ReturnType<typeof createFauxFixture>, label: string, labels: Record<string, string>) {
  const output = join(fx.root, `${label}.out`);
  const script = `
    const fs = require("node:fs");
    const output = ${JSON.stringify(output)};
    process.stdout.write("\\x1b]7501;state=idle:app=fixture\\x07");
    process.stdin.on("data", data => fs.appendFileSync(output, data.toString()));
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

test("faux waits on a live child, an own exec job and an own open ask stay free of nudges and stalled notices", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  let board: BoardServerController | null = null;
  let jobId: string | null = null;
  let jobOwner: string | null = null;
  try {
    fx.initBot("worker");
    const boss = captureTerminal(fx, "boss", { kind: "agent", role: "leader", scope: `${fx.prefix}-boss` });
    const waitChild = captureTerminal(fx, "wait-child", {
      kind: "agent", owner: boss.address, scope: `${fx.prefix}-wait-child`, "bots.inbox_seq": "1",
    });
    const waitJob = captureTerminal(fx, "wait-job", {
      kind: "agent", owner: boss.address, scope: `${fx.prefix}-wait-job`, "bots.inbox_seq": "1",
    });
    const waitAsk = captureTerminal(fx, "wait-ask", {
      kind: "agent", owner: boss.address, scope: `${fx.prefix}-wait-ask`, "bots.inbox_seq": "1",
    });
    const childScenario = fx.scenarioForBot("worker", {
      responses: [{ actions: [{ waitFile: { path: "never-arrives.ready", timeoutMs: 15000 } }] }],
    });
    const child = fx.launchAsync({
      botRef: "worker", sender: waitChild.address, task: "work while parent waits",
      scope: `${fx.prefix}-child`, name: `${fx.prefix}-child`,
    });
    await waitFor(() => fx.readLog(childScenario.logFile).some(entry => entry.event === "received"),
      "faux child receives task and stays busy", 20000);
    await waitFor(() => fx.hcGet(child.target)?.state === "live", "live child terminal", 20000);

    const started = fx.command([
      "exec", "--name", `${fx.prefix}-job`, "--json", "--",
      process.execPath, "-e", "setTimeout(() => {}, 15000)",
    ], { sender: waitJob.address });
    jobId = JSON.parse(started.stdout).jobId;
    jobOwner = waitJob.address;
    await waitFor(() => fx.hcListByLabel(`job=${jobId}`).some(entry => entry.state === "live"),
      "live job terminal owned by waiting node", 20000);

    const asked = fx.command([
      "ask", "--title", "waiting question", "--scope", `${fx.prefix}-ask`, "--json",
    ], { entry: BOARD_ENTRY, sender: waitAsk.address });
    const ask = record(JSON.parse(asked.stdout));
    assert.equal(ask.replyTo, waitAsk.address);
    assert.ok(typeof ask.id === "string");
    const shown = fx.command(["inbox", "show", ask.id, "--json"], { entry: BOARD_ENTRY });
    const item = readAskItem(JSON.parse(shown.stdout));
    assert.equal(item.id, ask.id);
    assert.equal(item.status, "open");
    assert.equal(item.replyTo, waitAsk.address);

    board = await startBoard(fx);
    await new Promise(resolvePromise => setTimeout(resolvePromise, 1200));
    for (const node of [waitChild, waitJob, waitAsk]) {
      const detail = fx.hcGet(node.address);
      assert.equal(detail?.state, "live", `${node.address} stays live`);
      assert.equal(detail?.labels?.["bots.nudged_seq"], undefined, `${node.address} must not be nudged`);
      assert.equal(detail?.labels?.["bots.stalled_seq"], undefined, `${node.address} must not be stalled`);
      const out = readOutput(node.output);
      assert.equal(out.includes("[HARNESS_NUDGE]"), false, `${node.address}: ${out}`);
      assert.equal(out.includes("[STALLED]"), false, `${node.address}: ${out}`);
    }
    const bossOut = readOutput(boss.output);
    assert.equal(bossOut.includes("[HARNESS_NUDGE]"), false, bossOut);
    assert.equal(bossOut.includes("[STALLED]"), false, bossOut);
    assert.equal(bossOut.includes("[RUN_STALLED]"), false, bossOut);
  } finally {
    if (jobId && jobOwner) {
      try {
        fx.command(["exec", "stop", jobId, "--json"], { sender: jobOwner, expectFail: true });
      } catch { /* best-effort cleanup; fixture cleanup removes remaining terminals */ }
    }
    await stopBoard(board);
    fx.cleanup();
  }
});

test("faux mesh internal sends leave the run stalled and notify the owner once with a deduplicated notice", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = createFauxFixture(t);
  let board: BoardServerController | null = null;
  try {
    fx.initBot("worker");
    fx.createTeam("mesh", {
      leader: { spawn: ["leader", "peer"] },
      peer: { spawn: [] },
    });
    const runId = randomUUID();
    const owner = captureTerminal(fx, "owner", {
      kind: "agent", role: "leader", scope: `${fx.prefix}-owner`,
    });
    const leaderName = `${fx.prefix}-lead`;
    const peerName = `${fx.prefix}-peer`;
    const idleTail = [{ plain: "idle after mesh" }, { plain: "idle follow-up" }, { plain: "idle again" }, { plain: "still idle" }];
    const peerScenario = fx.scenarioForRole("peer", {
      responses: [
        {
          actions: [
            { writeFile: { path: "peer.ready", content: "ready" } },
            { bots: ["send", owner.address, "peer synced", "--scope", `${fx.prefix}-peer`, "--json"] },
          ],
        },
        ...idleTail,
      ],
    });
    const leaderScenario = fx.scenarioForRole("leader", {
      responses: [
        {
          actions: [
            {
              bots: [
                "run", "--role", "peer", "--cwd", ".", "--bg", "--async", "--no-repo",
                "--name", peerName, "--scope", `${fx.prefix}-peer`, "--task", "join mesh",
                "--reply-to", owner.address, "--json",
              ],
            },
            { waitFile: { path: "peer.ready", timeoutMs: 30000 } },
            { bots: ["send", owner.address, "leader synced", "--scope", `${fx.prefix}-leader`, "--json"] },
          ],
        },
        ...idleTail,
      ],
    });

    board = await startBoard(fx, { livenessIdleDebounceMs: 220 });
    const leaderReceipt = fx.launchAsync({
      role: "leader",
      teamEnv: fx.teamEnv("mesh", runId, "leader", ["leader"]),
      sender: owner.address,
      task: "start mesh",
      scope: `${fx.prefix}-leader`,
      name: leaderName,
    });
    const peerAddress = await waitFor(() => fx.findByName(peerName), "mesh peer terminal", 30000);
    await waitFor(() => {
      const leader = fx.hcGet(leaderReceipt.target);
      const peer = fx.hcGet(peerAddress);
      return leader?.labels?.run === runId && peer?.labels?.run === runId
        && leader?.labels?.role === "leader" && peer?.labels?.role === "peer"
        && leader?.labels?.["bots.state"] === "sent" && peer?.labels?.["bots.state"] === "sent"
        && leader?.labels?.["bots.progress_seq"] === leader?.labels?.["bots.inbox_seq"]
        && peer?.labels?.["bots.progress_seq"] === peer?.labels?.["bots.inbox_seq"];
    }, "mesh nodes advanced personal sequences with internal sends", 40000);
    await waitFor(() => fx.readLog(leaderScenario.logFile).filter(entry => entry.event === "turnComplete").length >= 1
      && fx.readLog(peerScenario.logFile).filter(entry => entry.event === "turnComplete").length >= 1,
    "mesh turns complete", 20000);

    const expected = `[RUN_STALLED] run=${runId} | 该团队全部活跃节点均已静止且无进行中任务，可能存在互等停滞，请检查。`;
    await waitFor(() => readOutput(owner.output).includes("[RUN_STALLED]"), "run stalled notice reaches leader owner", 30000);
    await new Promise(resolvePromise => setTimeout(resolvePromise, 900));
    const ownerOut = readOutput(owner.output);
    assert.equal(ownerOut.includes(expected), true, ownerOut);
    assert.equal(countOccurrences(ownerOut, "[RUN_STALLED]"), 1, ownerOut);
    for (const logFile of [leaderScenario.logFile, peerScenario.logFile]) {
      const received = fx.readLog(logFile)
        .filter(entry => entry.event === "received")
        .map(entry => entry.message);
      assert.equal(received.some(message => message.includes("[HARNESS_NUDGE]")), false);
      assert.equal(received.some(message => message.includes("[STALLED]")), false);
      assert.equal(received.some(message => message.includes("[RUN_STALLED]")), false);
    }
  } finally {
    await stopBoard(board);
    fx.cleanup();
  }
});
