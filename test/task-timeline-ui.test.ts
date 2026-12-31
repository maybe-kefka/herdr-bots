import assert from "node:assert/strict";
import { useTaskContext } from "@herdr-bots/collab/task-context";
import { bindTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { boardTaskDir } from "@herdr-bots/collab/paths";
import { readTask } from "@herdr-bots/collab/storage";
import { taskPromptText } from "@herdr-bots/collab/task-launch";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { answerBoardItemEntry, createTaskAskEntry, readBoardItem } from "@herdr-bots/collab/asks";
import { buildLaunchPlan } from "@herdr-bots/board/runner";
import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { record, records, waitFor as waitForResponse } from "./support/board-server.ts";
import { seedTaskTrace } from "./support/task-trace.ts";
import { api } from "./support/task-feed-ui.ts";
import { cleanEnv, createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function launchTerminal(_kind: string, target: string) {
  if (target === "router") return { terminal: "t9933" };
  if (target === "helper") return { terminal: "t9990" };
  if (target === "crew") return { terminal: "t9922" };
  return { terminal: "t9911" };
}


function setupHandlers(fixture: Awaited<ReturnType<typeof createOfflineUi>>) {
  const home = fixture.work;
  writeBot(home, "router", {
    description: "默认路由", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "项目主管",
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review"] },
  });
  writeBot(home, "helper", { description: "执行助手" });
}

async function openTasks(fixture: Awaited<ReturnType<typeof createOfflineUi>>) {
  const { env } = fixture;
  const nav = await waitFor("tasks nav", () => env.findAll(env.root, element =>
    element.getAttribute("data-nav-label") === "任务")[0]);
  env.click(nav);
  await waitFor("tasks workspace", () => env.findByAttribute("data-tasks-workspace", "true"));
}

async function createTask(fixture: Awaited<ReturnType<typeof createOfflineUi>>, body: Record<string, unknown>) {
  const response = await api(fixture, "/api/tasks", { method: "POST", body });
  assert.equal(response.status, 200, response.text);
  return response.task;
}

async function openTaskDetail(fixture: Awaited<ReturnType<typeof createOfflineUi>>, taskId: string) {
  const { env } = fixture;
  const card = await waitFor(`card ${taskId}`, () => env.findByAttribute("data-task-card", taskId), 8000);
  env.click(card);
  const modal = await waitFor(`detail ${taskId}`, () => env.findByAttribute("data-task-detail-page", "true"));
  return modal;
}

function streamRequests(fixture: Awaited<ReturnType<typeof createOfflineUi>>, terminalId: string): string[] {
  return fixture.env.requests
    .map((entry: { url: string }) => entry.url)
    .filter((url: string) => url.includes("/api/terminals/stream")
      && (url.includes(`id=${encodeURIComponent(terminalId)}`) || url.includes(`id=${terminalId}`)));
}

function pushOutput(fixture: Awaited<ReturnType<typeof createOfflineUi>>, terminal: string, data: string) {
  fixture.fake.update(state => {
    state.pushOutputToken = Number(state.pushOutputToken ?? 0) + 1;
    state.pushOutputTerminal = terminal;
    state.pushOutputData = data;
  });
}

function piSession(fixture: Awaited<ReturnType<typeof createOfflineUi>>, terminalId: string, bot: string, sessionDir?: string) {
  const id = randomUUID();
  const dir = sessionDir ?? join(fixture.work, ".herdr-bots", "runtime", "sessions", terminalId, "task-runs", randomUUID());
  mkdirSync(dir, { recursive: true });
  return (taskId: string, name = "session", sessionId = id) => {
    if (sessionId === id) fixture.fake.update(state => {
      const terminal = state.terminals.find(entry => entry.address === terminalId);
      terminal.agent = "pi";
      terminal.argv = ["pi", "--session-dir", dir, "--session-id", id];
      // Keep the launched Handler's role and mode while discarding unrelated team or watcher labels.
      const handler = terminal.labels?.bot === bot ? terminal.labels : {};
      terminal.labels = { ...handler, kind: "agent", bot, "bots.cli": "pi", "bots.home": fixture.work, "bots.launch_id": id, task: taskId };
      state.missedToken = Number(state.missedToken ?? 0) + 1;
    });
    const path = join(dir, `${name}_${sessionId}.jsonl`);
    const append = (role: string, content: unknown, fields: Record<string, unknown> = {}) => {
      appendFileSync(path, JSON.stringify({ type: "message", message: { role, content, ...fields } }) + "\n");
    };
    writeFileSync(path, JSON.stringify({ type: "session", version: 3, id: sessionId, cwd: fixture.work }) + "\n");
    append("user", `[TASK] scope=test | task_id=${taskId} | task_dir=task | Private prompt`);
    return append;
  };
}

test("two same-bot workers in one task read only their own terminal's Pi steps", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  const { work } = fixture;
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "并发派工", handler: "supervisor", workspace: work });
  const terminals = ["t9922", "t9990"];
  for (const terminalId of terminals) {
    bindTaskWorker({
      home: work, taskId: task.id, kind: "bot", name: "helper", workspace: work,
      ownerEpoch: 1, terminalId, reportToTerminalId: "t9911",
    });
    const plan = await buildLaunchPlan("helper", {
      homeOpts: work, cwd: work, cli: "pi", board: false, bg: true, taskId: task.id, task: "Inspect",
    });
    const args = plan.cliCommand.args;
    const dir = args[args.indexOf("--session-dir") + 1];
    assert.equal(dir, plan.cliCommand.sessionsDir);
    piSession(fixture, terminalId, "helper", dir)(task.id, terminalId)("assistant", `Work in ${terminalId}`);
  }
  for (const id of terminals) {
    const url = `/api/terminals/transcript?id=${id}&taskId=${task.id}`;
    const response = await waitForResponse(() => api(fixture, url), reply => reply.json.available === true);
    assert.deepEqual(records(response.json.entries).map(entry => entry.text), [`Work in ${id}`]);
  }
});

test("shared Pi directories are withheld from dedicated task floors even for a single worker", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  const { work } = fixture;
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "旧目录", handler: "supervisor", workspace: work });
  const shared = join(work, ".herdr-bots", "runtime", "sessions", "helper");
  const bind = (terminalId: string) => bindTaskWorker({
    home: work, taskId: task.id, kind: "bot", name: "helper", workspace: work,
    ownerEpoch: 1, terminalId, reportToTerminalId: "t9911",
  });
  bind("t9922");
  piSession(fixture, "t9922", "helper", shared)(task.id)("assistant", "Private first run");
  const path = (id: string) => `/api/terminals/transcript?id=${id}&taskId=${task.id}`;
  await waitForResponse(() => api(fixture, "/api/terminals/transcript?id=t9922"), reply => reply.json.available === true);
  assert.equal((await api(fixture, path("t9922"))).json.available, false);
  bind("t9990");
  piSession(fixture, "t9990", "helper", shared)(task.id)("assistant", "Other worker");
  await waitForResponse(() => api(fixture, "/api/terminals/transcript?id=t9990"), reply => reply.json.available === true);
  for (const url of [path("t9990"), path("t9922")]) {
    const snapshot = await api(fixture, url);
    assert.equal(snapshot.status, 200);
    assert.equal(snapshot.json.available, false);
    assert.deepEqual(snapshot.json.entries, []);
  }
});

