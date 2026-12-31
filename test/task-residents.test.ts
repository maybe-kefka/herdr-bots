import { withBoardDatabase } from "./support/board-database.ts";
import { createTaskRecord, doneTaskRecord } from "@herdr-bots/collab/tasks";
import { records, waitFor } from "./support/board-server.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createSessionProvider } from "@herdr-bots/board/runner";
import { enqueueDelivery } from "@herdr-bots/collab/queue";
import { listTasks, readTask } from "@herdr-bots/collab/storage";
import { createTaskEntry, followupTaskEntry, handoffTaskEntry } from "@herdr-bots/collab/task-service";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";
import { publishDeliveries } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { answerBoardItemEntry, createTaskAskEntry } from "@herdr-bots/collab/asks";
import { cleanupTerminalDeliveries, readTerminalDelivery } from "@herdr-bots/hc/delivery";
import { callJson, localFixture, startServer } from "./support/task-handoff.ts";

async function residents(t: TestContext) {
  const fx = localFixture(t);
  const { home, second, fake } = fx;
  const labels = { kind: "agent", bot: "supervisor", role: "supervisor", mode: "rw", "bots.home": home };
  const live = { state: "live", status: "idle", cwd: second, labels };
  fake.update(state => {
    state.terminals.push(
      { ...live, address: "t31", cwd: home },
      { ...live, address: "t32", labels: { ...labels, role: "worker" } },
      { ...live, address: "t33", labels: { ...labels, "bots.home": second } },
      { ...live, address: "t34", labels: { ...labels, kind: "watcher" } },
      { ...live, address: "t35", labels: { ...labels, team: "review" } },
      { ...live, address: "t36", labels: { ...labels, mode: "ro" } },
      { ...live, address: "t37", labels: { ...labels, task: "task-other", owner: "t91" } },
      { ...live, address: "t38", state: "finished" },
      { ...live, address: "t39", name: "first" },
      { ...live, address: "t40", name: "second" },
    );
  });
  let launches = 0;
  const { info } = await startServer(t, {
    home, env: fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }),
    launchExecutor() {
      return { status: 0, stdout: JSON.stringify({ target: `t${800 + ++launches}` }), stderr: "" };
    },
  });
  const input = { handler: "supervisor", workspace: home, cwd: second };
  const create = (options = {}) => callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Reuse", ...input, ...options },
  });
  const handoff = (id: string, options = {}) => callJson(info, `/api/tasks/${id}/handoff`, {
    method: "POST", body: { ...input, ...options },
  });
  return { ...fx, info, create, handoff, launches: () => launches };
}

test("create discovers an unassigned resident by source, handler and cwd and sends the task once", async t => {
  const fx = await residents(t);
  const created = await fx.create();
  assert.equal(created.status, 200, created.text);
  assert.equal(fx.activeOwner(created.task).terminalId, "t39");
  assert.equal(fx.launches(), 0);
  assert.deepEqual(fx.fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.target), ["t39"]);
});

test("explicit selections bind exactly one resident or reject without launching or mutating tasks", async t => {
  const fx = await residents(t);
  const created = await fx.create({ targetTerminalId: "t40" });
  assert.equal(created.status, 200, created.text);
  assert.equal(fx.activeOwner(created.task).terminalId, "t40");
  const id = created.task.id;
  for (const targetTerminalId of ["t31", "t32", "t33", "t34", "t35", "t36", "t37", "t38", "t999", "first", "host/t39", "", null, 1]) {
    const response = await fx.handoff(id, { targetTerminalId });
    assert.ok([400, 409].includes(response.status), response.text);
  }
  assert.equal((await fx.handoff(id, { targetTerminalId: "t39", actor: { agent: true, hcTerminalId: "t999" } })).status, 403);
  assert.deepEqual(readTask(fx.home, id), created.task);
  assert.equal((await fx.create({ targetTerminalId: "t38" })).status, 409);
  assert.equal((await fx.create({ handler: "router", targetTerminalId: "t40" })).status, 409);
  assert.equal(listTasks(fx.home).length, 1);
  const moved = await fx.handoff(id, { targetTerminalId: "t39" });
  assert.equal(moved.status, 200, moved.text);
  assert.equal(fx.activeOwner(moved.task).terminalId, "t39");
  assert.equal(fx.launches(), 0);
});

