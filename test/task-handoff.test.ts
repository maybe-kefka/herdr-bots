import { records } from "./support/board-server.ts";
import { invalidateTaskContext, readTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import type { FakeHcTerminal } from "./support/fake-hc.mjs";
import { currentTaskOwner, taskWorkers, type TaskWorkerRole } from "@herdr-bots/protocol/tasks";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { setupHome } from "@herdr-bots/board/runner";
import { confirmedCollab } from "./support/collab.ts";
import { callJson, localFixture, startServer, writeBot, type LaunchCall } from "./support/task-handoff.ts";

test("a Board error remains readable and cannot be consumed as a task", async t => {
  const { home } = localFixture(t);
  const { info } = await startServer(t, { home, hcEnabled: false });
  const missing = await callJson(info, "/api/tasks/task-missing");
  assert.equal(missing.status, 404, missing.text);
  assert.equal(typeof missing.json.error, "string");
  assert.throws(() => missing.task, /task\.id/);
});

test("repeated cross-workspace handoffs keep one owner, guard running workers and preserve old report paths", t => {
  const fx = localFixture(t);
  const created = fx.cli([
    "task", "create", "--home", fx.home, "--title", "Cross repo work", "--handler", "router", "--workspace", fx.home, "--prompt", "Follow through", "--json",
  ]);
  assert.equal(created.status, 0, created.stderr);
  let task = validateTaskRecord(JSON.parse(created.stdout));
  const routerOwner = fx.activeOwner(task);
  assert.equal(routerOwner.name, "router");
  assert.equal(routerOwner.workspace, fx.home);
  const routerTerminalId = String(routerOwner.terminalId);
  assert.ok(routerTerminalId);
  fx.fake.update((state: { terminals: FakeHcTerminal[] }) => {
    const terminal = state.terminals.find(entry => entry.address === routerOwner.terminalId);
    if (terminal) terminal.name = "router-owner";
  });

  const toSecond = fx.cli([
    "task", "handoff", "worker-bot", "--workspace", fx.second, "--task-id", String(task.id), "--json",
  ], { ...fx.ownerEnv(task), HERDR_BOTS_HOME: fx.home });
  assert.equal(toSecond.status, 0, toSecond.stderr);
  task = validateTaskRecord(JSON.parse(toSecond.stdout));
  assert.equal(task.ownerEpoch, 2);
  const secondOwner = fx.activeOwner(task);
  assert.equal(secondOwner.name, "worker-bot");
  assert.equal(secondOwner.workspace, fx.second);
  const secondTerminalId = String(secondOwner.terminalId);
  assert.ok(secondTerminalId);
  assert.notEqual(secondTerminalId, routerTerminalId);
  const firstHandoff = task.timeline.filter(event => event.kind === "owner").find(event => event.action === "handoff" && event.epoch === 2);
  assert.equal(firstHandoff?.workspace, fx.second);
  assert.equal(firstHandoff?.detached, true);
  assert.ok(task.timeline.some(event => event.kind === "owner" && event.action === "detached" && event.epoch === 1));
  const secondTerminal = fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === secondTerminalId);
  assert.ok(secondTerminal.argv.includes(`BOTS_TASK_ID=${task.id}`), String(secondTerminal.argv));
  assert.ok(secondTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`), String(secondTerminal.argv));
  assert.equal(secondTerminal.labels.task, task.id);

  const dispatched = fx.cli([
    "task", "run", "helper", "--home", fx.second, "--cwd", fx.root, "--no-board", "--bg", "--async",
    "--task", "Worker slice", "--task-id", String(task.id), "--name", "worker-old", "--json",
  ], fx.ownerEnv(task));
  assert.equal(dispatched.status, 0, dispatched.stderr);
  const workerTarget = String(JSON.parse(dispatched.stdout).target);
  let withWorker = readTask(fx.home, String(task.id));
  const worker = taskWorkers(withWorker).find(role => role.terminalId === workerTarget);
  assert.ok(worker);
  assert.equal(worker.ownerEpoch, 2);
  assert.equal(worker.reportToTerminalId, secondTerminalId);
  assert.equal(worker.status, "running");

  fx.fake.update((state: { terminals: FakeHcTerminal[] }) => {
    const terminal = state.terminals.find(entry => entry.address === secondTerminalId);
    if (terminal) terminal.name = "second-owner";
  });
  const beforeBlocked = readTask(fx.home, String(task.id));
  const blocked = fx.cli([
    "task", "handoff", "supervisor", "--workspace", fx.home, "--task-id", String(task.id), "--json",
  ], fx.ownerEnv(task));
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /helper/i);
  assert.match(blocked.stderr, /force/i);
  const afterBlocked = readTask(fx.home, String(task.id));
  assert.equal(afterBlocked.ownerEpoch, 2);
  assert.equal(fx.activeOwner(afterBlocked).name, "worker-bot");
  assert.equal(afterBlocked.timeline.length, beforeBlocked.timeline.length);
  assert.equal(afterBlocked.roles.length, beforeBlocked.roles.length);

  const toSupervisor = fx.cli([
    "task", "handoff", "supervisor", "--workspace", fx.home, "--task-id", String(task.id), "--force", "--json",
  ], fx.ownerEnv(task));
  assert.equal(toSupervisor.status, 0, toSupervisor.stderr);
  task = validateTaskRecord(JSON.parse(toSupervisor.stdout));
  assert.equal(task.ownerEpoch, 3);
  const finalOwner = fx.activeOwner(task);
  assert.equal(finalOwner.name, "supervisor");
  assert.equal(finalOwner.workspace, fx.home);
  const owners = task.roles.filter(role => role.role === "owner");
  assert.deepEqual(owners.map(role => [role.epoch, role.active, role.workspace]), [
    [1, false, fx.home], [2, false, fx.second], [3, true, fx.home],
  ]);
  const handoffs = task.timeline.filter(event => event.kind === "owner").filter(event => event.action === "handoff");
  assert.deepEqual(handoffs.map(event => [event.epoch, event.name, event.previousName]), [
    [2, "worker-bot", "router"], [3, "supervisor", "worker-bot"],
  ]);
  const archived = taskWorkers(task).find(role => role.id === worker.id);
  assert.equal(archived.status, "archived");
  assert.equal(archived.ownerEpoch, 2);
  assert.equal(archived.reportToTerminalId, secondTerminalId);
  assert.ok(archived.endedAt);
  const finalTerminal = fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === finalOwner.terminalId);
  assert.ok(finalTerminal.argv.includes(`BOTS_TASK_ID=${task.id}`));
  assert.ok(finalTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`));
  assert.ok(finalTerminal.argv.join(" ").includes("supervisor"));

  // Late report from the archived epoch still reaches its original starter, not the new owner.
  const draftFile = join(fx.root, "draft");
  writeFileSync(draftFile, "typing");
  fx.fake.update(state => { state.terminals.find(entry => entry.address === secondTerminalId).draftFile = draftFile; });
  const oldReport = fx.cli(["reply", "--result", "Old epoch finished", "--json"], fx.workerEnv(String(task.id), workerTarget));
  rmSync(draftFile);
  const { receipt } = confirmedCollab(fx.second, oldReport);
  assert.equal(receipt.status, "queued");
  assert.equal(receipt.kind, "result");
  assert.equal(receipt.to, secondTerminalId);
  const delivered = fx.fake.logs().filter((entry: { cmd: string; text: string; target: string }) => entry.cmd === "send-delivered" && entry.text.includes("Old epoch finished"));
  assert.deepEqual(delivered.map((entry: { cmd: string; text: string; target: string }) => entry.target), [secondTerminalId]);
  assert.match(delivered[0].text, /^\[RESULT\]/);
  const afterLate = readTask(fx.home, String(task.id));
  assert.equal(afterLate.ownerEpoch, 3);
  assert.equal(afterLate.timeline.some(event => event.kind === "reply" && event.text === "Old epoch finished"), false);
  const stillArchived = taskWorkers(afterLate).find(role => role.id === worker.id);
  assert.equal(stillArchived.status, "archived");
  assert.equal(stillArchived.ownerEpoch, 2);

  // Old owners and workers cannot initiate a handoff; expired owner actions are rejected.
  const oldOwnerHandoff = fx.cli([
    "task", "handoff", "worker-twin", "--workspace", fx.second, "--task-id", String(task.id), "--json",
  ], { ...fx.ownerEnv(task), HC_TERMINAL_ID: secondTerminalId, BOTS_CURRENT_BOT: "worker-bot", HERDR_BOTS_HOME: fx.second });
  assert.notEqual(oldOwnerHandoff.status, 0);
  assert.match(oldOwnerHandoff.stderr, /epoch|owner|permission|forbidden/i);
  const oldOwnerDone = fx.cli([
    "task", "done", "--task-id", String(task.id), "--json",
  ], { ...fx.ownerEnv(task), HC_TERMINAL_ID: secondTerminalId, BOTS_CURRENT_BOT: "worker-bot", HERDR_BOTS_HOME: fx.second });
  assert.notEqual(oldOwnerDone.status, 0);
  const workerHandoff = fx.cli([
    "task", "handoff", "worker-twin", "--workspace", fx.second, "--task-id", String(task.id), "--json",
  ], fx.workerEnv(String(task.id), workerTarget));
  assert.notEqual(workerHandoff.status, 0);
  assert.match(workerHandoff.stderr, /worker|epoch|permission|forbidden/i);
  assert.equal(readTask(fx.home, String(task.id)).ownerEpoch, 3);

  // Follow-ups reach the current owner; an offline owner is relaunched in its own workspace.
  const followup = fx.cli([
    "task", "followup", "--home", fx.home, "--task-id", String(task.id), "--message", "Current owner please continue", "--json",
  ], { FAKE_HC_STATE: fx.fake.stateFile, FAKE_HC_LOG: fx.fake.logFile });
  assert.equal(followup.status, 0, followup.stderr);
  const afterFollowup = validateTaskRecord(JSON.parse(followup.stdout));
  const lastMessage = afterFollowup.timeline.at(-1);
  assert.equal(lastMessage?.kind, "message");
  assert.equal(lastMessage.delivery, "delivered");
  const followupLog = fx.fake.logs().filter((entry: { cmd: string; text: string; target: string }) =>
    entry.cmd === "send-delivered" && entry.text.includes("Current owner please continue"));
  assert.deepEqual(followupLog.map((entry: { cmd: string; text: string; target: string }) => entry.target), [finalOwner.terminalId]);
  assert.equal(followupLog.some((entry: { cmd: string; text: string; target: string }) => entry.target === secondTerminalId), false);

  fx.fake.update((state: { terminals: FakeHcTerminal[] }) => {
    const terminal = state.terminals.find(entry => entry.address === finalOwner.terminalId);
    if (terminal) terminal.state = "finished";
  });
  const offline = fx.cli([
    "task", "followup", "--home", fx.home, "--task-id", String(task.id), "--message", "Offline owner please continue", "--json",
  ], { FAKE_HC_STATE: fx.fake.stateFile, FAKE_HC_LOG: fx.fake.logFile });
  assert.equal(offline.status, 0, offline.stderr);
  const resumed = validateTaskRecord(JSON.parse(offline.stdout));
  assert.equal(resumed.ownerEpoch, 3);
  const resumedOwner = fx.activeOwner(resumed);
  assert.equal(resumedOwner.name, "supervisor");
  assert.equal(resumedOwner.workspace, fx.home);
  assert.notEqual(resumedOwner.terminalId, finalOwner.terminalId);
  assert.ok(resumed.timeline.some(event =>
    event.kind === "owner" && event.action === "resumed" && event.epoch === 3 && event.name === "supervisor"));
  const resumedMessage = resumed.timeline.filter(event => event.kind === "message").find(event =>
    event.channel === "user" && event.text === "Offline owner please continue");
  assert.equal(resumedMessage?.delivery, "resumed");
  const resumeTerminal = fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === resumedOwner.terminalId);
  assert.ok(resumeTerminal.argv.includes(`BOTS_TASK_ID=${task.id}`));
  assert.ok(resumeTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`));
  assert.ok(resumeTerminal.argv.join(" ").includes("supervisor"));
});

test("router splits cross-workspace subtasks that hand off independently and detach after handoff", t => {
  const fx = localFixture(t);
  const created = fx.cli([
    "task", "create", "--home", fx.home, "--title", "Parent routing", "--handler", "router", "--workspace", fx.home, "--prompt", "Split work", "--json",
  ]);
  assert.equal(created.status, 0, created.stderr);
  const parent = validateTaskRecord(JSON.parse(created.stdout));
  const parentOwner = fx.activeOwner(parent);
  fx.fake.update((state: { terminals: FakeHcTerminal[] }) => {
    const terminal = state.terminals.find(entry => entry.address === parentOwner.terminalId);
    if (terminal) terminal.name = "parent-router";
  });

  const childCreated = fx.cli([
    "task", "create", "--home", fx.home, "--title", "Child repo work", "--prompt", "Independent child",
    "--handler", "worker-twin", "--workspace", fx.second, "--parent-task-id", String(parent.id), "--json",
  ], fx.ownerEnv(parent));
  assert.equal(childCreated.status, 0, childCreated.stderr);
  const child = validateTaskRecord(JSON.parse(childCreated.stdout));
  assert.equal(child.parentTaskId, parent.id);
  assert.equal(child.workspace, fx.home);
  assert.equal(fx.activeOwner(child).name, "worker-twin");
  assert.equal(fx.activeOwner(child).workspace, fx.second);
  assert.equal(child.timeline.some(event => event.kind === "owner" && event.name === "router"), false);
  const parentAfterChild = readTask(fx.home, String(parent.id));
  assert.ok(parentAfterChild.subtasks.includes(child.id));
  assert.ok(parentAfterChild.timeline.some(event =>
    event.kind === "subtask" && event.childTaskId === child.id && event.workspace === fx.home));
  assert.equal(parentAfterChild.ownerEpoch, 1);

  const childTerminalId = fx.activeOwner(child).terminalId;
  fx.fake.update((state: { terminals: FakeHcTerminal[] }) => {
    const terminal = state.terminals.find(entry => entry.address === childTerminalId);
    if (terminal) terminal.name = "child-owner";
  });
  const childHandoff = fx.cli([
    "task", "handoff", "supervisor", "--workspace", fx.home, "--task-id", String(child.id), "--json",
  ], fx.ownerEnv(child));
  assert.equal(childHandoff.status, 0, childHandoff.stderr);
  const childHanded = validateTaskRecord(JSON.parse(childHandoff.stdout));
  assert.equal(childHanded.ownerEpoch, 2);
  assert.equal(fx.activeOwner(childHanded).name, "supervisor");
  assert.equal(childHanded.parentTaskId, parent.id);

  const parentHandoff = fx.cli([
    "task", "handoff", "worker-bot", "--workspace", fx.second, "--task-id", String(parent.id), "--json",
  ], fx.ownerEnv(parent));
  assert.equal(parentHandoff.status, 0, parentHandoff.stderr);
  const parentHanded = validateTaskRecord(JSON.parse(parentHandoff.stdout));
  assert.equal(parentHanded.ownerEpoch, 2);
  assert.equal(fx.activeOwner(parentHanded).name, "worker-bot");
  assert.equal(fx.activeOwner(parentHanded).workspace, fx.second);
  assert.ok(parentHanded.timeline.some(event =>
    event.kind === "owner" && event.action === "detached" && event.epoch === 1 && event.name === "router"));
  assert.deepEqual(parentHanded.subtasks, [child.id]);

  const childFinal = readTask(fx.home, String(child.id));
  assert.equal(childFinal.ownerEpoch, 2);
  assert.equal(fx.activeOwner(childFinal).name, "supervisor");
  const parentTerminal = fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === fx.activeOwner(parentHanded).terminalId);
  const childResumed = fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === fx.activeOwner(childHanded).terminalId);
  assert.ok(parentTerminal.argv.includes(`BOTS_TASK_ID=${parent.id}`));
  assert.ok(parentTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(parent.id))}`));
  assert.ok(childResumed.argv.includes(`BOTS_TASK_ID=${child.id}`));
  assert.ok(childResumed.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(child.id))}`));
});

async function handoffBoard(t: TestContext) {
  const { home, second, root } = localFixture(t);
  const third = join(root, "third");
  setupHome({ homeDir: third });
  writeBot(third, "reviewer", {
    description: "Third workspace", taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  const launches: LaunchCall[] = [];
  const { info } = await startServer(t, {
    home, hcEnabled: false, launchExecutor(command) {
      launches.push(command);
      return { status: 0, stdout: JSON.stringify({ target: `t${7300 + launches.length}` }), stderr: "" };
    },
  });
  const post = (path: string, body: unknown) => callJson(info, path, { method: "POST", body });
  const registered = await post("/api/workspaces/register", { home: third });
  assert.equal(registered.status, 200, registered.text);
  return { home, second, third, launches, post };
}

test("native handoffs without cwd follow each new Owner across three workspaces", async t => {
  const { home, second, third, launches, post } = await handoffBoard(t);
  const created = await post("/api/tasks", { title: "Native handoffs", handler: "router", workspace: home });
  assert.equal(created.status, 200, created.text);
  const id = created.task.id;
  assert.equal(created.task.cwd, realpathSync(home));
  for (const [handler, workspace] of [["worker-bot", second], ["reviewer", third]]) {
    const result = await post(`/api/tasks/${id}/handoff`, { handler, workspace });
    assert.equal(result.status, 200, result.text);
    assert.equal(result.task.workspace, home);
    assert.equal(result.task.cwd, workspace);
    const stored = readTask(home, id);
    assert.equal(stored.workspace, home);
    assert.equal(stored.cwd, workspace);
    assert.equal(launches.at(-1)?.home, workspace);
    assert.equal(launches.at(-1)?.cwd, workspace);
  }
});

test("handoff without cwd preserves a borrowed Owner's execution directory, including the task origin", async t => {
  const { home, second, third, launches, post } = await handoffBoard(t);
  const custom = mkdtempSync(join(home, "project-"));
  for (const cwd of [custom, home]) {
    const expected = realpathSync(cwd);
    const created = await post("/api/tasks", { title: "Borrow handler", handler: "worker-bot", workspace: second, cwd });
    assert.equal(created.status, 200, created.text);
    assert.equal(created.task.workspace, home);
    assert.equal(created.task.cwd, expected);
    assert.equal(launches.at(-1)?.home, second);
    const result = await post(`/api/tasks/${created.task.id}/handoff`, { handler: "reviewer", workspace: third });
    assert.equal(result.status, 200, result.text);
    assert.equal(result.task.cwd, expected);
    assert.equal(readTask(home, created.task.id).cwd, expected);
    assert.equal(launches.at(-1)?.home, third);
    assert.equal(launches.at(-1)?.cwd, expected);
  }
});

test("API handoff rejects running workers with structured details, repeats across workspaces and preserves state on failure", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-task-handoff-api-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  writeBot(home, "router", {
    description: "Router", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev"] },
  });
  writeBot(second, "worker-bot", {
    description: "Second workspace", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  const launches: LaunchCall[] = [];
  let failNext = false;
  let concurrentTaskId: string | null = null;
  const launchExecutor = (command: LaunchCall) => {
    launches.push(command);
    if (failNext) {
      failNext = false;
      if (concurrentTaskId) {
        const current = readTask(home, concurrentTaskId);
        writeTask(home, {
          ...current,
          timeline: [...current.timeline, {
            id: "ev-concurrent", taskId: current.id, at: new Date().toISOString(), kind: "message",
            channel: "user", text: "Concurrent follow-up", delivery: "queued", epoch: current.ownerEpoch,
          }],
        });
      }
      return { status: 1, stdout: "", stderr: "launch refused by test" };
    }
    const target = `t${7200 + launches.length}`;
    return { status: 0, stdout: JSON.stringify({ ok: true, target }), stderr: "" };
  };
  const { info } = await startServer(t, { home, hcEnabled: false, env: { ...process.env }, launchExecutor });
  const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(registered.status, 200, registered.text);

  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Handoff api task", prompt: "Cross workspace", handler: "supervisor", workspace: home },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.task;
  const initialOwner = currentTaskOwner(task);
  assert.equal(initialOwner.terminalId, "t7201");
  await useTaskContext(home, initialOwner.terminalId, task.id);
  const runningWorker: TaskWorkerRole = {
    id: "worker-1", role: "worker", kind: "bot", name: "helper", workspace: second,
    terminalId: "t7801", ownerEpoch: 1, status: "running", reportToTerminalId: initialOwner.terminalId,
    assignedAt: new Date().toISOString(),
  };
  writeTask(home, {
    ...task,
    roles: [...task.roles, runningWorker],
    timeline: [...task.timeline, {
      id: "ev-worker-1", taskId: task.id, at: new Date().toISOString(), kind: "worker",
      action: "assigned", workerId: "worker-1", ownerEpoch: 1, name: "helper",
      workspace: second, status: "running",
    }],
  });
  const before = readTask(home, String(task.id));

  const denied = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second },
  });
  assert.equal(denied.status, 409, denied.text);
  assert.equal(denied.json.code, "active_workers");
  assert.ok(typeof denied.json.error === "string");
  assert.match(denied.json.error, /helper/i);
  assert.match(denied.json.error, /force/i);
  assert.equal(Array.isArray(denied.json.activeWorkers), true);
  assert.equal(records(denied.json.activeWorkers)[0].name, "helper");
  assert.deepEqual(readTask(home, String(task.id)), before, "a refused handoff must not touch the stored task");

  const invalidTarget = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: home },
  });
  assert.equal(invalidTarget.status, 404, invalidTarget.text);
  const missingTarget = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: {},
  });
  assert.equal(missingTarget.status, 400, missingTarget.text);
  assert.deepEqual(readTask(home, String(task.id)), before, "failed target validation must preserve ownership");

  assert.equal(readTaskContext(home, initialOwner.terminalId).state, "active");
  invalidateTaskContext(home, initialOwner.terminalId, null);
  assert.equal(readTaskContext(home, initialOwner.terminalId).state, "stale");
  const forced = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second, force: true },
  });
  assert.equal(forced.status, 200, forced.text);
  assert.deepEqual(readTaskContext(home, initialOwner.terminalId), { state: "none" });
  const secondEpoch = forced.task;
  assert.equal(secondEpoch.ownerEpoch, 2);
  assert.equal(secondEpoch.cwd, second);
  assert.equal(launches.at(-1)?.cwd, second);
  assert.equal(secondEpoch.roles.filter(role => role.role === "owner" && role.active).length, 1);
  const secondOwner = currentTaskOwner(secondEpoch);
  assert.equal(secondOwner.name, "worker-bot");
  assert.equal(secondOwner.workspace, second);
  assert.equal(secondOwner.terminalId, "t7202");
  assert.equal(taskWorkers(secondEpoch).find(role => role.id === "worker-1").status, "archived");
  assert.equal(taskWorkers(secondEpoch).find(role => role.id === "worker-1").ownerEpoch, 1);
  assert.equal(taskWorkers(secondEpoch).find(role => role.id === "worker-1").reportToTerminalId, initialOwner.terminalId);
  assert.equal(launches.at(-1)?.home, second);
  assert.ok(launches.at(-1)?.args.includes("--home"));
  assert.equal(launches.at(-1)?.env.BOTS_TASK_ID, task.id);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", String(task.id)));

  const repeat = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "supervisor", workspace: home },
  });
  assert.equal(repeat.status, 200, repeat.text);
  const thirdEpoch = repeat.task;
  assert.equal(thirdEpoch.ownerEpoch, 3);
  assert.equal(thirdEpoch.cwd, home);
  assert.equal(launches.at(-1)?.cwd, home);
  assert.equal(currentTaskOwner(thirdEpoch).name, "supervisor");
  assert.equal(thirdEpoch.roles.filter(role => role.role === "owner").length, 3);
  assert.equal(taskWorkers(thirdEpoch).find(role => role.id === "worker-1").status, "archived");
  assert.equal(taskWorkers(thirdEpoch).find(role => role.id === "worker-1").reportToTerminalId, initialOwner.terminalId);
  assert.deepEqual(
    thirdEpoch.timeline.filter(event => event.kind === "owner").filter(event => event.action === "handoff")
      .map(event => [event.epoch, event.name, event.previousName]),
    [[2, "worker-bot", "supervisor"], [3, "supervisor", "worker-bot"]],
  );
  assert.equal(launches.at(-1)?.home, home);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_ID, task.id);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", String(task.id)));

  const failedTask = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Failed handoff", prompt: "Keep owner", handler: "supervisor", workspace: home },
  });
  assert.equal(failedTask.status, 200, failedTask.text);
  const failedId = String(failedTask.task.id);
  const failedOwner = currentTaskOwner(failedTask.task);
  const failedBefore = readTask(home, failedId);
  await useTaskContext(home, failedOwner.terminalId, failedId);
  failNext = true;
  concurrentTaskId = failedId;
  const failed = await callJson(info, `/api/tasks/${failedId}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second },
  });
  assert.equal(failed.status, 502, failed.text);
  assert.equal(failed.json.code, "launch_failed");
  assert.equal(readTaskContext(home, failedOwner.terminalId).state, "active");
  const failedAfter = readTask(home, failedId);
  assert.equal(failedAfter.ownerEpoch, failedBefore.ownerEpoch);
  assert.equal(failedAfter.status, failedBefore.status);
  assert.deepEqual(
    failedAfter.roles.filter(role => role.role === "owner"),
    failedBefore.roles.filter(role => role.role === "owner"),
    "failed handoff must keep the existing owner binding",
  );
  const currentOwner = currentTaskOwner(failedAfter);
  assert.equal(currentOwner.terminalId, failedOwner.terminalId);
  assert.ok(failedAfter.timeline.some(event => event.kind === "message" && event.text === "Concurrent follow-up"),
    "a failed handoff must not overwrite concurrent task updates");
  assert.ok(failedAfter.timeline.some(event =>
    event.kind === "launch_failed" && event.targetName === "worker-bot" && /launch refused/i.test(event.message)));
  assert.equal(failedAfter.timeline.some(event =>
    event.kind === "owner" && event.action === "handoff"), false);

  const done = await callJson(info, `/api/tasks/${failedId}/done`, { method: "POST", body: { result: "closed" } });
  assert.equal(done.status, 200, done.text);
  assert.deepEqual(readTaskContext(home, failedOwner.terminalId), { state: "none" });
  const handoffDone = await callJson(info, `/api/tasks/${failedId}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second },
  });
  assert.equal(handoffDone.status, 409, handoffDone.text);
  assert.equal(handoffDone.json.code, "done");
});