test("a resumed owner cannot inherit a previous terminal's legacy transcript in the same epoch", async t => {
  const targets = ["t9933", "t9990"];
  const fixture = await createOfflineUi(t, { launchTerminal: () => ({ terminal: targets.shift() }) });
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "重拉路由", handler: "router", workspace: fixture.work });
  const shared = join(fixture.work, ".herdr-bots", "runtime", "sessions", "router");
  piSession(fixture, "t9933", "router", shared)(task.id)("assistant", "Old attempt");
  piSession(fixture, "t9990", "router", shared)(task.id)("assistant", "New attempt");
  fixture.fake.update(state => {
    state.terminals = state.terminals.filter(terminal => terminal.address !== "t9933");
  });
  const resumed = await api(fixture, `/api/tasks/${task.id}/retry`, { method: "POST", body: {} });
  assert.equal(resumed.status, 200, resumed.text);
  assert.equal(resumed.task.ownerEpoch, task.ownerEpoch);
  assert.equal(resumed.task.roles[0].terminalId, "t9990");
  const drawer = await waitForResponse(() => api(fixture, "/api/terminals/transcript?id=t9990"), reply => reply.json.available === true);
  assert.match(drawer.text, /New attempt/);
  assert.doesNotMatch(drawer.text, /Old attempt/);
  const response = await api(fixture, `/api/terminals/transcript?id=t9990&taskId=${task.id}`);
  assert.equal(response.status, 200);
  assert.deepEqual(response.json.entries, []);
});

test("task transcript selects only the assigned task session and skips unchanged history", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const start = piSession(fixture, "t9933", "router");
  const task = await createTask(fixture, {
    title: "独占路由任务", prompt: "请执行", handler: "router", workspace: fixture.work,
  });
  const append = start(task.id);
  append("assistant", "First step");
  start(`${task.id}-other`, "z-newer", randomUUID())("assistant", "Another task's work");
  const url = `/api/terminals/transcript?id=t9933&taskId=${task.id}`;
  const first = await waitForResponse(() => api(fixture, url), response => response.json.available === true);
  assert.equal(first.status, 200);
  assert.deepEqual(records(first.json.entries).map(entry => entry.text), ["First step"]);
  assert.ok(first.json.revision);
  const updateUrl = `${url}&revision=${first.json.revision}`;
  const same = await api(fixture, updateUrl);
  assert.equal(same.json.unchanged, true);
  assert.equal(same.json.entries, undefined);
  append("assistant", "Second step");
  const next = await api(fixture, updateUrl);
  assert.deepEqual(records(next.json.entries).map(entry => entry.text), ["Second step"]);
  assert.equal(next.json.keep, 1);
  assert.notEqual(next.json.revision, first.json.revision);
  const replaced = start(task.id);
  replaced("assistant", "New session");
  const changed = await api(fixture, `${url}&revision=${next.json.revision}`);
  assert.equal(changed.json.keep, 0);
  assert.deepEqual(records(changed.json.entries).map(entry => entry.text), ["New session"]);
  const resident = await createTask(fixture, {
    title: "常驻任务", prompt: "请处理", handler: "supervisor", workspace: fixture.work,
  });
  assert.equal((await api(fixture, `/api/terminals/transcript?id=t9911&taskId=${resident.id}`)).json.available, false);
  assert.equal((await api(fixture, `/api/terminals/transcript?id=t9933&taskId=${resident.id}`)).status, 403);
  fixture.fake.update(state => {
    state.terminals = state.terminals.filter(terminal => terminal.address !== "t9933");
  });
  const removed = await waitForResponse(() => api(fixture, url), response => response.status === 404 || response.json.finished === true);
  assert.equal(removed.status, 200);
  assert.equal(removed.json.finished, true);
  assert.deepEqual(records(removed.json.entries).map(entry => entry.text), ["New session"]);
  const drawer = await api(fixture, "/api/terminals/transcript?id=t9933");
  assert.match(drawer.text, /New session/);
  assert.doesNotMatch(drawer.text, /Another task's work/);
});

function transcriptRequests(fixture: Awaited<ReturnType<typeof createOfflineUi>>, terminalId: string) {
  return fixture.env.requests.filter(({ url }) => url.includes("/api/terminals/transcript?")
    && new URL(url).searchParams.get("id") === terminalId);
}

test("per-task owners show only recent steps, collapse history on completion and open their drawer", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env } = fixture;
  setupHandlers(fixture);
  const start = piSession(fixture, "t9933", "router");
  const task = await createTask(fixture, {
    title: "独占路由任务", prompt: "请路由并执行", handler: "router", workspace: fixture.work,
  });
  assert.equal(task.status, "working");
  const owner = currentTaskOwner(task);
  assert.equal(owner.session, "per-task");
  assert.equal(owner.terminalId, "t9933");
  const append = start(task.id);
  append("assistant", [
    { type: "thinking", thinking: "Check requirements" },
    { type: "text", text: "Earlier stage" },
    { type: "toolCall", id: "read", name: "read", arguments: { path: "guide.md", limit: 2 } },
  ]);
  append("toolResult", "Read result", { toolCallId: "read", durationMs: 345 });
  append("assistant", [
    { type: "text", text: "Recent stage" },
    { type: "toolCall", id: "run", name: "bash", arguments: { command: "npm test" } },
  ]);
  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);

  const floor = await waitFor("owner floor", () =>
    modal.querySelector('[data-task-floor-role="owner"][data-task-floor-terminal="t9933"]'), 8000);
  assert.equal(floor.getAttribute("data-task-floor-live"), "true");
  const toggle = await waitFor("history summary", () => floor.querySelector('[data-task-floor-toggle="true"]'));
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.match(toggle.textContent, /已完成 2 个步骤/);
  assert.doesNotMatch(floor.textContent, /Earlier stage|Check requirements|Private prompt|Read result/);
  assert.match(floor.textContent, /guide.md.*345ms.*Recent stage.*npm test.*进行中/s);
  assert.equal(floor.querySelectorAll('[data-task-step="true"]').length, 3);
  assert.equal(streamRequests(fixture, "t9933").length, 0);
  const read = floor.querySelector('[data-task-tool="read"]');
  env.click(read);
  await waitFor("tool arguments and output", () => /limit.*2.*Read result/s.test(floor.textContent));
  env.click(toggle);
  await waitFor("thinking and description", () => /思考.*Check requirements.*Earlier stage/s.test(floor.textContent));
  assert.equal(toggle.getAttribute("aria-expanded"), "true");

  const finished = await api(fixture, `/api/tasks/${task.id}/done`, {
    method: "POST", body: { result: "已交付路由结论", actor: { human: true } },
  });
  assert.equal(finished.status, 200, finished.text);
  await waitFor("owner floor completed and collapsed", () =>
    floor.getAttribute("data-task-floor-live") === "false"
    && floor.querySelector('[data-task-floor-process="true"]') === null, 8000);
  assert.equal(floor.querySelector('[data-task-floor-toggle="true"]')?.getAttribute("aria-expanded"), "false");
  assert.equal(floor.querySelector('[data-task-floor-process="true"]'), null, "process collapses after completion");
  await waitFor("owner conclusion", () =>
    floor.querySelector('[data-task-floor-conclusion="true"]')?.textContent?.includes("已交付路由结论"), 8000);

  const summary = floor.querySelector('[data-task-floor-toggle="true"]');
  assert.match(summary.textContent, /已执行 5 个步骤/);
  env.click(summary);
  await waitFor("ended history", () => floor.textContent.includes("Earlier stage"));
  assert.doesNotMatch(floor.textContent, /进行中/);
  assert.match(floor.textContent, /已交付路由结论/);
  const avatar = floor.querySelector('[data-task-floor-avatar="true"]');
  assert.equal(avatar.getAttribute("title"), "点击查看终端 t9933");
  assert.equal(avatar.querySelector("[data-bot-avatar]")?.getAttribute("title"), "点击查看终端 t9933");
  env.click(avatar);
  const drawer = await waitFor("terminal drawer from participant", () =>
    env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(drawer.textContent, /t9933/);
  assert.ok(env.overlays().some(box => box.element === drawer));
  assert.ok(env.findByAttribute("data-task-detail-page", "true")?.closest("main"),
    "the task remains in the main area behind the terminal drawer");
});

