import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { piObservability } from "@herdr-bots/bots/observability";
import { createSessionProvider } from "@herdr-bots/board/runner";
import { traceNode } from "@herdr-bots/collab/launch-evidence";
import { readTask } from "@herdr-bots/collab/storage";
import { attachTestEnv, createController, fixture, request, startController, waitFor } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";
import { seedTaskTrace } from "./support/task-trace.ts";

test("traceNode verifies launch evidence through the injected launcher entry and adapter matcher", t => {
  const { root, home } = fixture(t);
  const launchId = randomUUID();
  const launcherEntry = join(root, "trusted", "launcher.mjs");
  const sessionDir = join(home, "sessions");
  const raw = {
    address: "t-evidence", state: "live", cwd: home, created_ms: 123,
    status: { app: "pi", state: "working" },
    labels: { kind: "agent", bot: "helper", "bots.home": home, "bots.cli": "pi", "bots.launch_id": launchId },
    argv: [process.execPath, launcherEntry, "--internal-launch-env", "{}", "pi",
      "--session-dir", sessionDir, "--session-id", launchId],
  };
  const ports = { launcherEntry, adapterFor: (cli: string) => cli === "pi" ? piObservability : null };
  const node = traceNode(raw, ports);
  assert.equal(node?.launchId, launchId);
  assert.equal(node?.sessionDir, sessionDir);
  const untrusted = traceNode(raw, { ...ports, launcherEntry: join(root, "other", "launcher.mjs") });
  assert.ok(untrusted);
  assert.equal(untrusted.launchId, null);
  assert.equal(untrusted.cli, null);
  const unmatched = traceNode(raw, { ...ports, adapterFor: () => null });
  assert.ok(unmatched);
  assert.equal(unmatched.launchId, null);
});

test("CLI snapshots keep a live member's verified state until detail recovers or the terminal leaves", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const { task, lead, member, child } = seedTaskTrace(home, fake);
  const controller = createController(t, { home, hcEnabled: true, env: attachTestEnv(fake) });
  const trace = async () => readTask(home, task.id).roles[1].trace ?? [];
  fake.update(state => { state.terminals = [lead.terminal, member.terminal]; });
  controller.refreshTerminals();
  const initial = await waitFor(trace, nodes => nodes.length === 2);
  assert.equal(initial[1].status, "working");
  assert.equal(initial[1].endedAt, null);

  fake.update(state => {
    state.unavailableGet = "t-review";
    state.terminals[0].status.state = "idle";
    state.terminals[1].status.state = "blocked";
    state.terminals.push(child.terminal);
  });
  controller.refreshTerminals();
  const partial = await waitFor(trace, nodes => nodes[0]?.status === "idle");
  assert.deepEqual(partial.slice(1), [initial[1]]);

  fake.update(state => { delete state.unavailableGet; });
  controller.refreshTerminals();
  const recovered = await waitFor(trace, nodes => nodes[1]?.status === "blocked");
  assert.equal(recovered[1].endedAt, null);
  assert.equal(recovered[2].terminalId, "t-child");

  fake.update(state => {
    state.unavailableGet = "t-lead";
    state.terminals = [{ ...lead.terminal, state: "finished" }];
  });
  controller.refreshTerminals();
  const ended = await waitFor(trace, nodes => nodes.every(node => node.endedAt));
  assert.deepEqual(ended.map(node => node.status), ["finished", "finished", "finished"]);
});

test("history at a reused terminal address requires task context when launches differ", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const { controller, info } = await startController(t, {
    home, env: attachTestEnv(fake, { FAKE_HC_CONNECT_FAIL: "1" }), hcEnabled: true, sessionProvider: createSessionProvider(),
  });
  const drawer = "/api/terminals/transcript?id=t-review";
  const histories = [];
  for (let i = 0; i < 2; i++) {
    const { task, worker, member } = seedTaskTrace(home, fake);
    controller.refreshTerminals();
    const review = async () => readTask(home, task.id).roles[1].trace?.find(node => node.terminalId === "t-review");
    await waitFor(review, node => node?.launchId === member.terminal.labels["bots.launch_id"]);
    fake.update(state => { state.terminals = []; });
    controller.refreshTerminals();
    await waitFor(review, node => Boolean(node?.endedAt));
    histories.push(`${drawer}&taskId=${task.id}&roleId=${worker.id}`);
  }
  for (const path of histories) {
    const history = await request(info, path).then(response => response.json());
    assert.equal(history.available, true);
    assert.equal(history.finished, true);
  }
  assert.equal((await request(info, drawer)).status, 404);
});

