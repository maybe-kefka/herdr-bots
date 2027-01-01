import { commitDelivery, settleDelivery, enqueueDelivery, listDeliveries } from "@herdr-bots/collab/queue";
import { createTask } from "@herdr-bots/collab/tasks";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import test, { type TestContext } from "node:test";
import { boardItemFile, boardPaths, boardTaskFile, boardTaskFilesDir } from "@herdr-bots/collab/paths";
import { readTerminalDelivery } from "@herdr-bots/hc/delivery";
import { atomicWriteJson } from "@herdr-bots/board/client/io";
import { readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { readBoardItem } from "@herdr-bots/collab/asks";
import { currentTaskOwner, taskWorkers } from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { readAskItem, record, records, waitForProcessExit } from "./support/board-server.ts";
import { createIsolatedBoardFauxEnv } from "./support/pi-faux-board.ts";
import { withBoardDatabase } from "./support/board-database.ts";
import { writeTeam } from "./support/task-workers.ts";
import { writeBot } from "./support/task-handoff.ts";
import { hasHc, SKILL_ENTRY, waitFor } from "./support/pi-faux-harness.mjs";

const live = { skip: hasHc ? false : "hc is absent from PATH" };

async function busyOwner(t: TestContext) {
  const fx = await createIsolatedBoardFauxEnv(t);
  const home = fx.defaultWs;
  const gate = join(fx.root, "release-owner");
  const { logFile } = fx.writeScenario(home, "supervisor", {
    responses: [{ actions: [{ waitFile: { path: gate, timeoutMs: 60000 } }] }, { plain: "received" }],
  });
  const messages = () => fx.readLog(logFile).flatMap(e => e.event === "received" && e.message ? [e.message] : []);
  const task = validateTaskRecord(JSON.parse(fx.cli([
    "task", "create", "--handler", "supervisor", "--workspace", home, "--title", "Queue", "--json",
  ]).stdout));
  const target = currentTaskOwner(task).terminalId;
  assert.ok(target);
  await waitFor(() => messages()[0]?.includes(task.id), "resident Owner starts work");
  const env = { HC_TERMINAL_ID: target, BOTS_CURRENT_BOT: "supervisor", BOTS_CURRENT_MODE: "rw" };
  const owner = (...args: string[]) => record(JSON.parse(fx.cli([...args, "--json"], { env }).stdout));
  assert.equal(owner("task", "use", task.id).state, "active");
  const ask = (title: string) => readAskItem(owner("ask", "--task-id", task.id, "--title", title,
    "--field", "decision:select:Decision:YES,NO:required").item);
  async function answer(id: string, decision: string) {
    const res = await fx.api("/api/items/submit", { method: "POST", body: JSON.stringify({ home, id, answers: { decision } }) });
    assert.equal(res.status, 200, res.text);
    const item = readBoardItem(home, id);
    assert.equal(item.status, "answered");
    assert.equal(item.delivery.status, "delivering");
    return waitFor(() => readBoardItem(home, id).delivery.id, `Board claims ${id}`);
  }
  const release = () => writeFileSync(gate, "go");
  return { ...fx, home, task, target, owner, messages, ask, answer, release };
}

test("two open Asks gate the task until both answers queue for the working Owner", live, async t => {
  const fx = await busyOwner(t);
  const first = fx.ask("First choice");
  const second = fx.ask("Second choice");
  assert.notEqual(first.id, second.id);
  const status = async () => (await fx.readTask(fx.task.id))?.status;
  assert.equal(await status(), "waiting");
  const a = await fx.answer(first.id, "YES");
  assert.equal(await status(), "waiting");
  assert.equal(readBoardItem(fx.home, second.id).status, "open");
  const b = await fx.answer(second.id, "NO");
  assert.equal(await status(), "working");
  assert.deepEqual(listDeliveries(fx.home, "queued").map(row => row.id), [a, b]);
  assert.equal(fx.messages().length, 1);
  fx.release();
  await waitFor(() => [first, second].every(item => readBoardItem(fx.home, item.id).delivery.status === "delivered"), "both Ask receipts");
  await waitFor(() => fx.messages().length >= 2, "both answers at the Owner");
  const batch = fx.messages().slice(1);
  assert.equal(batch.length, 1);
  assert.match(batch[0], new RegExp(`\\[BOARD_REPLY\\] id=${first.id}.*YES.*\\[BOARD_REPLY\\] id=${second.id}.*NO`, "s"));
});

test("FIFO preserves one mixed batch, a standalone bots reply and the next Board message", live, async t => {
  const fx = await busyOwner(t);
  const { home, target, task } = fx;
  const ask = fx.ask("Ship build");
  for (const message of ["First follow-up", "Second follow-up"]) {
    const attachments = [{ name: message + ".txt", data: Buffer.from(message).toString("base64"), mime: "text/plain" }];
    const res = await fx.api(`/api/tasks/${task.id}/followup`, { method: "POST", body: JSON.stringify({ message, attachments }) });
    assert.equal(res.status, 200, res.text);
  }
  const answerId = await fx.answer(ask.id, "YES");
  const eventId = task.timeline.find(event => event.kind === "owner")?.id;
  assert.ok(eventId);
  for (const id of ["earlier", "latest"]) {
    const context = { kind: "nudge", taskId: task.id, eventId, ownerEpoch: task.ownerEpoch };
    enqueueDelivery(home, id, { target, message: "[HARNESS_NUDGE] " + id, context });
  }
  const worker = fx.writeScenario(fx.projWs, "triage", {
    responses: [{ actions: [{ bots: ["reply", "--result", "Checks passed", "--json"] }] }],
  });
  const launch = fx.owner("task", "run", "triage", "--home", fx.projWs, "--cwd", fx.projWs,
    "--task-id", task.id, "--bg", "--async", "--no-board", "--no-repo", "--task", "Check build");
  const sender = launch.target;
  assert.ok(typeof sender === "string");
  await waitFor(() => fx.readLog(worker.logFile).some(e => e.event === "botsAction" && e.status === 0), "Worker queues result");
  const queued = listDeliveries(home, "queued");
  assert.equal(queued.length, 6);
  assert.deepEqual(queued.slice(2, 5).map(r => r.id), [answerId, "earlier", "latest"]);
  const plain = record(JSON.parse(fx.cli(["reply", "--result", "Separate report", "--json"], {
    entry: SKILL_ENTRY, env: { HC_TERMINAL_ID: sender, HERDR_BOTS_HOME: home },
  }).stdout));
  assert.equal(plain.status, "queued");
  assert.ok(typeof plain.id === "string");
  fx.cli(["task", "followup", task.id, "--message", "Last message", "--json"]);
  assert.equal(fx.messages().length, 1);
  fx.release();
  const ids = new Set(queued.map(row => row.id));
  const confirmed = await waitFor(() => {
    const rows = listDeliveries(home, "delivered").filter(row => ids.has(row.id));
    return rows.length ? rows.map(row => row.id) : null;
  }, "mixed batch confirmation");
  assert.deepEqual(confirmed, [...ids]);
  await waitFor(() => fx.messages().some(m => m.includes("Last message")), "FIFO tail");
  await waitFor(() => !listDeliveries(home, "queued").length, "all Board receipts");
  const [batch, standalone, last] = fx.messages().slice(1);
  assert.equal(fx.messages().length, 4, JSON.stringify(fx.messages()));
  const parts = batch.split("\n\n");
  assert.equal(parts.length, 6);
  const [header, first, second, answer, nudge, report] = parts;
  assert.equal(header, "[BATCH] task_id=" + task.id + " | batch_size=5");
  const updated = await fx.readTask(task.id);
  assert.ok(updated);
  const events = updated.timeline.filter(e => e.kind === "message" || e.kind === "reply");
  for (const [index, body] of [first, second].entries()) {
    const event = events[index];
    assert.ok(event.kind === "message" && event.attachments?.length === 1);
    assert.equal(event.deliveryId, queued[index].id);
    assert.ok(body.startsWith("[TASK_FOLLOWUP]") && body.includes("event_id=" + event.id), body);
    assert.ok(body.includes(event.text) && body.includes(event.attachments[0].storageName), body);
  }
  assert.ok(answer.startsWith("[BOARD_REPLY] id=" + ask.id) && answer.includes("YES"), answer);
  assert.equal(nudge, "[HARNESS_NUDGE] latest");
  assert.ok(report.startsWith('<hc from="' + sender + '">[RESULT]') && report.endsWith("Checks passed</hc>"), report);
  assert.match(standalone, /\[RESULT\].*Separate report/);
  assert.match(last, /^\[TASK_FOLLOWUP\].*Last message/);
  assert.equal(readTerminalDelivery(home, plain.id).status, "delivered");
  assert.equal(readBoardItem(home, ask.id).delivery.status, "delivered");
  assert.equal(taskWorkers(updated)[0].status, "completed");
  assert.deepEqual(events.map(e => e.delivery), Array(4).fill("delivered"));
  assert.ok(events[0].deliveredAt);
  assert.equal(events[1].deliveredAt, events[0].deliveredAt);
  const reply = events.find(e => e.kind === "reply");
  assert.equal(reply?.id, queued[5].id);
  assert.equal(reply?.deliveredAt, events[0].deliveredAt);
});

test("a fresh Board resumes a killed holder's queued follow-up and leaves unknown input isolated", live, async t => {
  const fx = await busyOwner(t);
  const { home, target, task } = fx;
  fx.cli(["task", "followup", task.id, "--message", "Recover once", "--json"]);
  const [row] = listDeliveries(home, "queued");
  const server = readBoardServerInfo(home);
  assert.ok(server && server.home === home && server.port === fx.port && server.pid > 1);
  process.kill(server.pid, "SIGKILL");
  await waitForProcessExit(server.pid);
  const file = join(home, ".herdr-bots", "runtime", "deliveries", row.id, "state.json");
  const state = record(JSON.parse(readFileSync(file, "utf8")));
  assert.equal(state.target, target);
  assert.equal(state.sending, false);
  assert.ok(typeof state.pid === "number" && state.pid > 1 && state.pid !== process.pid);
  process.kill(state.pid, "SIGKILL");
  await waitForProcessExit(state.pid);
  assert.equal(readTerminalDelivery(home, row.id).status, "retryable");
  assert.deepEqual(listDeliveries(home, "queued"), [row]);
  const eventId = task.timeline.find(e => e.kind === "owner")?.id;
  assert.ok(eventId);
  commitDelivery(home, () => {
    const context = { kind: "nudge", taskId: task.id, eventId, ownerEpoch: task.ownerEpoch };
    enqueueDelivery(home, "uncertain", { target, message: "[HARNESS_NUDGE] uncertain", context });
    settleDelivery(home, "uncertain", "unknown");
  });
  fx.start();
  assert.notEqual(readBoardServerInfo(home)?.pid, server.pid);
  await waitFor(() => readTerminalDelivery(home, row.id).status === "queued", "replacement holder");
  fx.release();
  await waitFor(() => listDeliveries(home, "delivered").some(r => r.id === row.id), "recovered receipt");
  assert.equal(readTerminalDelivery(home, row.id).status, "delivered");
  const updated = await fx.readTask(task.id);
  const event = updated?.timeline.find(e => e.kind === "message");
  assert.equal(event?.delivery, "delivered");
  assert.equal(event?.deliveryId, row.id);
  assert.deepEqual(listDeliveries(home, "unknown").map(r => r.id), ["uncertain"]);
  await waitFor(() => fx.messages().length >= 2, "recovered input");
  assert.equal(fx.messages().length, 2);
  assert.match(fx.messages()[1], /^\[TASK_FOLLOWUP\].*Recover once$/);
});

test("handoff filters the previous epoch before the old Owner returns to idle", live, async t => {
  const fx = await busyOwner(t);
  fx.cli(["task", "followup", fx.task.id, "--message", "Previous epoch", "--json"]);
  const [old] = listDeliveries(fx.home, "queued");
  assert.equal(old.target, fx.target);
  fx.writeScenario(fx.projWs, "supervisor", { responses: [{ plain: "accepted" }] });
  const moved = validateTaskRecord(fx.owner("task", "handoff", "supervisor", "--workspace", fx.projWs));
  assert.equal(moved.ownerEpoch, fx.task.ownerEpoch + 1);
  assert.notEqual(currentTaskOwner(moved).terminalId, fx.target);
  const next = validateTaskRecord(JSON.parse(fx.cli(["task", "create", "--handler", "supervisor", "--workspace", fx.home,
    "--target-terminal-id", fx.target, "--title", "New work", "--json"]).stdout));
  fx.release();
  await waitFor(() => fx.messages().some(m => m.includes(next.id)), "next input at the old Owner");
  assert.ok(listDeliveries(fx.home, "failed").some(r => r.id === old.id));
  assert.doesNotMatch(fx.messages().slice(1).join("\n"), /Previous epoch/);
});

test("offline migration archives verified originals and the Owner continues the imported task after Board restart", live, async t => {
  const fx = await busyOwner(t);
  const { home, target } = fx;
  fx.stop();
  const now = new Date().toISOString();
  const old = createTask({
    title: "Imported", source: "cli", workspace: home, cwd: home,
    owner: { workspace: home, session: "resident", name: "supervisor", terminalId: target },
  });
  // Legacy JSON items predate assetScope; migration derives the workspace scope from home.
  const item = {
    id: "q-legacy-choice",
    home,
    title: "Legacy choice",
    summary: "",
    scope: null,
    replyTo: target,
    bot: null,
    team: null,
    role: null,
    runId: null,
    status: "open",
    fields: [],
    files: [],
    createdAt: now,
    delivery: { status: "pending", target, attempts: 0 },
  };
  const { dir, itemsDir, database } = boardPaths(home);
  const file = boardTaskFile(home, old.id);
  const ask = boardItemFile(home, item.id);
  const attachment = join(boardTaskFilesDir(home, old.id), "proof.txt");
  const broken = join(itemsDir, "broken.json");
  atomicWriteJson(file, old);
  atomicWriteJson(ask, item);
  atomicWriteJson(file + ".commit.lock", { pid: 2147483647 });
  mkdirSync(dirname(attachment), { recursive: true });
  writeFileSync(attachment, "original bytes");
  writeFileSync(broken, "{");
  const fileBytes = readFileSync(file);
  const askBytes = readFileSync(ask);
  const migrate = (...args: string[]) => record(JSON.parse(fx.cli(["migrate", ...args, "--json"]).stdout));
  const preview = migrate("--dry-run");
  assert.equal(preview.from, 3);
  assert.equal(preview.to, 3);
  assert.equal(preview.dryRun, true);
  assert.equal(record(preview.counts).tasks, 1);
  assert.equal(record(preview.counts).items, 0);
  assert.equal(record(preview.estimatedChanges).tasks, 1);
  assert.equal(record(preview.estimatedChanges).asks, 1);
  assert.equal(record(record(preview.scopeCounts).workspace).asks, 1);
  assert.deepEqual(preview.conflicts, []);
  assert.ok(Array.isArray(preview.skipped) && preview.skipped.includes("items/broken.json"));
  assert.deepEqual(readFileSync(file), fileBytes);
  assert.deepEqual(readFileSync(ask), askBytes);
  const report = migrate();
  assert.equal(report.imported, 2);
  assert.deepEqual(report.conflicts, []);
  assert.ok(existsSync(database));
  assert.match(JSON.stringify(report.warnings), /broken.json/);
  const backup = report.backupDir;
  assert.ok(typeof backup === "string" && backup.startsWith(join(dir, "legacy-json-backup-")));
  for (const path of [file, file + ".commit.lock", ask]) {
    assert.ok(!existsSync(path));
    assert.ok(existsSync(join(backup, relative(dir, path))));
  }
  assert.equal(migrate().imported, 0);
  let targetWorkspaceId: unknown;
  withBoardDatabase(home, db => {
    targetWorkspaceId = (db.prepare("SELECT host_id FROM registry").get() as { host_id?: unknown } | undefined)?.host_id;
  });
  assert.ok(typeof targetWorkspaceId === "string" && targetWorkspaceId.length > 0);
  fx.start();
  assert.deepEqual(await fx.readTask(old.id), old);
  const migratedItem = readBoardItem(home, item.id);
  assert.deepEqual(migratedItem, {
    ...item,
    assetScope: { kind: "workspace", workspaceId: targetWorkspaceId },
  });
  assert.equal(migratedItem.assetScope.kind, "workspace");
  assert.equal(migratedItem.assetScope.kind === "workspace" ? migratedItem.assetScope.workspaceId : null, targetWorkspaceId);
  assert.equal(fx.owner("task", "use", old.id).state, "active");
  fx.cli(["task", "followup", old.id, "--message", "After migration", "--json"]);
  fx.release();
  await waitFor(() => fx.messages().some(m => m.includes("After migration") && m.includes(old.id)), "continued task");
  fx.stop();
  fx.start();
  const resumed = await fx.readTask(old.id);
  assert.equal(resumed?.timeline.filter(e => e.kind === "message" && e.text === "After migration").length, 1);
  assert.equal(readFileSync(attachment, "utf8"), "original bytes");
  assert.equal(readFileSync(broken, "utf8"), "{");
  assert.equal(fx.messages().length, 2);
});

test("removed team terminals reconcile automatically and retain their trace and Pi summaries across restart", live, async t => {
  const fx = await busyOwner(t);
  const workspace = fx.projWs;
  writeBot(workspace, "helper", { description: "Inspect build" });
  writeTeam(join(workspace, ".herdr-bots"), "crew");
  fx.installFauxAdapter(workspace, true);
  const lead = fx.writeScenario(workspace, "role-leader", {
    responses: [{ actions: [{ bots: ["run", "--role", "member", "--cwd", workspace,
      "--bg", "--async", "--no-repo", "--scope", "review", "--task", "Inspect", "--json"] }] }],
  });
  const member = fx.writeScenario(workspace, "role-member", { responses: [{ plain: "Reviewed the build" }] });
  const launch = fx.owner("task", "team", "crew", "--home", workspace, "--cwd", workspace, "--no-board",
    "--bg", "--async", "--task", "Inspect build", "--task-id", fx.task.id);
  await waitFor(() => fx.readLog(lead.logFile).some(e => e.event === "botsAction"), "leader dispatch");
  const action = fx.readLog(lead.logFile).find(e => e.event === "botsAction");
  assert.equal(action?.status, 0, action?.stderr);
  await waitFor(() => fx.readLog(member.logFile).some(e => e.event === "assistantText"), "member response");
  async function worker() {
    const task = await fx.readTask(fx.task.id);
    assert.ok(task);
    return taskWorkers(task)[0];
  }
  await waitFor(async () => (await worker()).trace?.length === 2, "live Team Trace Tree");
  const initial = await worker();
  assert.equal(initial.status, "running");
  assert.equal(initial.kind, "team");
  assert.ok(initial.trace);
  const [root, child] = initial.trace;
  assert.equal(root.terminalId, launch.target);
  assert.equal(child.parent, root.terminalId);
  assert.equal(child.role, "member");
  assert.ok(child.launchId);
  for (const { terminalId } of [child, root]) {
    const kill = fx.hc(["kill", terminalId]);
    assert.equal(kill.status, 0, kill.stderr);
    await waitFor(() => fx.hc(["rm", terminalId]).status === 0, "hc rm " + terminalId);
    assert.notEqual(fx.hc(["get", terminalId, "--json"]).status, 0);
  }
  await waitFor(async () => {
    const current = await worker();
    return current.status === "archived" && current.trace?.every(node => node.endedAt);
  }, "missing Worker reconciled after grace");
  const archived = await worker();
  assert.ok(archived.endedAt);
  assert.deepEqual(archived.trace?.map(n => n.launchId), [root.launchId, child.launchId]);
  fx.stop();
  // The launch-only adapter has no reader. Reopen the persisted sessions with Board's built-in Pi verifier.
  unlinkSync(join(workspace, ".herdr-bots", "adapters", "pi.mjs"));
  fx.start();
  assert.deepEqual(await worker(), archived);
  const transcript = await fx.api("/api/terminals/transcript?id=" + child.terminalId + "&taskId=" + fx.task.id + "&roleId=" + archived.id);
  assert.equal(transcript.status, 200, transcript.text);
  const history = record(transcript.json);
  assert.equal(history.available, true, transcript.text);
  assert.equal(history.finished, true);
  assert.deepEqual(records(history.entries).map(e => e.text), ["Reviewed the build"]);
});