test("Owner messages keep their author and open the sending terminal after handoff", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 420, launchTerminal });
  const { env } = fixture;
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "跟进任务", handler: "supervisor", workspace: fixture.work });
  const message = "已收到补充信息。\n正在核对文件。";
  const actor = { agent: true, hcTerminalId: "t9911" };
  for (const body of [{ message }, { result: "已结清" }]) {
    const response = await api(fixture, `/api/tasks/${task.id}/reply`, { method: "POST", body: { actor, ...body } });
    assert.equal(response.status, 200, response.text);
  }
  const handed = await api(fixture, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { actor, handler: "router", workspace: fixture.work },
  });
  assert.equal(handed.status, 200, handed.text);
  await openTasks(fixture);
  const detail = await openTaskDetail(fixture, task.id);
  const row = await waitFor("owner conversation", () => detail.querySelector('[data-task-event="message"]'));
  assert.match(row.textContent, /Owner 回复/);
  assert.ok(row.textContent.includes(message));
  assert.match(detail.querySelector('[data-task-event="reply"]').textContent, /回报结果.*已结清/);
  const button = row.querySelector('button[title="点击查看终端 t9911"]');
  assert.ok(button);
  const avatar = button.querySelector('[data-bot-avatar="supervisor"]');
  assert.ok(avatar);
  assert.match(button.textContent, /supervisor.*t9911/);
  env.click(avatar);
  const drawer = await waitFor("sending terminal", () => env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(drawer.textContent, /t9911/);
});

test("failed, empty and delayed task transcripts fall back and cancel when leaving the task", async t => {
  const gate = Promise.withResolvers<void>();
  let requests = 0;
  const fixture = await createOfflineUi(t, {
    launchTerminal,
    beforeRequest: async ({ url }) => {
      if (!url.includes("/api/terminals/transcript?") || new URL(url).searchParams.get("id") !== "t9933") return;
      requests++;
      if (requests === 1) throw new Error("offline");
      if (requests === 3) await gate.promise;
    },
  });
  t.after(() => gate.resolve());
  const { env, work } = fixture;
  setupHandlers(fixture);
  const start = piSession(fixture, "t9933", "router");
  const task = await createTask(fixture, { title: "失败降级", prompt: "处理", handler: "router", workspace: work });
  const other = await createTask(fixture, { title: "常驻任务", prompt: "继续", handler: "supervisor", workspace: work });
  const append = start(task.id);
  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);
  await waitFor("first request failed", () => requests === 1 && modal.textContent.includes("工作中…"));
  const restore = () => {
    env.document.hidden = true;
    env.fire(env.document, "visibilitychange");
    env.document.hidden = false;
    env.fire(env.document, "visibilitychange");
  };
  restore();
  await waitFor("empty transcript", () => transcriptRequests(fixture, "t9933").length === 1);
  assert.match(modal.textContent, /工作中…/);
  assert.equal(modal.querySelector('[data-task-floor-process="true"]'), null);
  append("assistant", "Old private step");
  restore();
  await waitFor("pending refresh", () => requests === 3);
  restore();
  assert.equal(requests, 3, "visibility changes do not overlap pending requests");
  env.click(env.findByAttribute("data-task-back", "true")!);
  await waitFor("detail closed", () => env.findByAttribute("data-task-detail-page", "true") === null);
  const next = await openTaskDetail(fixture, other.id);
  gate.resolve();
  restore();
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(requests, 3, "leaving the task stops refreshes");
  assert.equal(transcriptRequests(fixture, "t9933").length, 1, "the pending request was aborted");
  assert.match(next.textContent, /工作中…/);
  assert.ok(transcriptRequests(fixture, "t9911").some(({ url }) => new URL(url).searchParams.get("taskId") === other.id));
  assert.doesNotMatch(next.textContent, /Old private step/);
  assert.equal(streamRequests(fixture, "t9933").length, 0);
});

test("a reused resident exposes only the selected task's turns, metadata and deltas", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const create = (title: string) => createTask(fixture, { title, handler: "supervisor", workspace: fixture.work });
  const first = await create("First");
  const second = await create("Second");
  assert.equal(second.roles[0].role, "owner");
  assert.equal(second.roles[0].reused, true);
  const append = piSession(fixture, "t9911", "supervisor")(first.id);
  append("assistant", "Private first", { model: "Private model", provider: "Private provider" });
  append("user", taskPromptText({ task: second, taskDir: "/tasks/second", eventId: second.timeline[1].id }));
  append("assistant", "Visible second");
  append("system", `[HARNESS_NUDGE] task_id=${first.id}`);
  append("assistant", "Private long".repeat(3000));
  const url = "/api/terminals/transcript?id=t9911";
  const drawer = await waitForResponse(() => api(fixture, url), reply => reply.json.available === true);
  assert.match(drawer.text, /Private first.*Visible second.*Private long/s);
  const path = `${url}&taskId=${second.id}`;
  const view = await api(fixture, path);
  assert.equal(view.status, 200);
  assert.equal(view.json.truncated, false);
  assert.deepEqual(records(view.json.entries).map(entry => entry.text), ["Visible second"]);
  assert.doesNotMatch(view.text, /Private|sessionId|totals|cwd/);
  const single = await api(fixture, `${path}&limit=1`);
  assert.equal(single.json.truncated, false);
  const delta = `${path}&revision=${view.json.revision}`;
  append("assistant", "Private update");
  assert.equal((await api(fixture, delta)).json.unchanged, true);
  append("user", `[TASK_FOLLOWUP] | task=${second.id} | task_dir=/tasks/second | continue`);
  append("assistant", "Visible update");
  const update = await api(fixture, delta);
  assert.equal(update.json.keep, 1);
  assert.deepEqual(records(update.json.entries).map(entry => entry.text), ["Visible update"]);
  const other = await api(fixture, `${url}&taskId=${first.id}&revision=${update.json.revision}`);
  assert.equal(other.json.keep, 0);
  assert.doesNotMatch(other.text, /Visible/);
  assert.match(other.text, /Private update/);
  append("assistant", "Visible second");
  const repeat = await api(fixture, `${path}&limit=1&revision=${single.json.revision}`);
  assert.equal(repeat.json.truncated, true, "a repeated step can change the task's truncation state");
  assert.notEqual(repeat.json.revision, single.json.revision);
  fixture.fake.update(state => {
    state.terminals = state.terminals.filter(terminal => terminal.address !== "t9911");
  });
  const historical = await waitForResponse(() => api(fixture, path), reply => reply.json.finished === true);
  assert.deepEqual(records(historical.json.entries).map(entry => entry.text), ["Visible second", "Visible update", "Visible second"]);
  assert.doesNotMatch(historical.text, /Private|sessionId|totals|cwd/);
  assert.match((await api(fixture, url)).text, /Private first.*Visible second/s);
});

