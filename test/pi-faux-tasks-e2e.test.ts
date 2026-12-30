import { taskWorkers, type TaskOwnerRole, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { writeBot } from "./support/task-handoff.ts";
import { readAskItem, record, records } from "./support/board-server.ts";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createIsolatedBoardFauxEnv } from "./support/pi-faux-board.ts";
import { hasHc, waitFor } from "./support/pi-faux-harness.mjs";

const activeOwner = (task: TaskRecord | null) => (task?.roles ?? []).find((r): r is TaskOwnerRole => r.role === "owner" && r.active) ?? null;

test("faux resident Owner receives one cross-task digest, reselects after stale input and detaches on handoff", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = await createIsolatedBoardFauxEnv(t);
  const release = join(fx.root, "owner-ready.flag");
  const { logFile } = fx.writeScenario(fx.defaultWs, "supervisor", {
    responses: [
      { actions: [{ waitFile: { path: release, timeoutMs: 30000 } }] },
      { plain: "digest received" },
    ],
  });
  const messages = () => fx.readLog(logFile).flatMap(e => e.event === "received" && e.message ? [e.message] : []);
  const create = (title: string, ...args: string[]) => validateTaskRecord(JSON.parse(fx.cli([
    "task", "create", "--home", fx.projWs, "--handler", "supervisor", "--workspace", fx.defaultWs,
    "--cwd", fx.projWs, "--title", title, ...args, "--json",
  ]).stdout));
  const first = create("Active project");
  const terminal = activeOwner(first)?.terminalId;
  assert.ok(terminal);
  assert.equal(activeOwner(first)?.workspace, fx.defaultWs);
  assert.equal(first.cwd, fx.projWs);
  await waitFor(() => messages().some(m => m.includes(first.id)), "borrowed supervisor receives active task");
  const env = { HC_TERMINAL_ID: terminal, BOTS_CURRENT_BOT: "supervisor", BOTS_CURRENT_MODE: "rw" };
  const owner = (...args: string[]) => record(JSON.parse(fx.cli(["task", ...args, "--json"], { env }).stdout));
  assert.equal(owner("use", first.id).state, "active");
  const second = create("Second project", "--prompt", "private instructions");
  const third = create("Third project", "--target-terminal-id", terminal);
  assert.equal(activeOwner(second)?.terminalId, terminal);
  assert.equal(activeOwner(third)?.terminalId, terminal);
  fx.cli(["task", "followup", second.id, "--message", "private notes", "--json"]);
  assert.equal(owner("use").state, "active");
  assert.equal(messages().length, 1);
  writeFileSync(release, "go");
  const digest = await waitFor(() => messages().find(m => m.includes("[TASK_DIGEST]")), "shared Owner digest");
  assert.ok(digest.includes(`task_id=${second.id}`), digest);
  assert.ok(digest.includes(`task_id=${third.id}`), digest);
  assert.match(digest, /Second project.*count=2.*TASK_FOLLOWUP/);
  assert.match(digest, /Third project.*count=1.*TASK/);
  assert.ok(!digest.includes(first.id));
  assert.doesNotMatch(digest, /private instructions|private notes/);
  await waitFor(() => owner("use").state === "stale", "digest invalidates the active selection");
  const denied = fx.cli(["task", "reply", "--message", "ambiguous"], { env, expectFail: true });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /stale.*board task use.*--task-id/i);
  assert.equal(owner("reply", "--task-id", first.id, "--message", "explicit").id, first.id);
  assert.equal(owner("use").state, "stale");
  const selected = owner("use", second.id);
  assert.equal(selected.taskId, second.id);
  const unread = records(selected.unread);
  assert.deepEqual(unread.map(event => event.kind), ["TASK", "TASK_FOLLOWUP"]);
  assert.match(String(unread[0].text), /private instructions/);
  assert.equal(unread[1].text, "private notes");
  assert.equal(owner("show").id, second.id);
  assert.equal(owner("use", third.id).taskId, third.id);
  assert.deepEqual(owner("use", second.id).unread, []);
  assert.equal(messages().length, 2);
  const takeover = fx.writeScenario(fx.projWs, "supervisor", { responses: [{ plain: "taking over" }] });
  const moved = validateTaskRecord(owner("handoff", "supervisor", "--workspace", fx.projWs));
  assert.equal(moved.id, second.id);
  assert.equal(moved.ownerEpoch, second.ownerEpoch + 1);
  assert.equal(activeOwner(moved)?.workspace, fx.projWs);
  assert.ok(activeOwner(moved)?.terminalId);
  assert.notEqual(activeOwner(moved)?.terminalId, terminal);
  assert.equal(owner("use").state, "none");
  await waitFor(() => fx.readLog(takeover.logFile).some(e => e.event === "received" && e.message?.includes(second.id)),
    "project supervisor receives the handoff");
});

