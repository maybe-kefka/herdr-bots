import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { changeTaskOwner } from "../dist/board/store/task-delivery.js";
import { waitForTerminalDelivery } from "../dist/board/hc/terminal-delivery.js";
import { checkTaskPermission, resolveTaskActor } from "../dist/board/shared/tasks.js";
import { bindTaskWorker, listBoardItems, readTask, writeTask } from "../dist/board/store/index.js";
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
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: true, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function writeTeam(metaDir: string, name: string) {
  const dir = join(metaDir, "teams", name);
  mkdirSync(dir, { recursive: true });
  const config = {
    leader: "leader",
    roles: {
      leader: { bot: "helper", spawn: ["member"], skills: [], tools: [] },
      member: { bot: "helper", spawn: [], skills: [], tools: [] },
    },
  };
  writeFileSync(join(dir, "team.jsonc"), `${JSON.stringify(config, null, 2)}\n`);
  for (const role of ["leader", "member"]) {
    mkdirSync(join(dir, "roles", role), { recursive: true });
    writeFileSync(join(dir, "roles", role, "AGENTS.md"), `# ${role}\n`);
  }
  mkdirSync(join(dir, "skills"), { recursive: true });
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-workers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(work, { recursive: true });
  const setup = setupHome({ homeDir: home });
  writeFileSync(setup.localConfigFile, `${JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: false },
  }, null, 2)}\n`);
  writeBot(home, "router", {
    description: "Router",
    mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(home, "helper", { description: "Worker helper" });
  writeTeam(setup.metaDir, "crew");
  const baseEnv = cleanEnv(process.env);
  const env = (extra: Record<string, string> = {}) => fake.env({
    ...baseEnv, FAKE_HC_RUN_SKIP_EXEC: "1", ...extra,
  });
  function cli(args: string[], extra: Record<string, string> = {}) {
    return spawnSync(process.execPath, [BIN, ...args], {
      cwd: work, env: env(extra), encoding: "utf8", timeout: 30000,
    });
  }
  function taskDir(id: string) {
    return join(home, ".herdr-bots", "runtime", "board", "tasks", id);
  }
  function createTask() {
    const result = cli([
      "task", "create", "--home", home, "--title", "Ship feature", "--handler", "router", "--prompt", "Do it", "--json",
    ]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as Record<string, any>;
  }
  function ownerEnv(task: Record<string, any>, extra: Record<string, string> = {}) {
    const owner = task.roles.find((role: any) => role.role === "owner" && role.active);
    return {
      HC_TERMINAL_ID: String(owner.terminalId),
      BOTS_CURRENT_BOT: String(owner.name),
      BOTS_CURRENT_MODE: "rw",
      BOTS_TASK_ID: String(task.id),
      BOTS_TASK_DIR: taskDir(String(task.id)),
      HERDR_BOTS_HOME: home,
      ...extra,
    };
  }
  function workerEnv(taskId: string, terminalId: string, extra: Record<string, string> = {}) {
    return {
      HC_TERMINAL_ID: terminalId,
      BOTS_CURRENT_BOT: "helper",
      BOTS_TASK_ID: taskId,
      BOTS_TASK_DIR: taskDir(taskId),
      HERDR_BOTS_HOME: home,
      ...extra,
    };
  }
  function ownerOf(task: Record<string, any>) {
    return task.roles.find((role: any) => role.role === "owner" && role.active);
  }
  function workersOf(task: Record<string, any>) {
    return task.roles.filter((role: any) => role.role === "worker");
  }
  return {
    root, home, work, fake, setup, cli, taskDir, createTask, env,
    ownerEnv, workerEnv, ownerOf, workersOf,
  };
}

test("owner binds a bot worker via bots run --task-id with dispatch epoch and task prompt", t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const owner = fx.ownerOf(task);
  assert.ok(owner.terminalId);
  assert.equal(fx.workersOf(task).length, 0, "owner launch must not create a worker role");

  const launched = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg", "--async",
    "--task", "Implement worker slice", "--task-id", String(task.id), "--name", "worker-one", "--json",
  ], fx.ownerEnv(task));
  assert.equal(launched.status, 0, launched.stderr);
  const receipt = JSON.parse(launched.stdout) as Record<string, any>;
  assert.match(String(receipt.target), /^t9\d+$/);

  const bound = readTask(fx.home, String(task.id));
  const workers = fx.workersOf(bound);
  assert.equal(workers.length, 1);
  const worker = workers[0] as Record<string, any>;
  assert.equal(worker.kind, "bot");
  assert.equal(worker.name, "helper");
  assert.equal(worker.workspace, fx.home);
  assert.equal(worker.ownerEpoch, 1);
  assert.equal(worker.status, "running");
  assert.equal(worker.terminalId, receipt.target);
  assert.equal(worker.reportToTerminalId, owner.terminalId);
  assert.ok(bound.timeline.some((event: any) =>
    event.kind === "worker" && event.action === "assigned"
    && event.workerId === worker.id && event.ownerEpoch === 1 && event.name === "helper"));

  const state = fx.fake.readState() as { terminals: Array<Record<string, any>> };
  const target = state.terminals.find(terminal => terminal.address === receipt.target);
  assert.ok(target);
  assert.equal(target.labels.task, task.id);
  assert.equal(target.labels.owner, owner.terminalId);
  assert.equal(target.labels.bot, "helper");
  assert.ok(target.argv.includes(`BOTS_TASK_ID=${task.id}`), String(target.argv));
  assert.ok(target.argv.includes(`BOTS_TASK_DIR=${fx.taskDir(String(task.id))}`), String(target.argv));
  const launches = (fx.fake.logs() as Array<{ cmd: string; args: string[] }>).filter(entry => entry.cmd === "run");
  const envelope = launches.flatMap(entry => entry.args).find(arg => arg.includes("Implement worker slice"));
  assert.ok(envelope, "expected a [TASK] envelope for the bound worker");
  assert.ok(envelope.includes(`task_id=${task.id}`), envelope);
  assert.ok(envelope.includes("Implement worker slice"), envelope);
  assert.ok(envelope.includes(`reply="hc send ${owner.terminalId}"`), envelope);

  const unauthorized = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--task-id", String(task.id), "--name", "intruder-one", "--json",
  ], fx.ownerEnv(task, { HC_TERMINAL_ID: "t9999", BOTS_CURRENT_BOT: "supervisor" }));
  assert.notEqual(unauthorized.status, 0);
  assert.match(unauthorized.stderr, /owner|permission|unauthorized/i);

  const missing = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--task-id", "task-missing", "--name", "missing-one", "--json",
  ], fx.ownerEnv(task));
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /not found/i);

  const unbound = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--name", "unbound-one", "--json",
  ], fx.ownerEnv(task));
  assert.equal(unbound.status, 0, unbound.stderr);
  const afterUnbound = readTask(fx.home, String(task.id));
  assert.equal(fx.workersOf(afterUnbound).length, 1, "runs without --task-id must not bind a worker");
});

