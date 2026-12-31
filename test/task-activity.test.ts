import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { invalidateTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import { taskActivity } from "@herdr-bots/collab/task-activity";
import { buildTerminalView } from "@herdr-bots/board/server";
import test from "node:test";
import { assignWorker, finishTask, openTaskAsk, ownerLaunchFailure, planHandoffTaskRecord, createTaskRecord } from "@herdr-bots/collab/tasks";
import { writeTask } from "@herdr-bots/collab/storage";
import { records, waitFor } from "./support/board-server.ts";
import { createOfflineUi, waitFor as waitForUi } from "./support/offline-ui-harness.mjs";
import { api } from "./support/task-feed-ui.ts";

type Fixture = Awaited<ReturnType<typeof createOfflineUi>>;

function task(home: string, id: string, terminalId: string, session: "resident" | "per-task" = "resident") {
  return createTaskRecord({
    id, home, title: `Private title ${id}`, workspace: home, cwd: home, source: "board",
    owner: { name: "supervisor", workspace: home, session, terminalId },
  });
}

async function activity(fixture: Fixture) {
  const response = await api(fixture, "/api/task-activity");
  assert.equal(response.status, 200, response.text);
  return response.json;
}

test("task activity prioritizes launch failure and offline over open Asks, current Workers and idle Owners", async t => {
  const fixture = await createOfflineUi(t);
  const { work } = fixture;
  const running = (id: string, terminal = "t9911") => assignWorker(task(work, id, terminal), {
    role: "worker", id: "worker-1", kind: "bot", name: "helper", ownerEpoch: 1, workspace: work,
    assignedAt: new Date().toISOString(), terminalId: "t9990", status: "running", reportToTerminalId: terminal,
  });
  writeTask(work, ownerLaunchFailure(openTaskAsk(running("failed"), "q-one"), "private launch error"));
  writeTask(work, openTaskAsk(running("offline", "t404"), "q-two"));
  writeTask(work, openTaskAsk(running("waiting"), "q-three"));
  writeTask(work, running("delegated"));
  task(work, "standby", "t9911");
  writeTask(work, finishTask(task(work, "closed", "t9911"), { actorName: "supervisor" }));
  assert.deepEqual(await activity(fixture), {
    failed: "failed", offline: "offline", waiting: "ask", delegated: "worker", standby: "idle",
  });
});

async function setWorking(fixture: Fixture) {
  fixture.fake.update(state => {
    for (const terminal of state.terminals) {
      if (terminal.status) terminal.status.state = "working";
    }
  });
  await waitFor(() => api(fixture, "/api/terminals?scope=all"),
    response => records(response.json.terminals).filter(entry => entry.status === "working").length === 3);
}

test("only active resident tasks share a working terminal, and an explicit selection expires on digest or handoff", async t => {
  const fixture = await createOfflineUi(t);
  const { work } = fixture;
  await setWorking(fixture);
  task(work, "dedicated", "t9922", "per-task");
  task(work, "solo", "t9933");
  writeTask(work, finishTask(task(work, "closed", "t9933"), { actorName: "supervisor" }));
  const first = task(work, "first", "t9911");
  task(work, "second", "t9911");
  task(work, "unreported", "t9990");
  const base = { dedicated: "working", solo: "working", unreported: "unknown" };
  const shared = { ...base, first: "shared", second: "shared" };
  assert.deepEqual(await activity(fixture), shared);
  await useTaskContext(work, "t9911", first.id);
  assert.deepEqual(await activity(fixture), { ...base, first: "working", second: "other" });
  invalidateTaskContext(work, "t9911", null);
  assert.deepEqual(await activity(fixture), shared);
  await useTaskContext(work, "t9911", first.id);
  const handoff = planHandoffTaskRecord({
    task: openTaskAsk(first, "q-previous"), cwd: work,
    target: { name: "supervisor", workspace: work, session: "resident", terminalId: "t9911" },
  });
  // Older imports may still mark a Worker from the previous term as running.
  writeTask(work, assignWorker(handoff, {
    role: "worker", id: "old-worker", kind: "bot", name: "previous", ownerEpoch: 1, workspace: work,
    assignedAt: first.createdAt, terminalId: "t9990", status: "running", reportToTerminalId: "t9911",
  }));
  assert.deepEqual(await activity(fixture), shared);
});

test("cards and the detail header follow task use without a task mutation and show the current Worker", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  await setWorking(fixture);
  task(work, "alpha", "t9911");
  task(work, "beta", "t9911");
  writeTask(work, assignWorker(task(work, "worker", "t9922"), {
    role: "worker", id: "w1", kind: "bot", name: "auditor", ownerEpoch: 1, workspace: work,
    assignedAt: new Date().toISOString(), terminalId: "t9990", status: "running", reportToTerminalId: "t9922",
  }));
  await useTaskContext(work, "t9911", "alpha");
  env.click(await waitForUi("tasks navigation", () => env.findByAttribute("data-nav-label", "任务")));
  const card = (id: string) => env.findByAttribute("data-task-card", id);
  await waitForUi("shared working cards", () => card("alpha")?.textContent.includes("Owner 处理中")
    && card("beta")?.textContent.includes("Owner 正处理其他任务"));
  assert.match(card("worker").textContent, /Worker 执行中.*auditor/);
  env.click(card("beta"));
  const header = () => env.findByAttribute("data-page-header", "true")?.textContent;
  await waitForUi("other task in header", () => header()?.includes("Owner 正处理其他任务"));
  await useTaskContext(work, "t9911", "beta");
  await waitForUi("changed selection in header", () => header()?.includes("Owner 处理中"), 6000);
  invalidateTaskContext(work, "t9911", null);
  await waitForUi("shared terminal fallback", () => header()?.includes("Owner 忙碌（共享终端）"), 6000);
  env.click(env.findByAttribute("data-task-back", "true"));
  await waitForUi("shared terminal on card", () => card("beta")?.textContent.includes("Owner 忙碌（共享终端）"));
});