test("explicit create and handoff preserve task-scoped resident steps after both terminals are removed", async t => {
  const { home, second: cwd, fake } = localFixture(t);
  const env = fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" });
  const context = { home, env, catalog: { defaultWorkspace: home, workspaces: [home, cwd] }, ports: boardTaskPorts };
  const handler = "supervisor";
  const sessions = ["t40", "t39"].map(address => {
    const task = createTaskRecord({
      home, cwd, workspace: home, title: "Original", source: "board",
      owner: { session: "resident", workspace: home, name: handler, terminalId: address },
    });
    doneTaskRecord({ home, task, actorName: "user" });
    const id = randomUUID();
    const dir = join(home, ".herdr-bots", "runtime", "sessions", handler);
    mkdirSync(dir, { recursive: true });
    fake.update(state => state.terminals.push({
      address, cwd, state: "live", status: "idle", argv: ["pi", "--session-dir", dir, "--session-id", id],
      labels: { kind: "agent", bot: handler, role: handler, mode: "rw", task: task.id,
        "bots.home": home, "bots.cli": "pi", "bots.launch_id": id },
    }));
    return { address, id, original: task.id, file: join(dir, `session_${id}.jsonl`) };
  });
  // Bind without a running Board so a later terminal sync cannot supply missing launch evidence.
  const created = await createTaskEntry(context, { title: "Selected", cwd, handler, targetTerminalId: "t40" });
  const moved = await handoffTaskEntry(context, {
    taskId: created.id, target: handler, cwd, targetTerminalId: "t39", actor: { kind: "human" },
  });
  const deliveries = fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.deepEqual(deliveries.map(entry => entry.target), ["t40", "t39"]);
  assert.deepEqual(moved.roles.map(role => role.trace?.[0].launchId), sessions.map(session => session.id));
  fake.update(state => { state.terminals = []; });
  const { info } = await startServer(t, { home, env, hcEnabled: true, sessionProvider: createSessionProvider() });
  for (const [index, { address, id, original, file }] of sessions.entries()) {
    writeFileSync(file, [
      { type: "session", version: 3, id, cwd },
      { type: "message", message: { role: "user", content: `[TASK] task_id=${original} | Original` } },
      { type: "message", message: { role: "assistant", content: "Private original step" } },
      { type: "message", message: { role: "user", content: deliveries[index].text } },
      { type: "message", message: { role: "assistant", content: `Selected step ${address}` } },
    ].map(row => JSON.stringify(row)).join("\n") + "\n");
    const path = `/api/terminals/transcript?id=${address}&taskId=${moved.id}&roleId=${moved.roles[index].id}`;
    const view = await callJson(info, path);
    assert.equal(view.status, 200, view.text);
    assert.equal(view.json.finished, true);
    assert.deepEqual(records(view.json.entries).map(entry => entry.text), [`Selected step ${address}`]);
    unlinkSync(file);
    assert.equal((await callJson(info, path)).json.available, false);
  }
});