test("team run binds only the top-level leader and sub-members cannot occupy or bind the task", t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const owner = fx.ownerOf(task);
  const launched = fx.cli([
    "team", "run", "crew", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg", "--async",
    "--task", "Team slice", "--task-id", String(task.id), "--name", "crew-lead", "--json",
  ], fx.ownerEnv(task));
  assert.equal(launched.status, 0, launched.stderr);
  const receipt = JSON.parse(launched.stdout) as Record<string, any>;
  assert.equal(receipt.team, "crew");
  assert.match(String(receipt.runId), /^[a-f0-9-]{36}$/);

  const bound = readTask(fx.home, String(task.id));
  const workers = fx.workersOf(bound);
  assert.equal(workers.length, 1);
  assert.equal(workers[0].kind, "team");
  assert.equal(workers[0].name, "crew");
  assert.equal(workers[0].workspace, fx.home);
  assert.equal(workers[0].ownerEpoch, 1);
  assert.equal(workers[0].terminalId, receipt.target);
  assert.equal(workers[0].reportToTerminalId, owner.terminalId);

  const leaderEnv = fx.workerEnv(String(task.id), String(receipt.target), {
    BOTS_CURRENT_TEAM: "crew",
    BOTS_CURRENT_ROLE: "leader",
    BOTS_TEAM_RUN_ID: String(receipt.runId),
    BOTS_TEAM_SPAWN: "member",
    BOTS_TEAM_DIR: join(fx.setup.metaDir, "teams", "crew"),
  });
  const member = fx.cli([
    "run", "--role", "member", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--name", "crew-member", "--json",
  ], leaderEnv);
  assert.equal(member.status, 0, member.stderr);
  const memberTarget = String(JSON.parse(member.stdout).target);
  const afterMember = readTask(fx.home, String(task.id));
  assert.equal(fx.workersOf(afterMember).length, 1, "team sub-members must not occupy task worker slots");
  assert.equal(afterMember.timeline.filter((event: any) => event.kind === "worker" && event.action === "assigned").length, 1);

  const memberReply = fx.cli(["reply", "--result", "Member done", "--json"], fx.workerEnv(String(task.id), memberTarget, {
    BOTS_CURRENT_TEAM: "crew",
    BOTS_CURRENT_ROLE: "member",
    BOTS_TEAM_RUN_ID: String(receipt.runId),
  }));
  assert.equal(memberReply.status, 0, memberReply.stderr);
  assert.equal(JSON.parse(memberReply.stdout).to, receipt.target);
  const afterMemberReply = readTask(fx.home, String(task.id));
  assert.equal(fx.workersOf(afterMemberReply)[0].status, "running");
  assert.equal(afterMemberReply.timeline.some((event: any) => event.kind === "reply" && event.text === "Member done"), false);

  const memberBind = fx.cli([
    "run", "--role", "member", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--task-id", String(task.id), "--name", "crew-member-bind", "--json",
  ], leaderEnv);
  assert.notEqual(memberBind.status, 0);
  assert.match(memberBind.stderr, /worker|owner|permission|starter/i);
  assert.equal(fx.workersOf(readTask(fx.home, String(task.id))).length, 1);
});