test("team members and jobs survive hc removal and Board restart with verifiable task and launch identity", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const { task, worker, member } = seedTaskTrace(home, fake);
  const start = () => startController(t, {
    home, env: attachTestEnv(fake, { FAKE_HC_CONNECT_EVENTS: "1" }), hcEnabled: true, sessionProvider: createSessionProvider(),
  });
  const first = await start();
  const path = (id: string) => `/api/terminals/transcript?id=${id}&taskId=${task.id}&roleId=${worker.id}`;
  const trace = await waitFor(async () => readTask(home, task.id).roles[1].trace, nodes => Boolean(nodes?.length));
  assert.deepEqual(trace?.map(node => node.terminalId).sort(), ["t-child", "t-job", "t-lead", "t-review"]);
  assert.doesNotMatch(JSON.stringify(readTask(home, task.id)), /Step from|PRIVATE_ENV|credential|\[TASK\]/);
  for (const id of ["t-watch", "t-job", "t-unrelated", "t-foreign", "t-wrong"]) {
    assert.equal((await request(first.info, path(id))).status, 403, id);
  }
  const live = await request(first.info, path("t-review"));
  assert.equal(live.status, 200);
  assert.deepEqual((await live.json()).entries.map(entry => entry.text), ["Step from t-review"]);
  recordTaskWorkerReply({ home, taskId: task.id, terminalId: "t-lead" }, "result", "Complete");
  for (const id of ["t-job", "t-child", "t-review", "t-lead"]) {
    for (const action of ["kill", "rm"]) {
      const response = await request(first.info, `/api/terminals/${action}`, { method: "POST", body: JSON.stringify({ id }) });
      assert.equal(response.status, 200, await response.text());
    }
  }
  await first.controller.stop();
  const { info } = await start();
  for (const id of ["t-lead", "t-review", "t-child"]) {
    const historical = await request(info, path(id)).then(response => response.json());
    assert.equal(historical.finished, true);
    assert.deepEqual(historical.entries.map(entry => entry.text), [`Step from ${id}`]);
  }
  assert.ok(readTask(home, task.id).roles[1].trace?.every(node => node.endedAt));
  const drawer = "/api/terminals/transcript?id=t-review";
  assert.match(await request(info, drawer).then(response => response.text()), /Step from t-review/);
  assert.equal((await request(info, path("t-review").replace(worker.id, "owner-1"))).status, 403);
  assert.equal((await request(info, path("t-review").replace(task.id, "other"))).status, 403);
  const original = readFileSync(member.file, "utf8");
  const conflict = { ...member.terminal, parent: "unrelated" };
  fake.update(state => {
    state.terminals.push(conflict);
    state.missedToken++;
  });
  await waitFor(() => request(info, "/api/terminals?scope=all").then(response => response.json()),
    current => current.terminals.some(entry => entry.address === "t-review"));
  const refused = await request(info, path("t-review"));
  assert.equal((await refused.json()).available, false);
  fake.update(state => {
    state.terminals = state.terminals.filter(entry => entry.address !== "t-review");
    state.missedToken++;
  });
  await waitFor(() => request(info, path("t-review")).then(response => response.json()), current => current.available);
  for (const conflict of [original.replace("Check", "task_id=other | Check"), original.replace(member.terminal.labels["bots.launch_id"], "forged")]) {
    writeFileSync(member.file, conflict);
    for (const url of [path("t-review"), drawer]) {
      const response = await request(info, url);
      assert.equal((await response.json()).available, false);
    }
  }
});