test("a resident accepts a follow-up batch only when every event belongs to its task and epoch", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "Backlog", handler: "supervisor", workspace: fixture.work });
  const append = piSession(fixture, "t9911", "supervisor")(task.id);
  append("assistant", "Initial");
  const status = (value: string) => fixture.fake.update(state => {
    state.terminals.find(entry => entry.address === "t9911").status = value;
  });
  await useTaskContext(fixture.work, "t9911", task.id);
  status("working");
  const ids: string[] = [];
  for (const message of ["alpha", "beta"]) {
    const response = await api(fixture, `/api/tasks/${task.id}/followup`, {
      method: "POST", body: { message, attachments: [{ name: `${message}.txt`, mime: "text/plain", data: "eA==" }] },
    });
    assert.equal(response.status, 200, response.text);
    assert.ok(typeof response.json.followupEventId === "string");
    ids.push(response.json.followupEventId);
  }
  status("idle");
  const sent = await waitFor("batch", () => fixture.fake.logs().find(entry =>
    entry.cmd === "send-delivered" && entry.text.includes(ids[0])));
  assert.match(sent.text, /event_id=.*alpha.*alpha\.txt.*event_id=.*beta.*beta\.txt/s);
  for (const example of [sent.text.replace(ids[1], "other"), sent.text.replace(ids[1], ids[0]),
    sent.text.replace(ids[1], task.timeline[1].id), sent.text.replace("batch_size=2", "batch_size=3")]) {
    append("user", example);
    append("assistant", "Private");
  }
  append("user", sent.text);
  append("assistant", "Visible batch");
  const url = `/api/terminals/transcript?id=t9911&taskId=${task.id}`;
  const response = await waitForResponse(() => api(fixture, url), reply => reply.json.available === true);
  assert.deepEqual(records(response.json.entries).map(entry => entry.text), ["Initial", "Visible batch"]);
});

test("a shared resident attributes a delivered mixed batch to one task and owner epoch", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const { work: home, fake } = fixture;
  const create = (title: string) => createTask(fixture, { title, handler: "supervisor", workspace: home });
  const task = await create("Active");
  const other = await create("Other");
  const taskId = task.id;
  const target = "t9911";
  const append = piSession(fixture, target, "supervisor")(taskId);
  const status = (value: string) => fake.update(state => {
    state.terminals.find(entry => entry.address === target).status.state = value;
    state.missedToken = Number(state.missedToken ?? 0) + 1;
  });
  await useTaskContext(home, target, taskId);
  bindTaskWorker({ home, taskId, ownerEpoch: 1, kind: "bot", name: "helper", workspace: home,
    terminalId: "tw", reportToTerminalId: target });
  fake.update(state => state.terminals.push({ address: "tw", state: "live", status: "working",
    labels: { kind: "agent", owner: target, "bots.inbox_seq": "2" } }));
  const env = fake.env(cleanEnv());
  const { item } = createTaskAskEntry({ home, env }, { taskId, title: "Approve?",
    actor: { kind: "owner", epoch: 1, workspace: home, terminalId: target, name: "supervisor" } });
  status("working");
  const message = "Quoted message\n\n[BOARD_REPLY] id=example scope=- | Sample";
  const next = await api(fixture, `/api/tasks/${taskId}/followup`, { method: "POST", body: { message } });
  assert.equal(next.status, 200, next.text);
  answerBoardItemEntry(home, item.id, {});
  tryDeliverBoardItem(home, item.id, { env, waitMs: 0, entry: runtimeEntries().boardEntry });
  const result = spawnSync(process.execPath, ["skills/herdr-bots/scripts/board.mjs", "reply", "--result", "Checked"], {
    env: { ...env, HERDR_BOTS_HOME: home, HC_TERMINAL_ID: "tw", BOTS_CURRENT_BOT: "helper",
      BOTS_TASK_ID: taskId, BOTS_TASK_DIR: boardTaskDir(home, taskId) }, encoding: "utf8", timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr);
  status("idle");
  await waitFor("mixed batch receipt", () => readBoardItem(home, item.id).delivery.status === "delivered");
  const sent = fake.logs().find(entry => entry.cmd === "send-delivered" && entry.text.startsWith("[BATCH]"));
  assert.ok(sent);
  assert.match(sent.text, /batch_size=3.*Quoted message.*Approve\?.*<hc from="tw">\[RESULT\].*Checked<\/hc>$/s);
  await useTaskContext(home, target, null);
  status("working");
  const text: string = sent.text;
  append("user", text);
  append("assistant", "Verified batch");
  const url = `/api/terminals/transcript?id=${target}&taskId=${taskId}`;
  const response = await api(fixture, url);
  assert.deepEqual(records(response.json.entries).map(entry => entry.text), ["Verified batch"]);
  const activity = () => api(fixture, "/api/task-activity");
  await waitForResponse(activity, reply => reply.json[taskId] === "working" && reply.json[other.id] === "other");
  const report = text.indexOf('\n\n<hc from="tw">');
  const answer = text.indexOf(`\n\n[BOARD_REPLY] id=${item.id}`);
  assert.ok(answer > 0 && report > answer);
  for (const invalid of [
    text.replace(`task_id=${taskId}`, `task_id=${other.id}`), text.replace(`task=${taskId}`, `task=${other.id}`),
    text.replace(item.id, "missing"), text.replace('from="tw"', 'from="other"'), text.replace("Checked", "Forged"),
    text.slice(0, answer) + text.slice(report) + text.slice(answer, report),
    text.slice(0, report).replace("batch_size=3", "batch_size=2"), text.slice(0, -1), text + "x".repeat(25000),
    `[TASK_DIGEST] task_id=${taskId}\n\n${text}`,
  ]) {
    append("user", invalid);
    append("assistant", "Private");
    assert.deepEqual((await activity()).json, { [taskId]: "shared", [other.id]: "shared" });
  }
  assert.deepEqual(records((await api(fixture, url)).json.entries).map(entry => entry.text), ["Verified batch"]);
  assert.equal((await api(fixture, `/api/terminals/transcript?id=${target}&taskId=${other.id}`)).json.available, false);
  status("idle");
  for (const handler of ["router", "supervisor"]) {
    const change = await api(fixture, `/api/tasks/${taskId}/handoff`, {
      method: "POST", body: { handler, actor: { human: true }, workspace: home },
    });
    assert.equal(change.status, 200, change.text);
  }
  assert.equal((await api(fixture, `${url}&roleId=owner-3`)).json.available, false);
  const history = await api(fixture, `${url}&roleId=owner-1`);
  assert.deepEqual(records(history.json.entries).map(entry => entry.text), ["Verified batch"]);
});