test("bound workers report result or blocked only to their starter and cannot act as owner", t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const owner = fx.ownerOf(task);
  const first = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg", "--async",
    "--task", "First slice", "--task-id", String(task.id), "--name", "worker-first", "--json",
  ], fx.ownerEnv(task));
  assert.equal(first.status, 0, first.stderr);
  const workerTarget = String(JSON.parse(first.stdout).target);
  const workerEnv = fx.workerEnv(String(task.id), workerTarget);

  for (const args of [
    ["task", "done", "--home", fx.home, "--task-id", String(task.id), "--result", "nope", "--json"],
    ["task", "handoff", "helper", "--home", fx.home, "--workspace", fx.home, "--task-id", String(task.id), "--json"],
    ["task", "reply", "--home", fx.home, "--task-id", String(task.id), "--result", "nope", "--json"],
  ]) {
    const denied = fx.cli(args, workerEnv);
    assert.notEqual(denied.status, 0, args.join(" "));
    assert.match(denied.stderr, /worker|owner|permission|forbidden|starter/i);
  }

  const result = fx.cli(["reply", "--result", "Worker finished", "--json"], workerEnv);
  assert.equal(result.status, 0, result.stderr);
  const receipt = JSON.parse(result.stdout) as Record<string, any>;
  assert.equal(receipt.kind, "result");
  assert.equal(receipt.to, owner.terminalId);
  const sent = fx.fake.logs().filter((entry: any) => entry.cmd === "send-delivered" && entry.target === owner.terminalId);
  assert.ok(sent.some((entry: any) => /^\[RESULT\]/.test(entry.text) && entry.text.includes("Worker finished")));

  const completed = readTask(fx.home, String(task.id));
  const firstWorker = fx.workersOf(completed).find((role: any) => role.terminalId === workerTarget);
  assert.ok(firstWorker);
  assert.equal(firstWorker.status, "completed");
  assert.ok(firstWorker.endedAt);
  assert.ok(completed.timeline.some((event: any) =>
    event.kind === "reply" && event.outcome === "result" && event.text === "Worker finished"
    && event.workerId === firstWorker.id && event.epoch === 1));
  assert.ok(completed.timeline.some((event: any) =>
    event.kind === "worker" && event.action === "updated" && event.workerId === firstWorker.id && event.status === "completed"));

  const second = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg", "--async",
    "--task", "Second slice", "--task-id", String(task.id), "--name", "worker-second", "--json",
  ], fx.ownerEnv(task));
  assert.equal(second.status, 0, second.stderr);
  const secondTarget = String(JSON.parse(second.stdout).target);
  const secondEnv = fx.workerEnv(String(task.id), secondTarget);
  const blocked = fx.cli(["reply", "--blocked", "Need access", "--json"], secondEnv);
  assert.equal(blocked.status, 0, blocked.stderr);
  assert.equal(JSON.parse(blocked.stdout).kind, "blocked");
  const waiting = readTask(fx.home, String(task.id));
  assert.equal(waiting.status, "waiting");
  const secondWorker = fx.workersOf(waiting).find((role: any) => role.terminalId === secondTarget);
  assert.ok(secondWorker);
  assert.equal(secondWorker.status, "blocked");
  assert.ok(waiting.timeline.some((event: any) =>
    event.kind === "reply" && event.outcome === "blocked" && event.text === "Need access" && event.workerId === secondWorker.id));

  fx.fake.update((state: { terminals: unknown[] }) => {
    state.terminals.push({ address: "t8800", name: "other", state: "live", status: null, labels: {} });
  });
  const wrongTarget = fx.cli(["reply", "--to", "t8800", "--result", "Cross target", "--json"], secondEnv);
  assert.notEqual(wrongTarget.status, 0);
  assert.match(wrongTarget.stderr, /starter|worker|only/i);
  assert.equal(fx.fake.logs().some((entry: any) => entry.cmd === "send-delivered" && entry.target === "t8800"), false);

  const ownerReply = fx.cli([
    "task", "reply", "--home", fx.home, "--task-id", String(task.id), "--result", "Owner summary", "--json",
  ], fx.ownerEnv(task));
  assert.equal(ownerReply.status, 0, ownerReply.stderr);
});