function unassignedResident(t: TestContext) {
  const { home, second: cwd, fake } = localFixture(t);
  const env = fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" });
  const context = { home, env, catalog: { defaultWorkspace: home, workspaces: [home, cwd] }, ports: boardTaskPorts };
  const handler = "supervisor";
  const address = "t40";
  const dir = join(home, ".herdr-bots", "runtime", "sessions", handler);
  mkdirSync(dir, { recursive: true });
  const session = () => {
    const id = randomUUID();
    const terminal = {
      address, cwd, state: "live", status: "idle", argv: ["pi", "--session-dir", dir, "--session-id", id],
      labels: { kind: "agent", bot: handler, role: handler, mode: "rw", "bots.home": home, "bots.cli": "pi", "bots.launch_id": id },
    };
    const write = (turns: string[][]) => writeFileSync(join(dir, `session_${id}.jsonl`), [
      { type: "session", version: 3, id, cwd },
      ...turns.flatMap(([user, assistant]) => [
        { type: "message", message: { role: "user", content: user } },
        { type: "message", message: { role: "assistant", content: assistant } },
      ]),
    ].map(row => JSON.stringify(row)).join("\n") + "\n");
    return { id, terminal, write };
  };
  const start = () => startServer(t, { home, env, hcEnabled: true, sessionProvider: createSessionProvider() });
  const create = (title: string, targetTerminalId?: string) => createTaskEntry(context, { title, cwd, handler, targetTerminalId });
  const path = (task: Awaited<ReturnType<typeof create>>) =>
    `/api/terminals/transcript?id=${address}&taskId=${task.id}&roleId=${task.roles[0].id}`;
  return { home, fake, address, session, create, start, path, context };
}

async function nudgedBatch(t: TestContext, outcome: "delivered" | "unknown") {
  const { home, fake, address: target, session, create, start, path, context } = unassignedResident(t);
  const { terminal, write } = session();
  fake.update(state => state.terminals.push(terminal));
  const task = await create("Reminders", target);
  const taskId = task.id;
  const { item } = createTaskAskEntry({ ...context }, { taskId, title: "Approve?",
    actor: { kind: "owner", epoch: 1, name: "supervisor", workspace: home, terminalId: target } });
  fake.update(state => Object.assign(state.terminals.find(entry => entry.address === target), {
    status: "working", dropSendReceipt: outcome === "unknown",
  }));
  const next = await followupTaskEntry(context, {
    taskId, message: "Read first", actor: { kind: "human" },
  });
  const eventId = next.timeline.findLast(event => event.kind === "message")?.id;
  assert.ok(eventId);
  answerBoardItemEntry(home, item.id, {});
  const nudge = `[HARNESS_NUDGE] task_id=${taskId} | event_id=${eventId} | Please respond`;
  const id = `nudge-${eventId}`;
  enqueueDelivery(home, id, { target, message: nudge, context: { kind: "nudge", taskId, eventId, ownerEpoch: 1 } });
  publishDeliveries(home, context.env, { entry: runtimeEntries().boardEntry });
  fake.update(state => { state.terminals.find(entry => entry.address === target).status = "idle"; });
  await waitFor(async () => readTerminalDelivery(home, id), receipt => receipt.status === outcome);
  const batch = fake.logs().find(log => log.cmd === "send-delivered" && log.text.startsWith("[BATCH]"))?.text;
  assert.ok(typeof batch === "string" && batch.endsWith(`\n\n${nudge}`));
  assert.match(batch, /batch_size=3.*Read first.*\[BOARD_REPLY\].*Approve\?/s);
  const subset = batch.slice(0, -nudge.length - 2).replace("batch_size=3", "batch_size=2");
  write([[batch, "Verified batch"], [subset, "Forged subset"]]);
  return { home, start, url: path(task), id };
}

test("a resident recognizes only the entire nudged batch after receipt cleanup and Board restart", async t => {
  const { home, start, url, id } = await nudgedBatch(t, "delivered");
  for (const restart of [false, true]) {
    if (restart) {
      cleanupTerminalDeliveries(home, Date.now() + 2 * 86400000);
      assert.equal(readTerminalDelivery(home, id).status, "unknown");
    }
    const { info, controller } = await start();
    const view = await callJson(info, url);
    assert.deepEqual(records(view.json.entries).map(entry => entry.text), ["Verified batch"]);
    await controller.stop();
  }
});

