import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "@herdr-bots/board/server";
import { createTaskRecord, readTask, validateTaskRecord, writeTask } from "@herdr-bots/board/store";
import { buildLaunchPlan, setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>(resolvePromise => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd, env, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: true, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-tasks-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  writeBot(home, "router", {
    description: "Default router", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Resident supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(second, "worker-bot", {
    description: "Second workspace handler",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  writeBot(second, "router", {
    description: "Second router",
    taskHandler: { session: "resident", capabilities: ["routing"] },
  });
  const env = (extra: Record<string, string> = {}) => fake.env({ ...cleanEnv(), ...extra });
  return { root, home, second, fake, env };
}

interface LaunchCall {
  entry: string;
  args: readonly string[];
  home: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller: BoardServerController = createBoardServer({
    host: "127.0.0.1", port: 0, ...options,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

async function callJson(info: { url: string; token: string }, path: string, init: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { Authorization: `Bearer ${info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${info.url}${path}`, { method: init.method ?? "GET", headers, ...(body !== undefined ? { body } : {}) });
  const text = await response.text();
  return { status: response.status, json: JSON.parse(text) as Record<string, any>, text };
}

test("CLI and Board require a named handler and treat router like other handlers", async t => {
  const { home, second, env } = fixture(t);
  const launches: LaunchCall[] = [];
  const launchExecutor = (command: LaunchCall) => {
    launches.push(command);
    return { status: 0, stdout: JSON.stringify({ ok: true, target: `t${7000 + launches.length}` }), stderr: "" };
  };
  const { info } = await startServer(t, { home, hcEnabled: false, env: env(), launchExecutor });
  const reg = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(reg.status, 200, reg.text);

  for (const args of [[], ["--handler", "   "]]) {
    const rejected = await runCli(["task", "create", "--home", home, "--title", "No handler", ...args], home, env());
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /--handler/);
  }
  assert.deepEqual((await callJson(info, "/api/tasks")).json.tasks, []);
  assert.equal(launches.length, 0);

  const created = await runCli([
    "task", "create", "--home", home, "--title", "Fix routing", "--prompt", "Please fix it",
    "--handler", "router", "--workspace", home, "--json",
  ], home, env());
  assert.equal(created.status, 0, created.stderr);
  const routed = JSON.parse(created.stdout) as Record<string, any>;
  assert.equal(routed.title, "Fix routing");
  assert.equal(routed.status, "working");
  assert.equal(routed.timeline[0].kind, "created");
  assert.ok(!("route" in routed.timeline[0]));
  assert.throws(() => validateTaskRecord({ ...routed, status: "routing" }), /status/);
  assert.equal(routed.ownerEpoch, 1);
  const owner = routed.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(owner.name, "router");
  assert.equal(owner.workspace, home);
  assert.equal(owner.terminalId, "t7001");
  assert.ok(routed.timeline.some((event: any) => event.kind === "owner" && event.name === "router" && event.taskId === routed.id));
  assert.equal(launches.length, 1);
  assert.equal(launches[0].env.BOTS_TASK_ID, routed.id);
  assert.equal(launches[0].env.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", routed.id));
  assert.ok(existsSync(launches[0].env.BOTS_TASK_DIR!));
  assert.ok(launches[0].args.includes("--task-id"));
  assert.ok(launches[0].args.includes(routed.id));

  const apiShow = await callJson(info, `/api/tasks/${routed.id}`);
  assert.equal(apiShow.status, 200, apiShow.text);
  assert.equal(apiShow.json.id, routed.id);
  const cliShow = await runCli(["task", "show", routed.id, "--home", home, "--json"], home, env());
  assert.equal(cliShow.status, 0, cliShow.stderr);
  assert.deepEqual(JSON.parse(cliShow.stdout), apiShow.json);
  const cliShowText = await runCli(["task", "show", routed.id, "--home", home], home, env());
  assert.equal(cliShowText.status, 0, cliShowText.stderr);
  const removedCreate = await callJson(info, "/api/tasks/create", { method: "POST", body: { title: "Dead route" } });
  assert.deepEqual({
    createStatus: removedCreate.status,
    hasTaskDir: cliShowText.stdout.includes(
      `taskDir:    ${join(home, ".herdr-bots", "runtime", "board", "tasks", routed.id)}`,
    ),
  }, { createStatus: 405, hasTaskDir: true }, cliShowText.stdout);

  const direct = await runCli([
    "task", "create", "--home", home, "--title", "Second repo review",
    "--handler", "worker-bot", "--workspace", second, "--prompt", "Review it", "--json",
  ], home, env());
  assert.equal(direct.status, 0, direct.stderr);
  const directTask = JSON.parse(direct.stdout) as Record<string, any>;
  assert.equal(directTask.status, "working");
  assert.equal(directTask.roles.filter((role: any) => role.role === "owner").length, 1);
  assert.equal(directTask.roles.find((role: any) => role.role === "owner").name, "worker-bot");
  assert.equal(directTask.roles.find((role: any) => role.role === "owner").workspace, second);
  assert.equal(directTask.timeline.some((event: any) => event.kind === "owner" && event.name === "router"), false);
  assert.equal(launches.length, 2);
  assert.equal(launches[1].env.BOTS_TASK_ID, directTask.id);

  const child = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Cross-repo child", workspace: second, handler: "worker-bot", parentTaskId: routed.id },
  });
  assert.equal(child.status, 200, child.text);
  const parent = await callJson(info, `/api/tasks/${routed.id}`);
  assert.ok(parent.json.subtasks.includes(child.json.id));
  assert.ok(parent.json.timeline.some((event: any) => event.kind === "subtask" && event.childTaskId === child.json.id));

  const ambiguous = await runCli([
    "task", "create", "--home", home, "--title", "Ambiguous", "--handler", "router", "--json",
  ], home, env());
  assert.notEqual(ambiguous.status, 0);
  assert.match(ambiguous.stderr, /workspace/i);

  const ls = await runCli(["task", "ls", "--home", home, "--json"], home, env());
  assert.equal(ls.status, 0, ls.stderr);
  const list = JSON.parse(ls.stdout) as Array<Record<string, any>>;
  assert.deepEqual(list.map(entry => entry.id).sort(), [routed.id, directTask.id, child.json.id].sort());
});

test("task state machine enforces owner permissions, handoff epochs, replies, done and runtime validation", async t => {
  const { home, second, env } = fixture(t);
  const launches: LaunchCall[] = [];
  const launchExecutor = (command: LaunchCall) => {
    launches.push(command);
    return { status: 0, stdout: JSON.stringify({ ok: true, target: `t${7100 + launches.length}` }), stderr: "" };
  };
  const { info } = await startServer(t, { home, hcEnabled: false, env: env(), launchExecutor });
  const reg = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(reg.status, 200, reg.text);
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { handler: "router", workspace: home, title: "Handoff flow", prompt: "Do the thing" },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.json;

  const wrongActor = await runCli([
    "task", "reply", "--home", home, "--task-id", String(task.id), "--result", "nope", "--json",
  ], home, env({ HC_TERMINAL_ID: "t9999", BOTS_CURRENT_BOT: "intruder" }));
  assert.notEqual(wrongActor.status, 0);
  assert.match(wrongActor.stderr, /owner|permission|unauthorized/i);

  const workerDenied = await runCli([
    "task", "done", "--home", home, "--task-id", String(task.id), "--json",
  ], home, env({ HC_TERMINAL_ID: "t1111", BOTS_CURRENT_BOT: "worker", BOTS_CURRENT_ROLE: "worker" }));
  assert.notEqual(workerDenied.status, 0);

  const unverifiedAgent = await runCli([
    "task", "done", "--home", home, "--task-id", String(task.id), "--json",
  ], home, env({ BOTS_CURRENT_BOT: "router" }));
  assert.notEqual(unverifiedAgent.status, 0);

  const ownerTerminal = task.roles.find((role: any) => role.role === "owner" && role.active).terminalId;
  const ownerReply = await runCli([
    "task", "reply", "--home", home, "--task-id", String(task.id), "--result", "Routing confirmed", "--json",
  ], home, env({ HC_TERMINAL_ID: String(ownerTerminal), BOTS_CURRENT_BOT: "router" }));
  assert.equal(ownerReply.status, 0, ownerReply.stderr);
  const replied = JSON.parse(ownerReply.stdout) as Record<string, any>;
  assert.ok(replied.timeline.some((event: any) => event.kind === "reply" && event.text === "Routing confirmed"));

  const oldOwnerTerminal = ownerTerminal;
  const handoff = await runCli([
    "task", "handoff", "supervisor", "--home", home, "--workspace", home, "--task-id", String(task.id), "--json",
  ], home, env({ HC_TERMINAL_ID: String(ownerTerminal), BOTS_CURRENT_BOT: "router" }));
  assert.equal(handoff.status, 0, handoff.stderr);
  const handed = JSON.parse(handoff.stdout) as Record<string, any>;
  assert.equal(handed.ownerEpoch, 2);
  const owners = handed.roles.filter((role: any) => role.role === "owner");
  assert.equal(owners.filter((role: any) => role.active).length, 1);
  assert.equal(owners.find((role: any) => role.active).name, "supervisor");
  assert.equal(owners.find((role: any) => role.epoch === 1).active, false);
  assert.ok(handed.timeline.some((event: any) => event.kind === "owner" && event.action === "handoff" && event.epoch === 2));
  assert.equal(launches.at(-1)?.env.BOTS_TASK_ID, task.id);
  assert.equal(launches.at(-1)?.env.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", String(task.id)));

  const staleOwner = await runCli([
    "task", "done", "--home", home, "--task-id", String(task.id), "--json",
  ], home, env({ HC_TERMINAL_ID: String(oldOwnerTerminal), BOTS_CURRENT_BOT: "router" }));
  assert.notEqual(staleOwner.status, 0);

  const staleList = await runCli(["task", "ls", "--home", home, "--json"], home, env({ HC_TERMINAL_ID: oldOwnerTerminal, BOTS_CURRENT_BOT: "router" }));
  assert.deepEqual(JSON.parse(staleList.stdout), [], staleList.stderr);
  const worker = {
    id: "worker-1", role: "worker", kind: "bot", name: "worker-bot", workspace: home,
    terminalId: "t1111", ownerEpoch: 2, status: "running", assignedAt: new Date().toISOString(),
  };
  const withWorker = { ...handed, roles: [...handed.roles, worker] };
  writeTask(home, withWorker as any);
  for (const hcTerminalId of [oldOwnerTerminal, worker.terminalId]) {
    const denied = await callJson(info, `/api/tasks/${task.id}/reply`, {
      method: "POST", body: { actor: { agent: true, hcTerminalId }, message: "Not the current owner" },
    });
    assert.equal(denied.status, 403, denied.text);
  }
  const current = await callJson(info, `/api/tasks/${task.id}/reply`, {
    method: "POST", body: { actor: { agent: true, hcTerminalId: "t7102" }, message: "Taking over" },
  });
  assert.equal(current.status, 200, current.text);
  assert.partialDeepStrictEqual(current.json.timeline.at(-1), {
    kind: "message", channel: "owner", epoch: 2, name: "supervisor", terminalId: "t7102",
  });
  const blocked = await runCli([
    "task", "handoff", "worker-bot", "--home", home, "--workspace", second, "--task-id", String(task.id), "--json",
  ], home, env());
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /worker|force/i);
  assert.equal(readTask(home, String(task.id)).ownerEpoch, 2);

  const forced = await runCli([
    "task", "handoff", "worker-bot", "--home", home, "--workspace", second, "--task-id", String(task.id), "--force", "--json",
  ], home, env());
  assert.equal(forced.status, 0, forced.stderr);
  const forcedTask = JSON.parse(forced.stdout) as Record<string, any>;
  assert.equal(forcedTask.ownerEpoch, 3);
  const archived = forcedTask.roles.find((role: any) => role.role === "worker" && role.id === "worker-1");
  assert.equal(archived.status, "archived");
  assert.equal(archived.ownerEpoch, 2);

  const done = await runCli(["task", "done", "--home", home, "--task-id", String(task.id), "--result", "Complete", "--json"], home, env());
  assert.equal(done.status, 0, done.stderr);
  const doneTask = JSON.parse(done.stdout) as Record<string, any>;
  assert.equal(doneTask.status, "done");
  assert.ok(doneTask.timeline.some((event: any) => event.kind === "done"));
  const afterDone = await runCli([
    "task", "reply", "--home", home, "--task-id", String(task.id), "--result", "late", "--json",
  ], home, env());
  assert.notEqual(afterDone.status, 0);

  const corrupt = { ...doneTask, ownerEpoch: 7 };
  assert.throws(() => writeTask(home, corrupt as any), /owner/i);
  const twoOwners = {
    ...doneTask,
    roles: [
      ...doneTask.roles.filter((role: any) => role.role !== "owner"),
      { ...doneTask.roles.find((role: any) => role.role === "owner" && role.active), id: "owner-x", epoch: 4, active: true },
    ],
  };
  assert.throws(() => writeTask(home, twoOwners as any), /owner/i);
});

test("task record validation narrows event fields strictly and rejects malformed delivery", async t => {
  const { home, env } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: env(),
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7150" }), stderr: "" }),
  });
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { handler: "router", title: "Validation task" } });
  assert.equal(created.status, 200, created.text);
  const task = readTask(home, String(created.json.id));
  const now = new Date().toISOString();
  const message = {
    id: "ev-msg-1", taskId: task.id, at: now, kind: "message",
    channel: "user", text: "Follow up", delivery: "delivered",
  };
  const valid = { ...task, timeline: [...task.timeline, message] };
  assert.doesNotThrow(() => validateTaskRecord(valid));
  for (const delivery of [["delivered"], { state: "delivered" }, "bogus", 7, null]) {
    const malformed = {
      ...valid,
      timeline: [...task.timeline, { ...message, id: "ev-msg-bad", delivery }],
    };
    assert.throws(() => validateTaskRecord(malformed), /delivery/, JSON.stringify(delivery));
  }
  assert.throws(() => validateTaskRecord({ ...valid, source: "unknown" }), /source/);
});

test("Owner messages preserve working and waiting status and persist the sending identity", async t => {
  const { home, env } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: env(),
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7410" }), stderr: "" }),
  });
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { handler: "router", title: "Progress" } });
  assert.equal(created.status, 200, created.text);
  const id = created.json.id;
  const actor = { hcTerminalId: "t7410", agent: true };
  const reply = (body: object) => callJson(info, `/api/tasks/${id}/reply`, { method: "POST", body: { actor, ...body } });
  for (const status of ["working", "waiting"]) {
    if (status === "waiting") {
      const blocked = await reply({ blocked: "Need input" });
      assert.equal(blocked.json.status, "waiting");
      assert.ok(readTask(home, id).timeline.some(event => event.kind === "reply" && event.outcome === "blocked"));
    }
    const before = readTask(home, id);
    const message = `Update while ${status}\nNext step`;
    const response = await reply({ message });
    assert.equal(response.status, 200, response.text);
    assert.equal(response.json.status, status);
    const saved = readTask(home, id);
    assert.equal(saved.status, status);
    assert.equal(saved.timeline.length, before.timeline.length + 1);
    assert.partialDeepStrictEqual(saved.timeline.at(-1), {
      kind: "message", channel: "owner", name: "router", terminalId: "t7410", epoch: 1, text: message,
    });
  }
  const result = await reply({ result: "Delivered" });
  assert.equal(result.json.status, "working");
  assert.ok(readTask(home, id).timeline.some(event => event.kind === "reply" && event.outcome === "result"));
});