test("queued Worker reports record only confirmed work and keep the original starter across handoff", async t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const starter = fx.ownerOf(task).terminalId;
  const draftFile = join(fx.root, "draft");
  const terminalId = "t7111";
  const bound = bindTaskWorker({
    home: fx.home, taskId: task.id, kind: "bot", name: "helper", workspace: fx.home,
    ownerEpoch: 1, terminalId, reportToTerminalId: starter,
  });
  fx.fake.update(state => {
    state.terminals.find(entry => entry.address === starter).draftFile = draftFile;
    state.terminals.push({ address: terminalId, state: "live", labels: { owner: starter, "bots.inbox_seq": "1" } });
  });
  const queue = (body: string, extra: Record<string, string> = {}) => {
    writeFileSync(draftFile, "typing");
    const reply = fx.cli(["reply", "--result", body, "--json"], fx.workerEnv(task.id, terminalId, extra));
    assert.equal(reply.status, 0, reply.stderr);
    const receipt = JSON.parse(reply.stdout);
    assert.equal(receipt.status, "queued");
    assert.equal(receipt.to, starter);
    return receipt.id;
  };
  const release = (id: string) => {
    rmSync(draftFile);
    assert.equal(waitForTerminalDelivery(fx.home, id, 5000).status, "delivered");
  };
  const first = queue("First slice");
  assert.deepEqual(readTask(fx.home, task.id), bound);
  fx.fake.update(state => {
    state.terminals.find(entry => entry.address === terminalId).labels["bots.inbox_seq"] = "2";
  });
  await changeTaskOwner(fx.home, task.id, async current => {
    rmSync(draftFile);
    assert.equal(waitForTerminalDelivery(fx.home, first, 800).status, "queued");
    assert.deepEqual(readTask(fx.home, task.id), current, "Worker confirmation waits for the ongoing Owner change");
    return current;
  });
  assert.equal(waitForTerminalDelivery(fx.home, first, 5000).status, "delivered");
  const updated = readTask(fx.home, task.id);
  assert.equal(updated.timeline.filter(event => event.kind === "reply" && event.epoch === 1 && event.text === "First slice").length, 1);
  assert.equal(fx.workersOf(updated)[0].status, "running", "the later assignment is still open");

  const retry = queue("Second slice", { FAKE_HC_LABEL_FAIL: "1" });
  fx.fake.update(state => {
    state.terminals.find(entry => entry.address === terminalId).labels["bots.inbox_seq"] = "3";
  });
  release(retry);
  const afterFailure = readTask(fx.home, task.id);
  assert.equal(fx.workersOf(afterFailure)[0].status, "running");
  assert.ok(afterFailure.timeline.some(event => event.kind === "reply" && event.text === "Second slice"));

  const last = queue("Final slice");
  const handoff = fx.cli([
    "task", "handoff", "supervisor", "--home", fx.home, "--workspace", fx.home,
    "--task-id", task.id, "--force", "--json",
  ], fx.ownerEnv(task));
  assert.equal(handoff.status, 0, handoff.stderr);
  const handed = readTask(fx.home, task.id);
  assert.equal(handed.ownerEpoch, 2);
  release(last);
  assert.deepEqual(readTask(fx.home, task.id), handed);
  const reports = fx.fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.text.includes("Final slice"));
  assert.deepEqual(reports.map(entry => entry.target), [starter]);
});

