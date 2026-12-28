import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { readTask, writeTask } from "../dist/board/store/index.js";
import { setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: "allowed", ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function writeLocalConfig(home: string) {
  const setup = setupHome({ homeDir: home });
  writeFileSync(setup.localConfigFile, `${JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: false },
  }, null, 2)}\n`);
}

function writeRegisteredWorkspaces(home: string, workspaces: string[]) {
  const file = join(home, ".herdr-bots", "runtime", "board", "workspaces.json");
  mkdirSync(join(home, ".herdr-bots", "runtime", "board"), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ workspaces }, null, 2)}\n`);
}

function localFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-handoff-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  writeLocalConfig(home);
  writeLocalConfig(second);
  writeRegisteredWorkspaces(home, [home, second]);
  writeBot(home, "router", {
    description: "Default router", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Resident supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(second, "worker-bot", {
    description: "Second workspace per-task handler",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  writeBot(second, "worker-twin", {
    description: "Second workspace reviewer",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  writeBot(second, "helper", { description: "Worker helper" });
  const baseEnv = fake.env({ ...cleanEnv(process.env), FAKE_HC_RUN_SKIP_EXEC: "1" });
  function cli(args: string[], extra: Record<string, string> = {}) {
    return spawnSync(process.execPath, [BIN, ...args], {
      cwd: root, env: { ...baseEnv, ...extra }, encoding: "utf8", timeout: 30000,
    });
  }
  function taskDir(taskId: string) {
    return join(home, ".herdr-bots", "runtime", "board", "tasks", taskId);
  }
  function ownerEnv(task: Record<string, any>, extra: Record<string, string> = {}) {
    const owner = task.roles.find((role: any) => role.role === "owner" && role.active);
    return {
      HC_TERMINAL_ID: String(owner.terminalId),
      BOTS_CURRENT_BOT: String(owner.name),
      BOTS_CURRENT_MODE: "ro",
      BOTS_TASK_ID: String(task.id),
      BOTS_TASK_DIR: taskDir(String(task.id)),
      HERDR_BOTS_HOME: String(owner.workspace),
      ...extra,
    };
  }
  function workerEnv(taskId: string, terminalId: string, extra: Record<string, string> = {}) {
    return {
      HC_TERMINAL_ID: terminalId,
      BOTS_CURRENT_BOT: "helper",
      BOTS_TASK_ID: taskId,
      BOTS_TASK_DIR: taskDir(taskId),
      HERDR_BOTS_HOME: second,
      ...extra,
    };
  }
  function activeOwner(task: Record<string, any>) {
    return task.roles.find((role: any) => role.role === "owner" && role.active);
  }
  return { root, fake, home, second, cli, taskDir, ownerEnv, workerEnv, activeOwner };
}

test("repeated cross-workspace handoffs keep one owner, guard running workers and preserve old report paths", t => {
  const fx = localFixture(t);
  const created = fx.cli([
    "task", "create", "--home", fx.home, "--title", "Cross repo work", "--prompt", "Follow through", "--json",
  ]);
  assert.equal(created.status, 0, created.stderr);
  let task = JSON.parse(created.stdout) as Record<string, any>;
  const routerOwner = fx.activeOwner(task);
  assert.equal(routerOwner.name, "router");
  assert.equal(routerOwner.workspace, fx.home);
  const routerTerminalId = String(routerOwner.terminalId);
  assert.ok(routerTerminalId);
  fx.fake.update((state: { terminals: Array<Record<string, any>> }) => {
    const terminal = state.terminals.find(entry => entry.address === routerOwner.terminalId);
    if (terminal) terminal.name = "router-owner";
  });

  const toSecond = fx.cli([
    "task", "handoff", "worker-bot", "--workspace", fx.second, "--task-id", String(task.id), "--json",
  ], { ...fx.ownerEnv(task), HERDR_BOTS_HOME: fx.home });
  assert.equal(toSecond.status, 0, toSecond.stderr);
  task = JSON.parse(toSecond.stdout) as Record<string, any>;
  assert.equal(task.ownerEpoch, 2);
  const secondOwner = fx.activeOwner(task);
  assert.equal(secondOwner.name, "worker-bot");
  assert.equal(secondOwner.workspace, fx.second);
  const secondTerminalId = String(secondOwner.terminalId);
  assert.ok(secondTerminalId);
  assert.notEqual(secondTerminalId, routerTerminalId);
  const firstHandoff = task.timeline.find((event: any) => event.kind === "owner" && event.action === "handoff" && event.epoch === 2);
  assert.equal(firstHandoff?.workspace, fx.second);
  assert.equal(firstHandoff?.detached, true);
  assert.ok(task.timeline.some((event: any) => event.kind === "owner" && event.action === "detached" && event.epoch === 1));
  const secondTerminal = fx.fake.readState().terminals.find((entry: any) => entry.address === secondTerminalId);
  assert.ok(secondTerminal.argv.includes(`BOTS_TASK_ID=${task.id}`), String(secondTerminal.argv));
  assert.ok(secondTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`), String(secondTerminal.argv));
  assert.equal(secondTerminal.labels.task, task.id);

  const dispatched = fx.cli([
    "run", "helper", "--home", fx.second, "--cwd", fx.root, "--no-board", "--bg", "--async",
    "--task", "Worker slice", "--task-id", String(task.id), "--name", "worker-old", "--json",
  ], fx.ownerEnv(task));
  assert.equal(dispatched.status, 0, dispatched.stderr);
  const workerTarget = String(JSON.parse(dispatched.stdout).target);
  let withWorker = readTask(fx.home, String(task.id));
  const worker = withWorker.roles.find((role: any) => role.role === "worker" && role.terminalId === workerTarget);
  assert.ok(worker);
  assert.equal(worker.ownerEpoch, 2);
  assert.equal(worker.reportToTerminalId, secondTerminalId);
  assert.equal(worker.status, "running");

  fx.fake.update((state: { terminals: Array<Record<string, any>> }) => {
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
  task = JSON.parse(toSupervisor.stdout) as Record<string, any>;
  assert.equal(task.ownerEpoch, 3);
  const finalOwner = fx.activeOwner(task);
  assert.equal(finalOwner.name, "supervisor");
  assert.equal(finalOwner.workspace, fx.home);
  const owners = task.roles.filter((role: any) => role.role === "owner");
  assert.deepEqual(owners.map((role: any) => [role.epoch, role.active, role.workspace]), [
    [1, false, fx.home], [2, false, fx.second], [3, true, fx.home],
  ]);
  const handoffs = task.timeline.filter((event: any) => event.kind === "owner" && event.action === "handoff");
  assert.deepEqual(handoffs.map((event: any) => [event.epoch, event.name, event.previousName]), [
    [2, "worker-bot", "router"], [3, "supervisor", "worker-bot"],
  ]);
  const archived = task.roles.find((role: any) => role.role === "worker" && role.id === worker.id);
  assert.equal(archived.status, "archived");
  assert.equal(archived.ownerEpoch, 2);
  assert.equal(archived.reportToTerminalId, secondTerminalId);
  assert.ok(archived.endedAt);
  const finalTerminal = fx.fake.readState().terminals.find((entry: any) => entry.address === finalOwner.terminalId);
  assert.ok(finalTerminal.argv.includes(`BOTS_TASK_ID=${task.id}`));
  assert.ok(finalTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`));
  assert.ok(finalTerminal.argv.join(" ").includes("supervisor"));

  // Late report from the archived epoch still reaches its original starter, not the new owner.
  const oldReport = fx.cli(["reply", "--result", "Old epoch finished", "--json"], fx.workerEnv(String(task.id), workerTarget));
  assert.equal(oldReport.status, 0, oldReport.stderr);
  const receipt = JSON.parse(oldReport.stdout) as Record<string, any>;
  assert.equal(receipt.kind, "result");
  assert.equal(receipt.to, secondTerminalId);
  const delivered = fx.fake.logs().filter((entry: any) => entry.cmd === "send-delivered" && entry.target === secondTerminalId);
  assert.ok(delivered.some((entry: any) => /^\[RESULT\]/.test(entry.text) && entry.text.includes("Old epoch finished")));
  assert.equal(delivered.some((entry: any) => entry.target === finalOwner.terminalId && entry.text.includes("Old epoch finished")), false);
  const afterLate = readTask(fx.home, String(task.id));
  assert.equal(afterLate.ownerEpoch, 3);
  assert.equal(afterLate.timeline.some((event: any) => event.kind === "reply" && event.text === "Old epoch finished"), false);
  const stillArchived = afterLate.roles.find((role: any) => role.role === "worker" && role.id === worker.id);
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
  const afterFollowup = JSON.parse(followup.stdout) as Record<string, any>;
  assert.equal(afterFollowup.timeline.at(-1).delivery, "delivered");
  const followupLog = fx.fake.logs().filter((entry: any) =>
    entry.cmd === "send-delivered" && entry.text.includes("Current owner please continue"));
  assert.deepEqual(followupLog.map((entry: any) => entry.target), [finalOwner.terminalId]);
  assert.equal(followupLog.some((entry: any) => entry.target === secondTerminalId), false);

  fx.fake.update((state: { terminals: Array<Record<string, any>> }) => {
    const terminal = state.terminals.find(entry => entry.address === finalOwner.terminalId);
    if (terminal) terminal.state = "finished";
  });
  const offline = fx.cli([
    "task", "followup", "--home", fx.home, "--task-id", String(task.id), "--message", "Offline owner please continue", "--json",
  ], { FAKE_HC_STATE: fx.fake.stateFile, FAKE_HC_LOG: fx.fake.logFile });
  assert.equal(offline.status, 0, offline.stderr);
  const resumed = JSON.parse(offline.stdout) as Record<string, any>;
  assert.equal(resumed.ownerEpoch, 3);
  const resumedOwner = fx.activeOwner(resumed);
  assert.equal(resumedOwner.name, "supervisor");
  assert.equal(resumedOwner.workspace, fx.home);
  assert.notEqual(resumedOwner.terminalId, finalOwner.terminalId);
  assert.ok(resumed.timeline.some((event: any) =>
    event.kind === "owner" && event.action === "resumed" && event.epoch === 3 && event.name === "supervisor"));
  const resumedMessage = resumed.timeline.find((event: any) =>
    event.kind === "message" && event.channel === "user" && event.text === "Offline owner please continue");
  assert.equal(resumedMessage?.delivery, "resumed");
  const resumeTerminal = fx.fake.readState().terminals.find((entry: any) => entry.address === resumedOwner.terminalId);
  assert.ok(resumeTerminal.argv.includes(`BOTS_TASK_ID=${task.id}`));
  assert.ok(resumeTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`));
  assert.ok(resumeTerminal.argv.join(" ").includes("supervisor"));
});