test("Owner messages reject humans, invalid text, ambiguous replies and closed tasks without writing", async t => {
  const { home, env } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: env(),
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7411" }), stderr: "" }),
  });
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { handler: "router", title: "Guards" } });
  assert.equal(created.status, 200, created.text);
  const path = `/api/tasks/${created.json.id}`;
  const actor = { agent: true, hcTerminalId: "t7411" };
  const post = (body: object) => callJson(info, `${path}/reply`, { method: "POST", body });
  for (const identity of [undefined, { human: true }, { agent: true, hcTerminalId: "t9001" }]) {
    const denied = await post({ actor: identity, message: "No" });
    assert.equal(denied.status, 403, denied.text);
  }
  for (const message of ["  \n ", "\0", 123, null, "a".repeat(20001)]) {
    const invalid = await post({ actor, message });
    assert.equal(invalid.status, 400, invalid.text);
  }
  for (const conflict of [{ result: "ok" }, { blocked: "reason" }, { text: "alias" }]) {
    const mixed = await post({ actor, message: "Ambiguous", ...conflict });
    assert.equal(mixed.status, 400, mixed.text);
  }
  assert.deepEqual(readTask(home, created.json.id).timeline, created.json.timeline);
  const done = await callJson(info, `${path}/done`, { method: "POST", body: { actor } });
  assert.equal(done.status, 200, done.text);
  const late = await post({ actor, message: "Too late" });
  assert.equal(late.status, 409, late.text);
  assert.deepEqual(readTask(home, created.json.id).timeline, done.json.timeline);
});