test("stale owners and expired worker bindings are denied while old workers keep their starter path", t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const oldOwner = fx.ownerOf(task);
  const oldOwnerEnv = fx.ownerEnv(task);
  const launched = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg", "--async",
    "--task", "Old epoch slice", "--task-id", String(task.id), "--name", "worker-old", "--json",
  ], oldOwnerEnv);
  assert.equal(launched.status, 0, launched.stderr);
  const oldWorkerTarget = String(JSON.parse(launched.stdout).target);

  fx.fake.update((state: { terminals: Array<Record<string, any>> }) => {
    const terminal = state.terminals.find(entry => entry.address === oldOwner.terminalId);
    if (terminal) terminal.name = "owner-router";
  });
  const handoff = fx.cli([
    "task", "handoff", "supervisor", "--home", fx.home, "--workspace", fx.home,
    "--task-id", String(task.id), "--force", "--json",
  ], oldOwnerEnv);
  assert.equal(handoff.status, 0, handoff.stderr);
  const handed = readTask(fx.home, String(task.id));
  assert.equal(handed.ownerEpoch, 2);
  const newOwner = fx.ownerOf(handed);
  assert.equal(newOwner.name, "supervisor");
  assert.ok(newOwner.terminalId);
  const archived = fx.workersOf(handed).find((role: any) => role.terminalId === oldWorkerTarget);
  assert.ok(archived);
  assert.equal(archived.status, "archived");

  const staleDispatch = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--task-id", String(task.id), "--name", "stale-worker", "--json",
  ], oldOwnerEnv);
  assert.notEqual(staleDispatch.status, 0);
  assert.match(staleDispatch.stderr, /epoch|owner|permission|stale/i);
  assert.equal(fx.workersOf(readTask(fx.home, String(task.id))).length, 1);

  const staleDone = fx.cli([
    "task", "done", "--home", fx.home, "--task-id", String(task.id), "--json",
  ], oldOwnerEnv);
  assert.notEqual(staleDone.status, 0);

  const oldWorkerEnv = fx.workerEnv(String(task.id), oldWorkerTarget);
  const expiredDone = fx.cli([
    "task", "done", "--home", fx.home, "--task-id", String(task.id), "--json",
  ], oldWorkerEnv);
  assert.notEqual(expiredDone.status, 0);
  assert.match(expiredDone.stderr, /epoch|worker|binding|permission/i);

  for (const env of [oldWorkerEnv, oldOwnerEnv]) {
    const ask = fx.cli(["ask", "--title", "Old task", "--json"], env);
    assert.notEqual(ask.status, 0);
    assert.match(ask.stderr, /epoch|binding|owner/i);
  }
  assert.deepEqual(listBoardItems(fx.home), []);
  assert.deepEqual(readTask(fx.home, task.id), handed);
  const oldReport = fx.cli(["reply", "--result", "Old epoch finished", "--json"], oldWorkerEnv);
  assert.equal(oldReport.status, 0, oldReport.stderr);
  assert.equal(JSON.parse(oldReport.stdout).to, oldOwner.terminalId);
  const afterOldReport = readTask(fx.home, String(task.id));
  const archivedAfter = fx.workersOf(afterOldReport).find((role: any) => role.id === archived.id);
  assert.equal(archivedAfter.status, "archived");
  assert.equal(afterOldReport.timeline.some((event: any) => event.kind === "reply" && event.text === "Old epoch finished"), false);

  const newOwnerEnv = {
    HC_TERMINAL_ID: String(newOwner.terminalId),
    BOTS_CURRENT_BOT: "supervisor",
    BOTS_TASK_ID: String(task.id),
    BOTS_TASK_DIR: fx.taskDir(String(task.id)),
    HERDR_BOTS_HOME: fx.home,
  };
  const newWorker = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg", "--async",
    "--task", "New epoch slice", "--task-id", String(task.id), "--name", "worker-new", "--json",
  ], newOwnerEnv);
  assert.equal(newWorker.status, 0, newWorker.stderr);
  const finalTask = readTask(fx.home, String(task.id));
  const currentWorkers = fx.workersOf(finalTask).filter((role: any) => role.ownerEpoch === 2 && role.status === "running");
  assert.equal(currentWorkers.length, 1);
  assert.equal(currentWorkers[0].name, "helper");
});