test("router splits cross-workspace subtasks that hand off independently and detach after handoff", t => {
  const fx = localFixture(t);
  const created = fx.cli([
    "task", "create", "--home", fx.home, "--title", "Parent routing", "--prompt", "Split work", "--json",
  ]);
  assert.equal(created.status, 0, created.stderr);
  const parent = JSON.parse(created.stdout) as Record<string, any>;
  const parentOwner = fx.activeOwner(parent);
  fx.fake.update((state: { terminals: Array<Record<string, any>> }) => {
    const terminal = state.terminals.find(entry => entry.address === parentOwner.terminalId);
    if (terminal) terminal.name = "parent-router";
  });

  const childCreated = fx.cli([
    "task", "create", "--home", fx.home, "--title", "Child repo work", "--prompt", "Independent child",
    "--handler", "worker-twin", "--workspace", fx.second, "--parent-task-id", String(parent.id), "--json",
  ], fx.ownerEnv(parent));
  assert.equal(childCreated.status, 0, childCreated.stderr);
  const child = JSON.parse(childCreated.stdout) as Record<string, any>;
  assert.equal(child.parentTaskId, parent.id);
  assert.equal(child.workspace, fx.home);
  assert.equal(fx.activeOwner(child).name, "worker-twin");
  assert.equal(fx.activeOwner(child).workspace, fx.second);
  assert.equal(child.timeline.some((event: any) => event.kind === "owner" && event.name === "router"), false);
  const parentAfterChild = readTask(fx.home, String(parent.id));
  assert.ok(parentAfterChild.subtasks.includes(child.id));
  assert.ok(parentAfterChild.timeline.some((event: any) =>
    event.kind === "subtask" && event.childTaskId === child.id && event.workspace === fx.home));
  assert.equal(parentAfterChild.ownerEpoch, 1);

  const childTerminalId = fx.activeOwner(child).terminalId;
  fx.fake.update((state: { terminals: Array<Record<string, any>> }) => {
    const terminal = state.terminals.find(entry => entry.address === childTerminalId);
    if (terminal) terminal.name = "child-owner";
  });
  const childHandoff = fx.cli([
    "task", "handoff", "supervisor", "--workspace", fx.home, "--task-id", String(child.id), "--json",
  ], fx.ownerEnv(child));
  assert.equal(childHandoff.status, 0, childHandoff.stderr);
  const childHanded = JSON.parse(childHandoff.stdout) as Record<string, any>;
  assert.equal(childHanded.ownerEpoch, 2);
  assert.equal(fx.activeOwner(childHanded).name, "supervisor");
  assert.equal(childHanded.parentTaskId, parent.id);

  const parentHandoff = fx.cli([
    "task", "handoff", "worker-bot", "--workspace", fx.second, "--task-id", String(parent.id), "--json",
  ], fx.ownerEnv(parent));
  assert.equal(parentHandoff.status, 0, parentHandoff.stderr);
  const parentHanded = JSON.parse(parentHandoff.stdout) as Record<string, any>;
  assert.equal(parentHanded.ownerEpoch, 2);
  assert.equal(fx.activeOwner(parentHanded).name, "worker-bot");
  assert.equal(fx.activeOwner(parentHanded).workspace, fx.second);
  assert.ok(parentHanded.timeline.some((event: any) =>
    event.kind === "owner" && event.action === "detached" && event.epoch === 1 && event.name === "router"));
  assert.deepEqual(parentHanded.subtasks, [child.id]);

  const childFinal = readTask(fx.home, String(child.id));
  assert.equal(childFinal.ownerEpoch, 2);
  assert.equal(fx.activeOwner(childFinal).name, "supervisor");
  const parentTerminal = fx.fake.readState().terminals.find((entry: any) => entry.address === fx.activeOwner(parentHanded).terminalId);
  const childResumed = fx.fake.readState().terminals.find((entry: any) => entry.address === fx.activeOwner(childHanded).terminalId);
  assert.ok(parentTerminal.argv.includes(`BOTS_TASK_ID=${parent.id}`));
  assert.ok(parentTerminal.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(parent.id))}`));
  assert.ok(childResumed.argv.includes(`BOTS_TASK_ID=${child.id}`));
  assert.ok(childResumed.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(child.id))}`));
});