test("working resident activity uses only the latest verified Pi inbound and returns no session content", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const create = (title: string) => createTask(fixture, { title, handler: "supervisor", workspace: fixture.work });
  const first = await create("Private first");
  const second = await create("Private second");
  fixture.fake.update(state => {
    state.terminals.find(entry => entry.address === "t9911").status.state = "working";
  });
  const append = piSession(fixture, "t9911", "supervisor")(first.id);
  const path = "/api/task-activity";
  const check = async (a: string, b: string) => assert.deepEqual((await api(fixture, path)).json, {
    [first.id]: a, [second.id]: b,
  });
  await waitForResponse(() => api(fixture, "/api/terminals?scope=all"),
    response => records(response.json.terminals).some(entry => entry.address === "t9911" && entry.status === "working"
      && record(entry.labels).task === first.id));
  await check("working", "other");
  const inbound = taskPromptText({ task: second, taskDir: "/tasks/second", eventId: second.timeline[1].id });
  for (const boundary of [
    "[TASK_DIGEST] | task_id=" + first.id, "ordinary prompt", inbound + "x".repeat(25000),
    `[TASK] | task=${first.id} | event_id=${second.timeline[1].id}`,
  ]) {
    append("user", inbound);
    append("assistant", "Private second response");
    await check("other", "working");
    append("user", boundary);
    await check("shared", "shared");
  }
  append("user", inbound);
  await useTaskContext(fixture.work, "t9911", first.id);
  await check("working", "other");
});

test("resident queries require one task and role and reject conflicting launch evidence", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "Scoped", handler: "supervisor", workspace: fixture.work });
  piSession(fixture, "t9911", "supervisor")(task.id)("assistant", "Visible only in scope");
  const url = "/api/terminals/transcript?id=t9911";
  const view = `${url}&taskId=${task.id}&roleId=owner-1`;
  await waitForResponse(() => api(fixture, view), reply => reply.json.available === true);
  for (const path of [`${url}&roleId=owner-1`, `${view}&taskId=wrong`, `${view}&roleId=owner-2`]) {
    const reply = await api(fixture, path);
    assert.equal(reply.status, 403);
    assert.doesNotMatch(reply.text, /Visible only/);
  }
  fixture.fake.update(state => {
    const terminal = state.terminals.find(item => item.address === "t9911");
    terminal.labels.bot = "helper";
    state.missedToken++;
  });
  const conflict = await waitForResponse(() => api(fixture, view), reply => reply.json.available === false);
  assert.doesNotMatch(conflict.text, /Visible only/);
});

test("resident reports need a bound worker and task boundaries close on ambiguous or incomplete input", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const { work } = fixture;
  const task = await createTask(fixture, { title: "Bound", handler: "supervisor", workspace: work });
  const append = piSession(fixture, "t9911", "supervisor")(task.id);
  const url = `/api/terminals/transcript?id=t9911&taskId=${task.id}`;
  append("assistant", [{ type: "toolCall", id: "early", name: "read", arguments: { path: "visible" } }]);
  append("user", "plain input");
  append("toolResult", "Private async result", { toolCallId: "early" });
  append("assistant", "Private unrelated");
  const start = `[TASK] task_id=${task.id}`;
  for (const text of [
    `${start}-suffix`, `quoted ${start}`, `${start} | task=other`, `${start}\n[TASK] task_id=other`,
    `${start} | ${"x".repeat(25000)}`, `${start} | [TASK_FOLLOWUP] | task=other`,
    `${start} | [TASK] | broken`, `[TASK_FOLLOWUP] | task=${task.id} | resume_event_id=wrong`,
    `[RESULT] task_id=${task.id} | event_id=missing | text`, `[BLOCKED] task_id=${task.id} | text`,
    `[UNKNOWN] task_id=${task.id}`, `[HARNESS_NUDGE] task_id=${task.id} | event_id=other`,
  ]) {
    append("user", text);
    append("assistant", "Private invalid");
  }
  for (const outcome of ["result", "blocked"] as const) {
    const terminalId = outcome === "result" ? "t9990" : "t9922";
    bindTaskWorker({ home: work, taskId: task.id, kind: "bot", name: "helper", workspace: work,
      ownerEpoch: 1, terminalId, reportToTerminalId: "t9911" });
    const updated = recordTaskWorkerReply({ home: work, taskId: task.id, terminalId }, outcome, "report");
    const event = updated?.timeline.find(item => item.kind === "reply" && item.outcome === outcome);
    assert.ok(event);
    const prefix = outcome === "result" ? "[RESULT] scope=release/test | " : "[BLOCKED] ";
    append("user", `${prefix}task_id=${task.id} | event_id=${event.id} | report`);
    append("assistant", `Visible ${outcome}`);
    append("system", `ordinary system message ${start}`);
    append("assistant", "Private system");
  }
  const head = taskPromptText({ task, taskDir: "/tasks/current", eventId: task.timeline[1].id });
  append("user", `[TASK] scope=test | task_id=${task.id} | task_dir=/tasks/current | ${head}`);
  append("assistant", "Visible assignment");
  append("system", `[HARNESS_NUDGE] task_id=${task.id} | event_id=${task.timeline[1].id} | remind`);
  append("assistant", "Visible nudge");
  append("toolResult", "Private orphan", { toolCallId: "early" });
  append("assistant", "Private after orphan");
  await waitForResponse(() => api(fixture, "/api/terminals/transcript?id=t9911"), reply => reply.json.available === true);
  const view = await api(fixture, url);
  assert.deepEqual(records(view.json.entries).map(entry => entry.text ?? entry.toolName),
    ["read", "Visible result", "Visible blocked", "Visible assignment", "Visible nudge"]);
  assert.doesNotMatch(view.text, /Private/);
  const tail = await api(fixture, `${url}&limit=1`);
  assert.equal(tail.json.truncated, true);
  assert.deepEqual(records(tail.json.entries).map(entry => entry.text), ["Visible nudge"]);
  for (let index = 0; index < 201; index++) append("assistant", "Private missing boundary");
  assert.equal((await api(fixture, url)).json.available, false);
});

test("a resident returning to the same terminal needs an unambiguous owner epoch and event", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  setupHandlers(fixture);
  const task = await createTask(fixture, { title: "Roundtrip", handler: "supervisor", workspace: fixture.work });
  const append = piSession(fixture, "t9911", "supervisor")(task.id);
  append("assistant", "Ambiguous legacy step");
  append("user", taskPromptText({ task, taskDir: "/tasks/first", eventId: task.timeline[1].id }));
  append("assistant", "First epoch");
  const url = `/api/terminals/transcript?id=t9911&taskId=${task.id}`;
  const before = await waitForResponse(() => api(fixture, url), reply => reply.json.available === true);
  const handoff = (handler: string) => api(fixture, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler, actor: { human: true }, workspace: fixture.work },
  });
  assert.equal((await handoff("router")).status, 200);
  const current = await handoff("supervisor");
  assert.equal(current.status, 200);
  assert.equal(currentTaskOwner(current.task)?.reused, true);
  assert.equal((await api(fixture, url)).status, 403);
  assert.equal((await api(fixture, `${url}&roleId=owner-2`)).status, 403);
  const old = await api(fixture, `${url}&roleId=owner-1&revision=${before.json.revision}`);
  assert.deepEqual(records(old.json.entries).map(entry => entry.text), ["First epoch"]);
  const event = current.task.timeline.find(item => item.kind === "owner" && item.epoch === 3);
  append("user", taskPromptText({ task, taskDir: "/tasks/third", eventId: event.id }));
  append("assistant", "Third epoch");
  const latest = await api(fixture, `${url}&roleId=owner-3&revision=${old.json.revision}`);
  assert.equal(latest.json.keep, 0);
  assert.deepEqual(records(latest.json.entries).map(entry => entry.text), ["Third epoch"]);
  assert.equal((await api(fixture, `${url}&roleId=owner-1&revision=${old.json.revision}`)).json.unchanged, true);
});