test("worker permissions allow only running workers to ask from their bound terminal", t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const bound = bindTaskWorker({
    home: fx.home, taskId: task.id, kind: "bot", name: "helper", workspace: fx.home,
    ownerEpoch: 1, terminalId: "t7800", reportToTerminalId: fx.ownerOf(task).terminalId,
  });
  const actor = resolveTaskActor(bound, { hcTerminalId: "t7800", agent: true });
  assert.equal(actor.kind, "worker");
  for (const terminalId of [null, "t9999"]) {
    assert.equal(checkTaskPermission(bound, { ...actor, terminalId }, "ask").code, "forbidden");
  }
  assert.equal(checkTaskPermission(bound, { ...actor, workerId: "other" }, "ask").code, "forbidden");
  for (const status of ["running", "completed", "blocked", "archived"] as const) {
    const roles = bound.roles.map(role => role.role === "worker" ? { ...role, status } : role);
    const updated = { ...bound, roles };
    assert.equal(checkTaskPermission(updated, actor, "ask").ok, status === "running", status);
    for (const action of ["handoff", "reply", "done", "dispatch", "followup"] as const) {
      assert.equal(checkTaskPermission(updated, actor, action).code, "forbidden", `${status}: ${action}`);
    }
  }
});

test("worker bindings require a starter report target and replies without one are refused", t => {
  const fx = fixture(t);
  const task = fx.createTask();
  const taskId = String(task.id);
  const base = readTask(fx.home, taskId);
  const now = new Date().toISOString();
  writeTask(fx.home, {
    ...base,
    roles: [...base.roles, {
      id: "worker-no-target", role: "worker", kind: "bot", name: "helper", workspace: fx.home,
      terminalId: "t8811", ownerEpoch: 1, status: "running", reportToTerminalId: null, assignedAt: now,
    }],
  });
  fx.fake.update((state: { terminals: unknown[] }) => {
    state.terminals.push(
      { address: "t8811", name: "worker-no-target", state: "live", status: null, labels: {} },
      { address: "t8800", name: "other-report", state: "live", status: null, labels: {} },
    );
  });
  const denied = fx.cli(["reply", "--to", "t8800", "--result", "Cross report", "--json"], fx.workerEnv(taskId, "t8811"));
  assert.notEqual(denied.status, 0);
  assert.match(denied.stderr, /starter|report target|binding/i);
  assert.equal(fx.fake.logs().some((entry: any) => entry.cmd === "send-delivered" && entry.target === "t8800"), false);
  const afterDenied = readTask(fx.home, taskId);
  assert.equal(afterDenied.timeline.some((event: any) => event.kind === "reply" && event.text === "Cross report"), false);

  const noOwnerTerminal = {
    ...base,
    roles: base.roles.map(role => role.role === "owner" ? { ...role, terminalId: null } : role),
  };
  writeTask(fx.home, noOwnerTerminal);
  const humanEnv = fx.env({ HERDR_BOTS_HOME: fx.home });
  const dispatch = fx.cli([
    "run", "helper", "--home", fx.home, "--cwd", fx.work, "--no-board", "--bg",
    "--task-id", taskId, "--name", "no-owner-term", "--json",
  ], humanEnv);
  assert.notEqual(dispatch.status, 0);
  assert.match(dispatch.stderr, /owner|terminal|report|worker|binding/i);
  assert.equal(fx.workersOf(readTask(fx.home, taskId)).length, 0, "rejected dispatch must not bind a worker");
});