test("a submitted mixed batch without a send confirmation cannot establish resident ownership", async t => {
  const { home, start, url } = await nudgedBatch(t, "unknown");
  withBoardDatabase(home, db => assert.deepEqual(db.prepare("SELECT head_id FROM delivery_batches").all(), []));
  const { info } = await start();
  assert.equal((await callJson(info, url)).json.available, false);
});

test("a resident's first task pins its unlabelled launch and isolates steps live and after restart", async t => {
  const { home, fake, address, session, create, start, path } = unassignedResident(t);
  const { terminal, id, write } = session();
  fake.update(state => state.terminals.push(terminal));
  const first = await create("First", address);
  doneTaskRecord({ home, task: first, actorName: "user" });
  const second = await create("Next");
  const deliveries = fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.deepEqual(deliveries.map(entry => entry.target), [address, address]);
  write([["Conversation", "Private"], [deliveries[0].text, "First step"], [deliveries[1].text, "Next step"]]);
  for (const task of [first, second]) {
    const root = readTask(home, task.id).roles[0].trace?.[0];
    assert.equal(root?.launchId, id);
    assert.equal(root.taskId, null);
  }
  for (const finished of [false, true]) {
    if (finished) fake.update(state => { state.terminals = []; });
    const { info, controller } = await start();
    for (const [task, step] of [[first, "First step"], [second, "Next step"]] as const) {
      const view = await callJson(info, path(task));
      assert.equal(view.status, 200, view.text);
      assert.equal(view.json.finished, finished);
      assert.deepEqual(records(view.json.entries).map(entry => entry.text), [step]);
    }
    assert.equal((await callJson(info, path(first).replace(first.roles[0].id, "owner-99"))).status, 403);
    assert.equal((await callJson(info, path(first).replace(first.id, "unbound"))).status, 403);
    await controller.stop();
  }
});

test("an unlabelled resident cannot substitute another launch or role at the bound address", async t => {
  const { home, fake, session, create, start, path } = unassignedResident(t);
  const original = session();
  const replacement = session();
  fake.update(state => state.terminals.push(original.terminal));
  const task = await create("First");
  const input = fake.logs().find(entry => entry.cmd === "send-delivered").text;
  original.write([[input, "Bound step"]]);
  replacement.write([[input, "Other launch"]]);
  const { info } = await start();
  const { terminal } = original;
  for (const conflict of [
    replacement.terminal,
    { ...terminal, labels: { ...terminal.labels, role: "worker" } },
    { ...terminal, labels: { ...terminal.labels, task: "unrelated" } },
    { ...terminal, labels: { ...terminal.labels, "bots.home": terminal.cwd } },
    { ...terminal, labels: { ...terminal.labels, reply_to: "t99" } },
    { ...terminal, cwd: home },
  ]) {
    fake.update(state => { state.terminals = [conflict]; });
    const refused = await callJson(info, path(task));
    assert.equal(refused.json.available, false, refused.text);
    assert.deepEqual(refused.json.entries, []);
  }
  fake.update(state => { state.terminals = []; });
  assert.deepEqual(records((await callJson(info, path(task))).json.entries).map(entry => entry.text), ["Bound step"]);
});

test("a later session at the same address cannot supply missing resident binding evidence", async t => {
  const { home, fake, address, session, create, start, path } = unassignedResident(t);
  const { terminal } = session();
  fake.update(state => state.terminals.push({ ...terminal, argv: [] }));
  const task = await create("Missing evidence", address);
  const replacement = session();
  replacement.write([[fake.logs().find(entry => entry.cmd === "send-delivered").text, "Private step"]]);
  fake.update(state => { state.terminals = [replacement.terminal]; });
  const { info } = await start();
  assert.equal((await callJson(info, path(task))).json.available, false);
  fake.update(state => { state.terminals[0].labels.task = "unrelated"; });
  assert.equal((await callJson(info, path(task))).json.available, false);
  fake.update(state => { state.terminals = []; });
  assert.equal((await callJson(info, path(task))).json.available, false);
  assert.equal(readTask(home, task.id).roles[0].trace?.[0], undefined);
});