test("faux borrowed resident selection checks handler, source and cwd even with an explicit terminal", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async t => {
  const fx = await createIsolatedBoardFauxEnv(t);
  writeBot(fx.defaultWs, "alternate", {
    description: "Another resident", taskHandler: { session: "resident", capabilities: ["review"] },
  });
  const { logFile } = fx.writeScenario(fx.defaultWs, "supervisor", { responses: [{ plain: "ready" }, { plain: "selected" }] });
  const input = {
    title: "Borrow", handler: "supervisor", workspace: fx.defaultWs, originWorkspace: fx.projWs, cwd: fx.projWs,
  };
  const create = async (selection: Record<string, unknown>) => {
    const result = await fx.api("/api/tasks", { method: "POST", body: JSON.stringify({ ...input, ...selection }) });
    assert.equal(result.status, 200, result.text);
    const id = activeOwner(validateTaskRecord(result.json))?.terminalId;
    assert.ok(id);
    return id;
  };
  const first = await create({});
  const second = await create({ startNew: true });
  assert.notEqual(first, second);
  await waitFor(() => fx.readLog(logFile).filter(e => e.event === "boot").length === 2, "both residents launch");
  for (const targetTerminalId of [first, second]) {
    assert.equal(await create({ targetTerminalId }), targetTerminalId);
  }
  for (const mismatch of [{ handler: "alternate" }, { workspace: fx.projWs }, { cwd: fx.defaultWs }]) {
    const result = await fx.api("/api/tasks", {
      method: "POST", body: JSON.stringify({ ...input, targetTerminalId: first, ...mismatch }),
    });
    assert.equal(result.status, 409, result.text);
    assert.match(result.text, /incompatible/);
  }
  assert.equal(fx.readLog(logFile).filter(e => e.event === "boot").length, 2);
});