test("collab task activity resolves shared working residents through latest inbound without touching single tasks", async t => {
  const work = mkdtempSync(join(tmpdir(), "hb-task-activity-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const snapshot = (status: string) => ({
    available: true,
    terminals: [buildTerminalView({
      address: "t1", state: "live", status: { state: status }, cwd: work, labels: {},
    }, null, new Set(), work, [work])],
    hostHome: work, events: false, updatedAt: new Date().toISOString(),
  });
  const first = task(work, "first", "t1");
  const second = task(work, "second", "t1");
  const calls: string[][] = [];
  const shared = await taskActivity({
    home: work, tasks: [first, second], snapshot: snapshot("working"),
    latestInbound: async (terminalId, tasks) => {
      calls.push([terminalId, ...tasks.map(entry => entry.id)]);
      return null;
    },
  });
  assert.deepEqual({ ...shared }, { first: "shared", second: "shared" });
  assert.deepEqual(calls, [["t1", "first", "second"]]);

  const other = await taskActivity({
    home: work, tasks: [first, second], snapshot: snapshot("working"),
    latestInbound: async () => first.id,
  });
  assert.deepEqual({ ...other }, { first: "working", second: "other" });

  const delegated = assignWorker(first, {
    role: "worker", id: "worker-1", kind: "bot", name: "helper", ownerEpoch: 1, workspace: work,
    assignedAt: second.createdAt, terminalId: "t9990", status: "running", reportToTerminalId: "t1",
  });
  const workerActivity = await taskActivity({
    home: work, tasks: [delegated, second], snapshot: snapshot("working"),
    latestInbound: async () => second.id,
  });
  assert.deepEqual({ ...workerActivity }, { first: "worker", second: "working" });

  const solo = await taskActivity({
    home: work, tasks: [first], snapshot: snapshot("working"),
    latestInbound: async () => { throw new Error("single resident task must not consult latest inbound"); },
  });
  assert.deepEqual({ ...solo }, { first: "working" });
});