test("task API rejects malformed explicit actors and never downgrades unmatched agents to human", async t => {
  const { home, env } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: env(),
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7410" }), stderr: "" }),
  });
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { handler: "router", title: "Actor guard" } });
  assert.equal(created.status, 200, created.text);
  const task = created.json;
  const owner = (task.roles as Array<Record<string, any>>).find(role => role.role === "owner" && role.active);
  const path = `/api/tasks/${String(task.id)}/reply`;
  const malformedActors: unknown[] = [
    {}, null, [], "human",
    { agent: false }, { human: false }, { agent: "yes" }, { human: 1 },
    { agent: true }, { hcTerminalId: "t7410" },
    { human: true, extra: true }, { agent: true, human: true, hcTerminalId: "t7410" },
    { agent: true, hcTerminalId: 42 }, { agent: true, hcTerminalId: "" },
  ];
  for (const actor of malformedActors) {
    const response = await callJson(info, path, { method: "POST", body: { result: "nope", actor } });
    assert.equal(response.status, 400, `${JSON.stringify(actor)} -> ${response.text}`);
  }
  const unmatched = await callJson(info, path, {
    method: "POST", body: { result: "nope", actor: { hcTerminalId: "t9999", agent: true } },
  });
  assert.equal(unmatched.status, 403, unmatched.text);
  assert.equal(readTask(home, String(task.id)).timeline.some((event: any) =>
    event.kind === "reply" && event.text === "nope"), false);

  const matched = await callJson(info, path, {
    method: "POST", body: { result: "owner ok", actor: { hcTerminalId: owner.terminalId, agent: true } },
  });
  assert.equal(matched.status, 200, matched.text);
  const human = await callJson(info, `/api/tasks/${String(task.id)}/followup`, {
    method: "POST", body: { message: "UI follow-up" },
  });
  assert.equal(human.status, 200, human.text);
  const explicitHuman = await callJson(info, path, {
    method: "POST", body: { result: "human ok", actor: { human: true } },
  });
  assert.equal(explicitHuman.status, 200, explicitHuman.text);
});