interface LaunchCall {
  entry: string;
  args: readonly string[];
  home: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller: BoardServerController = createBoardServer({ host: "127.0.0.1", port: 0, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

async function callJson(
  info: { url: string; token: string }, path: string, init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${info.url}${path}`, { method: init.method ?? "GET", headers, ...(body ? { body } : {}) });
  const text = await response.text();
  return { status: response.status, json: JSON.parse(text) as Record<string, any>, text };
}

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
  const task = created.json as Record<string, any>;
  const initialOwner = task.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(initialOwner.terminalId, "t7201");
  const runningWorker = {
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
  } as any);
  const before = readTask(home, String(task.id));

  const denied = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second },
  });
  assert.equal(denied.status, 409, denied.text);
  assert.equal(denied.json.code, "active_workers");
  assert.match(denied.json.error, /helper/i);
  assert.match(denied.json.error, /force/i);
  assert.equal(Array.isArray(denied.json.activeWorkers), true);
  assert.equal(denied.json.activeWorkers[0].name, "helper");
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

  const forced = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second, force: true },
  });
  assert.equal(forced.status, 200, forced.text);
  const secondEpoch = forced.json as Record<string, any>;
  assert.equal(secondEpoch.ownerEpoch, 2);
  assert.equal(secondEpoch.roles.filter((role: any) => role.role === "owner" && role.active).length, 1);
  const secondOwner = secondEpoch.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(secondOwner.name, "worker-bot");
  assert.equal(secondOwner.workspace, second);
  assert.equal(secondOwner.terminalId, "t7202");
  assert.equal(secondEpoch.roles.find((role: any) => role.id === "worker-1").status, "archived");
  assert.equal(secondEpoch.roles.find((role: any) => role.id === "worker-1").ownerEpoch, 1);
  assert.equal(secondEpoch.roles.find((role: any) => role.id === "worker-1").reportToTerminalId, initialOwner.terminalId);
  assert.equal(launches.at(-1)?.home, second);
  assert.ok(launches.at(-1)?.args.includes("--home"));
  assert.equal(launches.at(-1)?.env.BOTS_TASK_ID, task.id);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", String(task.id)));

  const repeat = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "supervisor", workspace: home },
  });
  assert.equal(repeat.status, 200, repeat.text);
  const thirdEpoch = repeat.json as Record<string, any>;
  assert.equal(thirdEpoch.ownerEpoch, 3);
  assert.equal(thirdEpoch.roles.find((role: any) => role.role === "owner" && role.active).name, "supervisor");
  assert.equal(thirdEpoch.roles.filter((role: any) => role.role === "owner").length, 3);
  assert.equal(thirdEpoch.roles.find((role: any) => role.id === "worker-1").status, "archived");
  assert.equal(thirdEpoch.roles.find((role: any) => role.id === "worker-1").reportToTerminalId, initialOwner.terminalId);
  assert.deepEqual(
    thirdEpoch.timeline.filter((event: any) => event.kind === "owner" && event.action === "handoff")
      .map((event: any) => [event.epoch, event.name, event.previousName]),
    [[2, "worker-bot", "supervisor"], [3, "supervisor", "worker-bot"]],
  );
  assert.equal(launches.at(-1)?.home, home);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_ID, task.id);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", String(task.id)));

  const failedTask = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Failed handoff", prompt: "Keep owner", handler: "supervisor", workspace: home },
  });
  assert.equal(failedTask.status, 200, failedTask.text);
  const failedId = String(failedTask.json.id);
  const failedOwner = failedTask.json.roles.find((role: any) => role.role === "owner" && role.active);
  const failedBefore = readTask(home, failedId);
  failNext = true;
  concurrentTaskId = failedId;
  const failed = await callJson(info, `/api/tasks/${failedId}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second },
  });
  assert.equal(failed.status, 502, failed.text);
  assert.equal(failed.json.code, "launch_failed");
  const failedAfter = readTask(home, failedId);
  assert.equal(failedAfter.ownerEpoch, failedBefore.ownerEpoch);
  assert.equal(failedAfter.status, failedBefore.status);
  assert.deepEqual(
    failedAfter.roles.filter((role: any) => role.role === "owner"),
    failedBefore.roles.filter((role: any) => role.role === "owner"),
    "failed handoff must keep the existing owner binding",
  );
  const currentOwner = failedAfter.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(currentOwner.terminalId, failedOwner.terminalId);
  assert.ok(failedAfter.timeline.some((event: any) => event.kind === "message" && event.text === "Concurrent follow-up"),
    "a failed handoff must not overwrite concurrent task updates");
  assert.ok(failedAfter.timeline.some((event: any) =>
    event.kind === "launch_failed" && event.targetName === "worker-bot" && /launch refused/i.test(event.message)));
  assert.equal(failedAfter.timeline.some((event: any) =>
    event.kind === "owner" && event.action === "handoff"), false);

  const done = await callJson(info, `/api/tasks/${failedId}/done`, { method: "POST", body: { result: "closed" } });
  assert.equal(done.status, 200, done.text);
  const handoffDone = await callJson(info, `/api/tasks/${failedId}/handoff`, {
    method: "POST", body: { handler: "worker-bot", workspace: second },
  });
  assert.equal(handoffDone.status, 409, handoffDone.text);
  assert.equal(handoffDone.json.code, "done");
});