test("resident owners across multiple tasks stay isolated and never stream shared terminal output", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env } = fixture;
  setupHandlers(fixture);
  const first = await createTask(fixture, {
    title: "常驻任务甲", prompt: "甲", handler: "supervisor", workspace: fixture.work,
  });
  const second = await createTask(fixture, {
    title: "常驻任务乙", prompt: "乙", handler: "supervisor", workspace: fixture.work,
  });
  for (const [task, text] of [[first, "任务甲专属回复"], [second, "任务乙专属回复"]] as const) {
    const replied = await api(fixture, `/api/tasks/${task.id}/reply`, {
      method: "POST", body: { blocked: text, actor: { human: true } },
    });
    assert.equal(replied.status, 200, replied.text);
  }
  const append = piSession(fixture, "t9911", "supervisor")(first.id);
  append("assistant", "Step A");
  append("user", taskPromptText({ task: second, taskDir: "/tasks/second", eventId: second.timeline[1].id }));
  append("assistant", "Step B");
  await waitForResponse(() => api(fixture, "/api/terminals/transcript?id=t9911"), reply => reply.json.available === true);
  const owner = currentTaskOwner(first);
  assert.equal(owner.session, "resident");
  assert.equal(owner.terminalId, "t9911");

  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, first.id);
  await waitFor("first task reply", () => modal.textContent.includes("任务甲专属回复"));
  assert.equal(modal.textContent.includes("任务乙专属回复"), false, "other resident task replies never leak");
  const toggle = await waitFor("collapsed resident history", () => modal.querySelector('[data-task-floor-toggle="true"]'));
  assert.equal(modal.querySelector('[data-task-floor-process="true"]'), null);
  env.click(toggle);
  await waitFor("first task history", () => modal.textContent.includes("Step A"));
  assert.doesNotMatch(modal.textContent, /Step B|Private prompt/);
  assert.ok(transcriptRequests(fixture, "t9911").every(({ url }) => {
    const params = new URL(url).searchParams;
    return params.get("taskId") === first.id && params.get("roleId") === owner.id;
  }));
  assert.equal(streamRequests(fixture, "t9911").length, 0, "resident terminal output is never streamed into a task");
  pushOutput(fixture, "t9911", "RESIDENT_RAW_SECRET\r\n");
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(modal.textContent.includes("RESIDENT_RAW_SECRET"), false);
  assert.equal(modal.textContent.includes("READY"), false);

  env.click(env.findByAttribute("data-task-back", "true")!);
  await waitFor("first detail closed", () => env.findByAttribute("data-task-detail-page", "true") === null);
  const secondModal = await openTaskDetail(fixture, second.id);
  await waitFor("second task reply", () => secondModal.textContent.includes("任务乙专属回复"));
  assert.equal(secondModal.textContent.includes("任务甲专属回复"), false, "tasks remain isolated");
  env.click(await waitFor("second task toggle", () => secondModal.querySelector('[data-task-floor-toggle="true"]')));
  await waitFor("second task history", () => secondModal.textContent.includes("Step B"));
  assert.doesNotMatch(secondModal.textContent, /Step A|Private prompt/);
  assert.equal(streamRequests(fixture, "t9911").length, 0);

  env.click(secondModal.querySelector('[data-task-floor-avatar="true"]'));
  const drawer = await waitFor("resident drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  const tab = await waitFor("CLI summary", () => drawer.querySelector('[title="pi 结构化会话摘要"]'));
  env.click(tab);
  await waitFor("full terminal view", () => drawer.textContent.includes("Step A") && drawer.textContent.includes("Step B"));
  assert.match(drawer.textContent, /CLI pi/);
  assert.doesNotMatch(secondModal.textContent, /Step A/);
});

test("per-task launch failures retain one cleaned terminal excerpt across snapshot refreshes", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { fake, work } = fixture;
  setupHandlers(fixture);
  const task = await createTask(fixture, {
    title: "独占任务启动失败", prompt: "路由", handler: "router", workspace: work,
  });
  await openTasks(fixture);
  fake.update(state => {
    const terminal = state.terminals.find(entry => entry.address === "t9933");
    Object.assign(terminal, { state: "finished", exit_code: 127, output: "\x1b[31mROUTER_FAILURE\x1b[0m\n" });
  });
  const modal = await openTaskDetail(fixture, task.id);
  await waitFor("per-task failure excerpt", () => modal.textContent.includes("ROUTER_FAILURE"), 8000);
  assert.equal((await api(fixture, "/api/terminals?scope=all")).status, 200);
  const response = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(response.status, 200, response.text);
  const failures = response.task.timeline.filter(event => event.kind === "launch_failed");
  assert.equal(failures.length, 1);
  assert.match(failures[0].message, /t9933.*退出码 127.*：ROUTER_FAILURE$/);
  assert.equal(fake.logs().filter(entry => entry.cmd === "read" && entry.args.includes("t9933")).length, 1);
});

for (const { failure, exitCode, reason } of [
  { failure: "delivery failure", exitCode: null, reason: "delivery=failed" },
  { failure: "abnormal exit", exitCode: 73, reason: "退出码 73" },
]) {
  test(`shared resident ${failure} stays isolated across task records, HTTP, SSE and details`, async t => {
    const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
    const { env, fake, work } = fixture;
    setupHandlers(fixture);
    await openTasks(fixture);
    const ids: string[] = [];
    for (const title of ["常驻任务甲", "常驻任务乙"]) {
      const task = await createTask(fixture, { title, prompt: title, handler: "supervisor", workspace: work });
      const owner = currentTaskOwner(task);
      assert.equal(owner.session, "resident");
      assert.equal(owner.terminalId, "t9911");
      ids.push(task.id);
    }
    const marker = `PRIVATE_TAIL_${ids[0]}`;
    fake.update(state => {
      const terminal = state.terminals.find(entry => entry.address === "t9911");
      terminal.output = marker;
      if (exitCode === null) terminal.labels.delivery = "failed";
      else Object.assign(terminal, { state: "finished", exit_code: exitCode });
    });
    const update = await waitFor("shared failure SSE", () => env.sseEvents.find(event =>
      event.type === "tasks" && event.data.includes("launch_failed")), 8000);
    const broadcast: TaskRecord[] = JSON.parse(update.data).tasks;
    // Refresh the same snapshot to exercise failure deduplication.
    assert.equal((await api(fixture, "/api/terminals?scope=all")).status, 200);
    for (const id of ids) {
      const response = await api(fixture, `/api/tasks/${id}`);
      assert.equal(response.status, 200, response.text);
      const disk = JSON.stringify(readTask(work, id));
      const streamed = broadcast.find(task => task.id === id);
      assert.ok(streamed);
      const failures = streamed.timeline.filter(event => event.kind === "launch_failed");
      assert.equal(failures.length, 1);
      assert.equal(failures[0].terminalId, "t9911");
      assert.equal(failures[0].exitCode, exitCode);
      assert.ok(failures[0].message.includes(reason));
      assert.deepEqual(response.task.timeline, streamed.timeline);
      assert.deepEqual(JSON.parse(disk).timeline, streamed.timeline);
      const modal = await openTaskDetail(fixture, id);
      await waitFor("resident failure reason", () => modal.textContent.includes(reason));
      for (const [source, text] of Object.entries({ disk, http: response.text, sse: update.data, modal: modal.textContent })) {
        assert.equal(text.includes(marker), false, `${source} exposed the resident terminal tail`);
      }
      env.click(env.findByAttribute("data-task-back", "true")!);
      await waitFor("detail closed", () => env.findByAttribute("data-task-detail-page", "true") === null);
    }
    assert.equal(streamRequests(fixture, "t9911").length, 0);
    assert.deepEqual(fake.logs().filter(entry => entry.cmd === "read" && entry.args.includes("t9911")), []);
  });
}