test("user follow-up reaches the live owner and offline owners are relaunched with a timeline event", async t => {
  const { home, env, fake } = fixture(t);
  const launches: LaunchCall[] = [];
  const launchExecutor = (command: LaunchCall) => {
    launches.push(command);
    return { status: 0, stdout: JSON.stringify({ ok: true, target: `t${7200 + launches.length}` }), stderr: "" };
  };
  const { info } = await startServer(t, { home, hcEnabled: true, env: env({ FAKE_HC_CONNECT_FAIL: "1" }), launchExecutor });
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { handler: "router", title: "Follow up", prompt: "Start" } });
  assert.equal(created.status, 200, created.text);
  const task = created.json;

  const offline = await callJson(info, `/api/tasks/${task.id}/followup`, {
    method: "POST", body: { message: "Please continue" },
  });
  assert.equal(offline.status, 200, offline.text);
  const resumed = offline.json;
  assert.equal(resumed.id, task.id);
  assert.equal(resumed.ownerEpoch, 1);
  assert.equal(launches.length, 2);
  const resumedOwner = resumed.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(resumedOwner.terminalId, "t7202");
  assert.ok(resumed.timeline.some((event: any) => event.kind === "message" && event.channel === "user" && event.text === "Please continue"));
  assert.ok(resumed.timeline.some((event: any) => event.kind === "owner" && event.action === "resumed" && event.taskId === task.id));

  fake.update((state: { terminals: unknown[] }) => {
    state.terminals.push({ address: "t7202", name: "task-follow", state: "live", status: null });
  });
  const liveFollowup = await callJson(info, `/api/tasks/${task.id}/followup`, {
    method: "POST", body: { message: "Live update" },
  });
  assert.equal(liveFollowup.status, 200, liveFollowup.text);
  assert.equal(launches.length, 2);
  assert.ok(liveFollowup.json.timeline.some((event: any) =>
    event.kind === "message" && event.channel === "user" && event.text === "Live update" && event.delivery === "delivered"));
  const sent = fake.logs().filter((entry: any) => entry.cmd === "send-delivered");
  assert.ok(sent.some((entry: any) => String(entry.text).includes(`task=${task.id}`) && String(entry.text).includes("Live update")));

  const done = await runCli(["task", "done", "--home", home, "--task-id", String(task.id), "--json"], home, env());
  assert.equal(done.status, 0, done.stderr);
  assert.equal(readTask(home, String(task.id)).status, "done");

  // Human follow-up on a done task automatically reopens it to working and delivers to the owner.
  const reopened = await callJson(info, `/api/tasks/${task.id}/followup`, {
    method: "POST", body: { message: "Reopen and check one more detail" },
  });
  assert.equal(reopened.status, 200, reopened.text);
  assert.equal(reopened.json.status, "working");
  assert.equal(reopened.json.doneAt, undefined);
  assert.ok(reopened.json.timeline.some((event: any) =>
    event.kind === "status" && event.previous === "done" && event.status === "working"));
  assert.ok(reopened.json.timeline.some((event: any) =>
    event.kind === "message" && event.channel === "user" && event.text === "Reopen and check one more detail"));
});