test("create and handoff can force a new launch, exclusive of a specific terminal", async t => {
  const fx = await residents(t);
  assert.equal((await fx.create({ startNew: true, targetTerminalId: "t39" })).status, 400);
  assert.equal((await fx.create({ startNew: "true" })).status, 400);
  const created = await fx.create({ startNew: true });
  assert.equal(fx.activeOwner(created.task).terminalId, "t801");
  const moved = await fx.handoff(created.task.id, { startNew: true });
  assert.equal(fx.activeOwner(moved.task).terminalId, "t802");
  assert.equal(fx.launches(), 2);
});

test("packaged create and handoff pass the exact target or explicitly start a new handler", async t => {
  const fx = await residents(t);
  const create = (...flags: string[]) => fx.cli([
    "task", "create", "--home", fx.home, "--title", "Choose", "--handler", "supervisor", "--cwd", fx.second, "--json", ...flags,
  ]);
  const created = create("--target-terminal-id", "t40");
  assert.equal(created.status, 0, created.stderr);
  const task = JSON.parse(created.stdout);
  assert.equal(fx.activeOwner(task).terminalId, "t40");
  const moved = fx.cli([
    "task", "handoff", "supervisor", "--task-id", task.id, "--cwd", fx.second, "--target-terminal-id", "t39", "--json",
  ], fx.ownerEnv(task));
  assert.equal(moved.status, 0, moved.stderr);
  assert.equal(fx.activeOwner(JSON.parse(moved.stdout)).terminalId, "t39");
  assert.notEqual(create("--target-terminal-id", "t38").status, 0);
  assert.notEqual(create("--target-terminal-id", "t39", "--start-new").status, 0);
  const fresh = create("--start-new");
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.ok(!["t39", "t40"].includes(fx.activeOwner(JSON.parse(fresh.stdout)).terminalId));
});

test("online task commands forward the terminal choice and the explicit launch policy to Board", async t => {
  const fx = await residents(t);
  writeFileSync(join(fx.home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ defaults: { board: true } }));
  const env = { BOTS_BOARD_PORT: String(fx.info.port) };
  const task = await fx.cliOnline([
    "task", "create", "--home", fx.home, "--title", "Online", "--handler", "supervisor",
    "--target-terminal-id", "t40", "--cwd", fx.second, "--json",
  ], env);
  assert.equal(fx.activeOwner(task).terminalId, "t40");
  const move = (...args: string[]) => fx.cliOnline([
    "task", "handoff", "supervisor", "--home", fx.home, "--task-id", task.id, "--cwd", fx.second, "--json", ...args,
  ], env);
  assert.equal(fx.activeOwner(await move("--target-terminal-id", "t39")).terminalId, "t39");
  assert.equal(fx.activeOwner(await move("--start-new")).terminalId, "t801");
  assert.equal(fx.launches(), 1);
});

test("handler catalog advertises only live eligible residents with their source, cwd and status", async t => {
  const fx = await residents(t);
  const catalog = await callJson(fx.info, "/api/task-handlers");
  assert.equal(catalog.status, 200, catalog.text);
  assert.deepEqual(catalog.json.instances, ["t31", "t39", "t40"].map(terminalId => ({
    terminalId, name: "supervisor", workspace: fx.home, cwd: terminalId === "t31" ? fx.home : fx.second, status: "idle",
  })));
});

test("a failed probe of a registered resident does not silently launch a duplicate", async t => {
  const fx = await residents(t);
  const input = { cwd: fx.home };
  const first = await fx.create(input);
  assert.equal(fx.activeOwner(first.task).terminalId, "t31");
  fx.fake.update(state => { state.terminals.find(entry => entry.address === "t31").status = "blocked"; });
  const next = await fx.create(input);
  assert.equal(fx.launches(), 0);
  assert.equal(fx.activeOwner(next.task).terminalId, null);
  assert.match(next.text, /blocked/);
});