test("bound workers refresh steps incrementally and stop after their reply", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env, work } = fixture;
  setupHandlers(fixture);
  const start = piSession(fixture, "t9990", "helper");
  const task = await createTask(fixture, {
    title: "执行任务", prompt: "请执行", handler: "supervisor", workspace: work,
  });
  const append = start(task.id);
  append("assistant", [
    { type: "text", text: "Start work" },
    { type: "toolCall", name: "edit", id: "edit", arguments: { path: "test.ts" } },
  ]);
  bindTaskWorker({
    home: work, taskId: task.id, kind: "bot", name: "helper", workspace: work,
    ownerEpoch: 1, terminalId: "t9990", reportToTerminalId: "t9911",
  });
  const touched = await api(fixture, `/api/tasks/${task.id}/followup`, {
    method: "POST", body: { message: "开始执行" },
  });
  assert.equal(touched.status, 200, touched.text);

  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);
  const floor = await waitFor("bot worker floor", () =>
    modal.querySelector('[data-task-floor-role="worker"][data-task-floor-terminal="t9990"]'), 8000);
  assert.equal(floor.getAttribute("data-task-floor-live"), "true");
  assert.match(floor.textContent, /worker · --task-id/);
  await waitFor("worker initial tool", () => floor.textContent.includes("进行中"));
  env.click(floor.querySelector('[data-task-tool="edit"]'));
  await waitFor("pending tool", () => floor.textContent.includes("等待结果…"));
  append("toolResult", "Updated file", { toolCallId: "edit", durationMs: 25 });
  append("assistant", [{ type: "toolCall", name: "bash", id: "bash", arguments: { command: "npm test" } }]);
  await waitFor("worker incremental update", () => floor.textContent.includes("Updated file"), 6500);
  assert.match(floor.textContent, /Start work.*25ms.*Updated file.*npm test.*进行中/s);
  assert.equal(floor.querySelectorAll('[data-task-step="true"]').length, 3);
  assert.ok(transcriptRequests(fixture, "t9990").some(({ url }) => new URL(url).searchParams.has("revision")));
  assert.equal(streamRequests(fixture, "t9990").length, 0);

  recordTaskWorkerReply(
    { home: work, taskId: task.id, terminalId: "t9990" },
    "result",
    "Bot 完成结论",
  );
  const closed = await api(fixture, `/api/tasks/${task.id}/done`, {
    method: "POST", body: { result: "整体完成", actor: { human: true } },
  });
  assert.equal(closed.status, 200, closed.text);
  await waitFor("worker floor collapsed", () =>
    floor.getAttribute("data-task-floor-live") === "false"
    && floor.querySelector('[data-task-floor-process="true"]') === null, 8000);
  await waitFor("worker conclusion", () =>
    floor.querySelector('[data-task-floor-conclusion="true"]')?.textContent?.includes("Bot 完成结论"), 8000);

  await new Promise(resolve => setTimeout(resolve, 200));
  const count = transcriptRequests(fixture, "t9990").length;
  await new Promise(resolve => setTimeout(resolve, 3000));
  assert.equal(transcriptRequests(fixture, "t9990").length, count, "completed floors no longer refresh");
  const avatar = floor.querySelector('[data-task-floor-avatar="true"]');
  assert.equal(avatar.getAttribute("title"), "点击查看终端 t9990");
  assert.equal(avatar.querySelector("[data-bot-avatar]")?.getAttribute("title"), "点击查看终端 t9990");
  env.click(avatar);
  const drawer = await waitFor("worker drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(drawer.textContent, /t9990/);
});