test("run --task-id exposes BOTS_TASK_ID and BOTS_TASK_DIR to the launched child", async t => {
  const { home, env } = fixture(t);
  const plan = await buildLaunchPlan("router", {
    homeOpts: home,
    cwd: home,
    board: false,
    taskId: "task-demo-1",
    env: env({ HC_TERMINAL_ID: "t1" }),
  });
  assert.equal(plan.childEnvVars.BOTS_TASK_ID, "task-demo-1");
  assert.equal(plan.childEnvVars.BOTS_TASK_DIR, join(home, ".herdr-bots", "runtime", "board", "tasks", "task-demo-1"));
  assert.equal(plan.taskId, "task-demo-1");
  assert.equal(plan.taskDir, join(home, ".herdr-bots", "runtime", "board", "tasks", "task-demo-1"));
  await assert.rejects(() => buildLaunchPlan("router", {
    homeOpts: home, cwd: home, board: false, taskId: "../bad",
  }), /task-id/);
});

test("offline CLI posts Owner messages for the inherited per-task owner and rejects conflicting flags", async t => {
  const { home, env } = fixture(t);
  const task = createTaskRecord({
    home, workspace: home, cwd: home, source: "cli", title: "Offline progress",
    owner: { name: "router", session: "per-task", workspace: home, terminalId: "t7654" },
  });
  const owner = env({ HC_TERMINAL_ID: "t7654", BOTS_CURRENT_BOT: "router", BOTS_TASK_ID: task.id });
  const send = (...args: string[]) => runCli(["task", "reply", "--home", home, "--json", ...args], home, owner);
  const assignment = task.timeline[1].id;
  const sent = await send("--message", "Checking\nTests running", "--ack", "ev-unknown", "--ack", `${assignment},${assignment}`);
  assert.equal(sent.status, 0, sent.stderr);
  assert.partialDeepStrictEqual(JSON.parse(sent.stdout).timeline.at(-1), {
    kind: "message", channel: "owner", text: "Checking\nTests running", terminalId: "t7654", ackEventIds: [assignment],
  });
  for (const flags of [["--message", "hi", "--ack", `${assignment},`], ["--message", "  "], ["--message", "hi", "--result", "ok"],
    ["--message", "hi", "--blocked", "no"], ["--result", "ok", "--blocked", "no"]]) {
    assert.notEqual((await send(...flags)).status, 0);
  }
  assert.equal(readTask(home, task.id).timeline.length, task.timeline.length + 1);
  const help = await send("--help");
  assert.match(help.stdout, /--message <text>/);
});