test("faux task E2E: Router -> cross-workspace handoff -> bound worker -> dual-synced Ask -> done", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async (t) => {
  const fx = await createIsolatedBoardFauxEnv(t);
  const handlersRes = JSON.parse(fx.cli(["task", "handlers", "--home", fx.projWs, "--json"], { cwd: fx.projWs }).stdout);
  const [primary, project] = handlersRes.workspaces;
  assert.equal(primary.path, fx.defaultWs, "defaultWorkspace must sort first even when queried from projWs");
  assert.equal(project.path, fx.projWs);
  assert.ok(project.ownHandlers.some((h: { name: string }) => h.name === "supervisor"));
  assert.deepEqual(project.defaultFallbackHandlers, primary.ownHandlers);

  const routerGate = join(fx.root, "router-go.flag");
  const routerLog = fx.writeScenario(fx.defaultWs, "router", {
    responses: [{
      actions: [
        { waitFile: { path: routerGate, timeoutMs: 15000 } },
        { bots: { args: ["task", "handlers", "--home", fx.defaultWs, "--json"], save: "handlers" } },
        { bots: { args: ["task", "handoff", "supervisor", "--workspace", fx.projWs, "--home", fx.defaultWs, "--json"], save: "handoff" } },
      ],
    }],
  });

  const triageLog = fx.writeScenario(fx.projWs, "triage", {
    responses: [{
      actions: [
        { writeFile: { path: "triage-proof.txt", content: "root cause found" } },
        { bots: ["reply", "--result", "triage root cause confirmed", "--file", "triage-proof.txt", "--json"] },
      ],
    }],
  });

  const created = JSON.parse(fx.cli([
    "task", "create", "--home", fx.defaultWs,
    "--title", "E2E handoff to projWs and triage", "--handler", "router", "--workspace", fx.defaultWs,
    "--json",
  ]).stdout);
  const taskId: string = created.task?.id ?? created.id;
  assert.ok(taskId);

  const supLog = fx.writeScenario(fx.projWs, "supervisor", {
    responses: [
      {
        actions: [{
          bots: {
            args: [
              "task", "run", "triage", "--home", fx.projWs, "--cwd", fx.projWs,
              "--task-id", taskId, "--bg", "--async", "--no-board", "--no-repo",
              "--scope", "triage-e2e", "--task", "inspect issue", "--json",
            ],
            save: "worker",
          },
        }],
      },
      {
        actions: [{
          bots: {
            args: [
              "ask", "--home", fx.projWs, "--task-id", taskId,
              "--title", "Approve fix", "--summary", "Triage confirmed root cause",
              "--field", "decision:select:APPROVE,DEFER:APPROVE", "--json",
            ],
            save: "ask",
          },
        }],
      },
      {
        actions: [{
          bots: ["task", "done", "--home", fx.defaultWs, "--task-id", taskId, "--result", "verified via e2e", "--json"],
        }],
      },
    ],
  });

  writeFileSync(routerGate, "go", "utf8");

  await waitFor(async () => {
    const task = await fx.readTask(taskId);
    const owner = activeOwner(task);
    return owner?.name === "supervisor" && owner?.workspace === fx.projWs && task?.ownerEpoch >= 2 ? task : null;
  }, "Router handoff to projWs supervisor");

  const askItem = await waitFor(async () => {
    const r = await fx.api("/api/items");
    const items = records(Array.isArray(r.json) ? r.json : record(r.json).items).map(readAskItem);
    return items.find(it => it.taskId === taskId && it.status === "open") ?? null;
  }, "task-linked Ask created on Board");

  const answerRes = await fx.api("/api/items/submit", {
    method: "POST",
    body: JSON.stringify({ home: askItem.home ?? fx.projWs, id: askItem.id, answers: { decision: "APPROVE" } }),
  });
  assert.equal(answerRes.status, 200, answerRes.text);

  const finalTask = await waitFor(async () => {
    const task = await fx.readTask(taskId);
    return task?.status === "done" ? task : null;
  }, "task completed after Ask reply");

  assert.equal(activeOwner(finalTask)?.name, "supervisor");
  assert.equal(activeOwner(finalTask)?.session, "resident");
  assert.ok(taskWorkers(finalTask).some(w => w.name === "triage"));
  assert.ok(fx.readLog(routerLog.logFile).some((e) => e.event === "botsAction" && e.args[1] === "handoff" && e.status === 0));
  assert.ok(fx.readLog(triageLog.logFile).some((e) => e.event === "botsAction" && e.args[0] === "reply" && e.status === 0));
  await waitFor(
    () => fx.readLog(supLog.logFile).some((e) => e.event === "botsAction" && e.args[1] === "done" && e.status === 0),
    "supervisor done action logged",
    5000,
  );
});