test("team trace loads only expanded members and opens a reclaimed member directly in the summary drawer", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env, work, fake } = fixture;
  const { task, lead } = seedTaskTrace(work, fake);
  const run = lead.terminal.labels.run;
  fake.update(state => {
    state.terminals.find(entry => entry.address === "t-review").status.state = "blocked";
    state.terminals.push(
      { address: "t-live", state: "live", labels: { kind: "job", job: "build", owner: "t-lead", run } },
      ...["t-lead", "t-review", "t-review"].map((owner, index) => ({
        address: `t-old-${index}`, state: "finished", labels: { kind: "job", job: "lint", owner, run },
      })),
    );
    state.missedToken++;
  });
  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);
  const row = await waitFor("review member", () => modal.querySelector('[data-team-node="t-review"]'));
  assert.match(row.textContent, /reviewer.*inspect.*t-review.*已阻塞/s);
  assert.ok(modal.querySelector('[data-team-node="t-live"]'));
  const ended = modal.querySelector('[data-team-summary="ended"]');
  assert.ok(ended);
  assert.equal(ended.textContent, "已结束 1 个作业");
  assert.equal(ended.getAttribute("aria-expanded"), "false");
  assert.equal(modal.querySelectorAll('[data-team-node]').length, 2);
  env.click(ended);
  await waitFor("ended top-level job", () => modal.querySelector('[data-team-node="t-old-0"]'));
  assert.equal(ended.getAttribute("aria-expanded"), "true");
  assert.equal(modal.querySelectorAll('[data-team-node]').length, 3);
  assert.equal(modal.querySelectorAll('[data-team-node="t-child"]').length, 0);
  assert.equal(modal.querySelectorAll('[data-team-node="t-job"]').length, 0);
  assert.equal(modal.querySelector('[data-team-node="t-watch"]'), null);
  assert.equal(transcriptRequests(fixture, "t-review").length, 0);
  const toggle = row.querySelector('[data-team-toggle="true"]');
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  env.click(toggle);
  await waitFor("one member flow", () => row.textContent.includes("Step from t-review"));
  assert.equal(transcriptRequests(fixture, "t-review").length, 1);
  const nested = row.querySelector('[data-team-summary="ended"]');
  assert.equal(nested.textContent, "已结束 2 个作业");
  assert.equal(row.querySelectorAll('[data-team-node]').length, 1);
  env.click(nested);
  await waitFor("ended member jobs", () => row.querySelectorAll('[data-team-node]').length === 3);
  env.click(nested);
  await waitFor("hide member jobs", () => row.querySelectorAll('[data-team-node]').length === 1);
  const child = row.querySelector('[data-team-node="t-child"]');
  assert.ok(child);
  assert.match(child.textContent, /1 个作业运行中/);
  assert.equal(transcriptRequests(fixture, "t-child").length, 0);
  assert.equal(row.querySelectorAll('[data-team-node="t-job"]').length, 0);
  env.click(child.querySelector('[data-team-toggle="true"]'));
  await waitFor("child flow", () => child.textContent.includes("Step from t-child"));
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.match(toggle.getAttribute("aria-label"), /收起 t-review 执行步骤和子项/);
  const job = child.querySelector('[data-team-node="t-job"]');
  assert.ok(job);
  assert.equal(job.querySelector('[data-team-toggle="true"]'), null);
  env.click(toggle);
  await waitFor("collapse member", () => !row.textContent.includes("Step from t-review"));
  assert.equal(row.querySelectorAll('[data-team-node="t-child"]').length, 0);
  env.document.hidden = true;
  env.fire(env.document, "visibilitychange");
  env.document.hidden = false;
  env.fire(env.document, "visibilitychange");
  recordTaskWorkerReply({ home: work, taskId: task.id, terminalId: "t-lead" }, "result", "Team complete");
  fake.update(state => {
    state.terminals = state.terminals.filter(entry => !["t-lead", "t-review", "t-child", "t-job", "t-live"].includes(entry.address));
    state.missedToken++;
  });
  await waitFor("team conclusion", () => modal.textContent.includes("Team complete"));
  const archive = modal.querySelector('[data-team-summary="archive"]');
  assert.ok(archive);
  assert.equal(archive.textContent, "含 2 个子 Agent · 5 个作业");
  assert.equal(archive.getAttribute("aria-expanded"), "false");
  assert.equal(modal.querySelectorAll('[data-team-node]').length, 0);
  assert.equal(transcriptRequests(fixture, "t-review").length, 1);
  env.click(archive);
  const history = await waitFor("archived member", () => modal.querySelector('[data-team-node="t-review"]'));
  await waitFor("retired terminal", () => history.textContent.includes("已结束"));
  assert.equal(modal.querySelectorAll('[data-team-node]').length, 3);
  assert.equal(archive.getAttribute("aria-expanded"), "true");
  env.click(history.querySelector('[data-team-toggle="true"]'));
  await waitFor("member history", () => history.textContent.includes("Step from t-review"));
  assert.equal(transcriptRequests(fixture, "t-review").length, 2);
  env.click(archive);
  await waitFor("hide history", () => modal.querySelectorAll('[data-team-node]').length === 0);
  assert.equal(archive.getAttribute("aria-expanded"), "false");
  env.click(archive);
  const terminal = await waitFor("member drawer button", () => modal.querySelector('[data-task-participant-terminal="t-review"]'));
  env.click(terminal);
  const drawer = await waitFor("historical drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  await waitFor("summary", () => drawer.textContent.includes("Step from t-review"));
  assert.doesNotMatch(drawer.textContent, /hc attach|交互终端|kill/);
  assert.equal(streamRequests(fixture, "t-review").length, 0);
  assert.equal(transcriptRequests(fixture, "t-child").length, 1);
  for (const id of ["t-job", "t-watch", "t-foreign"]) assert.equal(transcriptRequests(fixture, id).length, 0);
});

test("team runs occupy one leader floor, ignore child terminals and open participant drawers", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env, work } = fixture;
  setupHandlers(fixture);
  fixture.fake.update(state => {
    state.terminals.push({
      address: "t9940", parent: "t9922", name: "crew-member", agent: "pi", cwd: work,
      state: "live", status: { app: "pi", state: "working" }, cols: 80, rows: 24,
      labels: { kind: "agent", team: "crew", role: "member" },
    });
  });
  const task = await createTask(fixture, {
    title: "团队任务", prompt: "团队执行", handler: "supervisor", workspace: work,
  });
  bindTaskWorker({
    home: work, taskId: task.id, kind: "team", name: "crew", workspace: work,
    ownerEpoch: 1, terminalId: "t9922", reportToTerminalId: "t9911",
  });
  const touched = await api(fixture, `/api/tasks/${task.id}/followup`, {
    method: "POST", body: { message: "团队开始" },
  });
  assert.equal(touched.status, 200, touched.text);

  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);
  const floor = await waitFor("team leader floor", () =>
    modal.querySelector('[data-task-floor-role="team-leader"][data-task-floor-terminal="t9922"]'), 8000);
  await waitFor("resident and team floors", () => modal.querySelectorAll('[data-task-floor="true"]').length === 2);
  assert.equal(floor.getAttribute("data-task-floor-live"), "true");
  assert.match(floor.textContent, /team leader/);
  assert.match(floor.textContent, new RegExp(task.id));
  await waitFor("leader fallback", () => transcriptRequests(fixture, "t9922").length);
  assert.match(floor.textContent, /工作中…/);
  assert.equal(floor.querySelector('[data-task-floor-process="true"]'), null);
  assert.equal(streamRequests(fixture, "t9922").length, 0);
  assert.equal(transcriptRequests(fixture, "t9940").length, 0);

  pushOutput(fixture, "t9940", "CHILD_SHOULD_NOT_APPEAR\r\n");
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.equal(modal.textContent.includes("CHILD_SHOULD_NOT_APPEAR"), false, "team members never add timeline floors");
  assert.equal(streamRequests(fixture, "t9940").length, 0, "child terminals are never streamed");
  assert.equal(modal.querySelectorAll('[data-task-floor-role="team-leader"]').length, 1);
  assert.equal(modal.querySelectorAll('[data-task-floor="true"]').length, 2, "only the owner and top-level leader occupy floors");

  env.click(floor.querySelector('[data-task-participant-terminal="t9922"]')!);
  const leaderDrawer = await waitFor("leader drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(leaderDrawer.textContent, /t9922/);
  env.click(env.findByAttribute("aria-label", "关闭终端检视器")!);
  await waitFor("leader drawer closed", () => env.findByAttribute("data-terminal-drawer", "true") === null);

  env.click(modal.querySelector('[data-task-owner-terminal="t9911"]')!);
  const ownerDrawer = await waitFor("owner drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(ownerDrawer.textContent, /t9911/);

  recordTaskWorkerReply(
    { home: work, taskId: task.id, terminalId: "t9922" },
    "result",
    "Team 结论",
  );
  const closed = await api(fixture, `/api/tasks/${task.id}/done`, {
    method: "POST", body: { result: "总结", actor: { human: true } },
  });
  assert.equal(closed.status, 200, closed.text);
  await waitFor("team floor collapsed", () =>
    floor.getAttribute("data-task-floor-live") === "false"
    && floor.querySelector('[data-task-floor-process="true"]') === null, 8000);
  await waitFor("team conclusion", () =>
    floor.querySelector('[data-task-floor-conclusion="true"]')?.textContent?.includes("Team 结论"), 8000);
});