test("offline CLI task create persists through the local store and records launch failures", async t => {
  const { home } = fixture(t);
  const minimalPath = "/usr/bin:/bin";
  const localEnv = cleanEnv({ ...process.env, PATH: minimalPath });
  const created = await runCli([
    "task", "create", "--home", home, "--title", "Offline task", "--handler", "supervisor",
    "--workspace", home, "--json",
  ], home, localEnv);
  assert.equal(created.status, 0, created.stderr);
  const task = JSON.parse(created.stdout) as Record<string, any>;
  assert.equal(task.title, "Offline task");
  assert.equal(task.status, "working");
  assert.ok(task.timeline.some((event: any) => event.kind === "launch_failed"));
  const shown = await runCli(["task", "show", "--home", home, "--task-id", task.id, "--json"], home, localEnv);
  assert.equal(shown.status, 0, shown.stderr);
  assert.equal(JSON.parse(shown.stdout).id, task.id);
  const done = await runCli(["task", "done", "--home", home, "--task-id", task.id, "--result", "Local close", "--json"], home, localEnv);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(JSON.parse(done.stdout).status, "done");
});

test("resident handlers reuse a live terminal per handler while keeping task events and task dirs distinct", async t => {
  const { home, env, fake } = fixture(t);
  const launches: LaunchCall[] = [];
  const launchExecutor = (command: LaunchCall) => {
    launches.push(command);
    return { status: 0, stdout: JSON.stringify({ ok: true, target: `t${7300 + launches.length}` }), stderr: "" };
  };
  const serverEnv = env({ FAKE_HC_CONNECT_FAIL: "1" });
  const { info } = await startServer(t, { home, hcEnabled: true, env: serverEnv, launchExecutor });
  const first = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Resident one", prompt: "First", handler: "supervisor", workspace: home },
  });
  assert.equal(first.status, 200, first.text);
  const firstTask = first.json;
  const firstOwner = firstTask.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(firstOwner.terminalId, "t7301");

  fake.update((state: { terminals: unknown[] }) => {
    state.terminals.push({ address: "t7301", name: "supervisor", state: "live", status: null, cwd: home,
      labels: { kind: "agent", bot: "supervisor", role: "supervisor", mode: "rw", "bots.home": home, task: firstTask.id } });
  });
  const second = await runCli([
    "task", "create", "--home", home, "--title", "Resident two", "--handler", "supervisor", "--workspace", home, "--json",
  ], home, env());
  assert.equal(second.status, 0, second.stderr);
  const secondTask = JSON.parse(second.stdout) as Record<string, any>;
  assert.notEqual(secondTask.id, firstTask.id);
  const secondOwner = secondTask.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(secondOwner.terminalId, "t7301");
  assert.equal(launches.length, 1);
  const secondDir = join(home, ".herdr-bots", "runtime", "board", "tasks", secondTask.id);
  assert.equal(existsSync(secondDir), true);
  assert.notEqual(secondDir, join(home, ".herdr-bots", "runtime", "board", "tasks", firstTask.id));
  assert.ok(secondTask.timeline.every((event: any) => event.taskId === secondTask.id));
  const resident = env({ HC_TERMINAL_ID: "t7301", BOTS_CURRENT_BOT: "supervisor", BOTS_TASK_ID: firstTask.id });
  const args = ["task", "reply", "--home", home, "--json", "--message", "Second only"];
  const implicit = await runCli(args, home, resident);
  assert.notEqual(implicit.status, 0);
  assert.match(implicit.stderr, /--task-id/);
  const explicit = await runCli([...args, "--task-id", secondTask.id, "--ack",
    `${firstTask.timeline[1].id},${secondTask.timeline[1].id}`], home, resident);
  assert.equal(explicit.status, 0, explicit.stderr);
  assert.partialDeepStrictEqual(readTask(home, secondTask.id).timeline.at(-1), {
    kind: "message", channel: "owner", name: "supervisor", text: "Second only", ackEventIds: [secondTask.timeline[1].id],
  });
  assert.deepEqual(readTask(home, firstTask.id).timeline, firstTask.timeline);
  const sent = fake.logs().filter((entry: any) => entry.cmd === "send-delivered");
  assert.equal(sent.length, 0);
  assert.equal(secondTask.timeline[1].delivery, "queued");
});