test("faux task E2E edges: direct skip-router, Strategy A handoff guard + --force, worker authz reject, offline owner auto-relaunch", {
  skip: hasHc ? false : "hc is absent from PATH",
}, async (t) => {
  const fx = await createIsolatedBoardFauxEnv(t);
  const gateFile = join(fx.root, "release-worker.flag");
  const routerLog = fx.writeScenario(fx.defaultWs, "router", { responses: [{ plain: "should not run" }] });
  fx.writeScenario(fx.defaultWs, "research-lead", { responses: [{ plain: "booted" }] });

  const created = JSON.parse(fx.cli([
    "task", "create", "--home", fx.defaultWs,
    "--title", "Edge-case guard task",
    "--handler", "research-lead",
    "--workspace", fx.defaultWs,
    "--json",
  ]).stdout);
  const taskObj = created.task ?? created;
  const taskId: string = taskObj.id;
  const ownerTerm: string = activeOwner(taskObj)?.terminalId;
  assert.ok(taskId && ownerTerm);
  assert.equal(fx.readLog(routerLog.logFile).length, 0, "Router must not run on direct handler task");

  const workerLog = fx.writeScenario(fx.projWs, "triage", {
    responses: [{
      actions: [
        { writeFile: { path: join(fx.root, "worker-started.flag"), content: "running" } },
        { bots: { args: ["task", "handoff", "supervisor", "--home", fx.defaultWs, "--task-id", taskId, "--workspace", fx.projWs, "--json"], allowFailure: true } },
        { bots: { args: ["task", "done", "--home", fx.defaultWs, "--task-id", taskId, "--result", "illegal close", "--json"], allowFailure: true } },
        { waitFile: { path: gateFile, timeoutMs: 20000 } },
        { bots: ["reply", "--result", "worker finished after force handoff", "--json"] },
      ],
    }],
  });

  const workerLaunch = JSON.parse(fx.cli([
    "task", "run", "triage", "--home", fx.projWs, "--cwd", fx.projWs,
    "--task-id", taskId, "--bg", "--async", "--no-board", "--no-repo",
    "--scope", "edge-worker", "--task", "hold and test authz", "--json",
  ], { cwd: fx.defaultWs, env: { HC_TERMINAL_ID: ownerTerm } }).stdout);
  assert.ok(workerLaunch.target);

  const workerAttempts = await waitFor(() => {
    const entries = fx.readLog(workerLog.logFile).filter((e) => e.event === "botsAction");
    return entries.length >= 2 ? entries : null;
  }, "worker unauthorized handoff + done attempts");
  assert.notEqual(workerAttempts[0].status, 0, "worker handoff must be rejected");
  assert.notEqual(workerAttempts[1].status, 0, "worker done must be rejected");

  const blockedHandoff = fx.cli([
    "task", "handoff", "supervisor", "--home", fx.defaultWs, "--task-id", taskId, "--workspace", fx.projWs, "--json",
  ], { env: { HC_TERMINAL_ID: ownerTerm }, expectFail: true });
  assert.notEqual(blockedHandoff.status, 0, "Strategy A must refuse handoff with running worker");

  const supLog = fx.writeScenario(fx.projWs, "supervisor", {
    responses: [
      { actions: [{ bots: ["task", "reply", "--home", fx.defaultWs, "--task-id", taskId, "--result", "took over", "--json"] }] },
    ],
  });

  const forcedHandoff = JSON.parse(fx.cli([
    "task", "handoff", "supervisor", "--home", fx.defaultWs, "--task-id", taskId, "--workspace", fx.projWs, "--force", "--json",
  ], { env: { HC_TERMINAL_ID: ownerTerm } }).stdout);
  const forcedTask = forcedHandoff.task ?? forcedHandoff;
  const newOwnerTerm: string = activeOwner(forcedTask)?.terminalId;
  assert.ok(newOwnerTerm && newOwnerTerm !== ownerTerm);
  assert.equal(forcedTask.ownerEpoch, 2);

  writeFileSync(gateFile, "go", "utf8");
  await waitFor(() => fx.readLog(workerLog.logFile).some((e) => e.event === "botsAction" && e.args[0] === "reply" && e.status === 0), "old worker finishes");
  await waitFor(() => fx.readLog(supLog.logFile).some((e) => e.event === "botsAction" && e.args[1] === "reply" && e.status === 0), "new owner reply");

  fx.hc(["kill", newOwnerTerm]);
  fx.hc(["rm", newOwnerTerm]);

  fx.writeScenario(fx.projWs, "supervisor", {
    responses: [
      { actions: [{ bots: ["task", "done", "--home", fx.defaultWs, "--task-id", taskId, "--result", "relaunched and closed", "--json"] }] },
    ],
  });

  const followup = JSON.parse(fx.cli([
    "task", "followup", taskId, "--home", fx.defaultWs, "--message", "Owner offline, please finish", "--json",
  ]).stdout);
  const relaunchedTerm = activeOwner(followup.task ?? followup)?.terminalId ?? followup.terminalId;
  assert.ok(relaunchedTerm && relaunchedTerm !== newOwnerTerm);

  const closedTask = await waitFor(async () => {
    const task = await fx.readTask(taskId);
    return task?.status === "done" ? task : null;
  }, "relaunched owner closes task");
  assert.equal(closedTask.status, "done");
});
