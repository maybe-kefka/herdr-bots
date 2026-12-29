import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { bindTaskWorker, recordTaskWorkerReply, taskStorePath } from "../dist/board/store/index.js";
import type { TaskRecord } from "../dist/board/shared/tasks.js";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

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

async function api(
  fixture: Awaited<ReturnType<typeof createOfflineUi>>,
  path: string,
  init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${fixture.info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${fixture.info.url}${path}`, {
    method: init.method ?? "GET",
    headers,
    ...(body !== undefined ? { body } : {}),
  });
  const text = await response.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text) as Record<string, any>; } catch { /* raw */ }
  return { status: response.status, json, text };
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
  return response.json;
}

async function openTaskDetail(fixture: Awaited<ReturnType<typeof createOfflineUi>>, taskId: string) {
  const { env } = fixture;
  const card = await waitFor(`card ${taskId}`, () => env.findByAttribute("data-task-card", taskId), 8000);
  env.click(card);
  const modal = await waitFor(`detail ${taskId}`, () => env.findByAttribute("data-task-detail-modal", "true"));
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

test("per-task owners stream live SSE process, auto-collapse with conclusion and open the terminal drawer", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env } = fixture;
  setupHandlers(fixture);
  const task = await createTask(fixture, {
    title: "独占路由任务", prompt: "请路由并执行", handler: "router", workspace: fixture.work,
  });
  assert.equal(task.status, "working");
  const owner = task.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(owner.session, "per-task");
  assert.equal(owner.terminalId, "t9933");
  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);

  const floor = await waitFor("owner floor", () =>
    modal.querySelector('[data-task-floor-role="owner"][data-task-floor-terminal="t9933"]'), 8000);
  assert.equal(floor.getAttribute("data-task-floor-live"), "true");
  assert.match(floor.querySelector('[data-task-floor-status="true"]')?.textContent ?? "", /正在执行/);
  const toggle = floor.querySelector('[data-task-floor-toggle="true"]');
  assert.equal(toggle?.getAttribute("aria-expanded"), "true");
  await waitFor("initial SSE output", () =>
    floor.querySelector('[data-task-floor-output="true"]')?.textContent?.includes("READY"), 8000);
  pushOutput(fixture, "t9933", "\x1b[32mSTEP_ONE\x1b[0m\r\n");
  const output = await waitFor("incremental SSE output", () => {
    const node = floor.querySelector('[data-task-floor-output="true"]');
    return node?.textContent?.includes("STEP_ONE") ? node : null;
  }, 8000);
  assert.equal(output.textContent.includes("\x1b"), false, "terminal escape sequences are stripped");
  assert.ok(streamRequests(fixture, "t9933").some(url => url.includes("mode=observe")));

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

  env.click(floor.querySelector('[data-task-participant-terminal="t9933"]')!);
  const drawer = await waitFor("terminal drawer from participant", () =>
    env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(drawer.textContent, /t9933/);
  const overlays = env.overlays();
  const drawerOverlay = overlays.find(box => box.element.hasAttribute("data-terminal-drawer"));
  const modalOverlay = overlays.find(box => box.element.getAttribute("data-task-detail-modal") === "true");
  assert.ok(drawerOverlay && modalOverlay && drawerOverlay.zIndex > modalOverlay.zIndex,
    "terminal drawer renders above the task detail modal");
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
  const owner = first.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(owner.session, "resident");
  assert.equal(owner.terminalId, "t9911");

  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, first.id);
  await waitFor("first task reply", () => modal.textContent.includes("任务甲专属回复"));
  assert.equal(modal.textContent.includes("任务乙专属回复"), false, "other resident task replies never leak");
  assert.equal(modal.querySelectorAll('[data-task-floor="true"]').length, 0, "resident owner has no process floor");
  assert.equal(modal.querySelector('[data-task-floor-process="true"]'), null);
  assert.equal(streamRequests(fixture, "t9911").length, 0, "resident terminal output is never streamed into a task");
  pushOutput(fixture, "t9911", "RESIDENT_RAW_SECRET\r\n");
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(modal.textContent.includes("RESIDENT_RAW_SECRET"), false);
  assert.equal(modal.textContent.includes("READY"), false);

  env.click(env.findByAttribute("data-task-detail-close", "true")!);
  await waitFor("first detail closed", () => env.findByAttribute("data-task-detail-modal", "true") === null);
  const secondModal = await openTaskDetail(fixture, second.id);
  await waitFor("second task reply", () => secondModal.textContent.includes("任务乙专属回复"));
  assert.equal(secondModal.textContent.includes("任务甲专属回复"), false, "tasks remain isolated");
  assert.equal(streamRequests(fixture, "t9911").length, 0);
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
  const failures = response.json.timeline.filter(event => event.kind === "launch_failed");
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
      const owner = task.roles.find(role => role.role === "owner" && role.active);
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
      const disk = readFileSync(taskStorePath(work, id), "utf8");
      const streamed = broadcast.find(task => task.id === id);
      assert.ok(streamed);
      const failures = streamed.timeline.filter(event => event.kind === "launch_failed");
      assert.equal(failures.length, 1);
      assert.equal(failures[0].terminalId, "t9911");
      assert.equal(failures[0].exitCode, exitCode);
      assert.ok(failures[0].message.includes(reason));
      assert.deepEqual(response.json.timeline, streamed.timeline);
      assert.deepEqual(JSON.parse(disk).timeline, streamed.timeline);
      const modal = await openTaskDetail(fixture, id);
      await waitFor("resident failure reason", () => modal.textContent.includes(reason));
      for (const [source, text] of Object.entries({ disk, http: response.text, sse: update.data, modal: modal.textContent })) {
        assert.equal(text.includes(marker), false, `${source} exposed the resident terminal tail`);
      }
      env.click(env.findByAttribute("data-task-detail-close", "true")!);
      await waitFor("detail closed", () => env.findByAttribute("data-task-detail-modal", "true") === null);
    }
    assert.equal(streamRequests(fixture, "t9911").length, 0);
    assert.deepEqual(fake.logs().filter(entry => entry.cmd === "read" && entry.args.includes("t9911")), []);
  });
}

test("bound bot workers stream while running, collapse to their reply and open participant drawers", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env, work } = fixture;
  setupHandlers(fixture);
  const task = await createTask(fixture, {
    title: "执行任务", prompt: "请执行", handler: "supervisor", workspace: work,
  });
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
  await waitFor("worker SSE output", () =>
    floor.querySelector('[data-task-floor-output="true"]')?.textContent?.includes("READY"), 8000);
  pushOutput(fixture, "t9990", "BOT_WORKER_STEP\r\n");
  await waitFor("worker incremental output", () =>
    floor.querySelector('[data-task-floor-output="true"]')?.textContent?.includes("BOT_WORKER_STEP"), 8000);
  assert.ok(streamRequests(fixture, "t9990").some(url => url.includes("mode=observe")));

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

  env.click(floor.querySelector('[data-task-participant-terminal="t9990"]')!);
  const drawer = await waitFor("worker drawer", () => env.findByAttribute("data-terminal-drawer", "true"));
  assert.match(drawer.textContent, /t9990/);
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
  await waitFor("team floor ready", () => modal.querySelectorAll('[data-task-floor="true"]').length === 1);
  assert.equal(floor.getAttribute("data-task-floor-live"), "true");
  assert.match(floor.textContent, /team leader/);
  assert.match(floor.textContent, new RegExp(task.id));
  await waitFor("leader SSE output", () =>
    floor.querySelector('[data-task-floor-output="true"]')?.textContent?.includes("READY"), 8000);

  pushOutput(fixture, "t9940", "CHILD_SHOULD_NOT_APPEAR\r\n");
  await new Promise(resolve => setTimeout(resolve, 140));
  assert.equal(modal.textContent.includes("CHILD_SHOULD_NOT_APPEAR"), false, "team members never add timeline floors");
  assert.equal(streamRequests(fixture, "t9940").length, 0, "child terminals are never streamed");
  assert.equal(modal.querySelectorAll('[data-task-floor="true"]').length, 1, "only the top-level leader occupies one floor");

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
