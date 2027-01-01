
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createBoardItem } from "@herdr-bots/collab/asks";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { readTaskOrNull } from "@herdr-bots/collab/storage";
import { withBoardDatabase } from "./support/board-database.ts";
import { api } from "./support/task-feed-ui.ts";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function launchTerminal(_kind: string, target: string) {
  if (target === "router") return { terminal: "t9933" };
  return { terminal: "t9911" };
}



function orphanAsk(storeHome: string, workspace: string, title: string, taskId: string) {
  if (!readTaskOrNull(storeHome, taskId)) {
    createTaskRecord({
      home: storeHome, id: taskId, title: "Placeholder", workspace, cwd: workspace, source: "cli",
      owner: { name: "helper", workspace, session: "resident", terminalId: null },
    });
  }
  const item = createBoardItem({ home: storeHome, title, taskId });
  withBoardDatabase(storeHome, db => {
    db.exec("PRAGMA foreign_keys=OFF");
    db.prepare("DELETE FROM tasks WHERE id=?").run(taskId);
    db.exec("PRAGMA foreign_keys=ON");
  });
  return item;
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
}

async function createTask(fixture: Awaited<ReturnType<typeof createOfflineUi>>) {
  const response = await api(fixture, "/api/tasks", {
    method: "POST", body: { title: "征询联动任务", prompt: "等待确认", handler: "supervisor", workspace: fixture.work },
  });
  assert.equal(response.status, 200, response.text);
  return response.task;
}

async function createAsk(fixture: Awaited<ReturnType<typeof createOfflineUi>>, taskId: string, ownerTerminal: string, title: string) {
  const response = await api(fixture, `/api/tasks/${taskId}/asks`, {
    method: "POST",
    body: {
      title,
      summary: "请确认执行方案",
      fields: [{ name: "decision", type: "text", label: "Decision", required: true }],
      actor: { hcTerminalId: ownerTerminal, agent: true },
    },
  });
  assert.equal(response.status, 200, response.text);
  return response.item;
}

async function setInput(env: Awaited<ReturnType<typeof createOfflineUi>>["env"], element: Element, value: string) {
  Object.assign(element, { value });
  env.fire(element, "input", { bubbles: true });
  await new Promise(resolve => setTimeout(resolve, 0));
}

async function openTasks(fixture: Awaited<ReturnType<typeof createOfflineUi>>) {
  const { env } = fixture;
  const nav = await waitFor("tasks nav", () => env.findAll(env.root, element =>
    element.getAttribute("data-nav-label") === "任务")[0]);
  env.click(nav);
  await waitFor("tasks workspace", () => env.findByAttribute("data-tasks-workspace", "true"));
}

async function openTaskDetail(fixture: Awaited<ReturnType<typeof createOfflineUi>>, taskId: string) {
  const { env } = fixture;
  const card = await waitFor(`card ${taskId}`, () => env.findByAttribute("data-task-card", taskId), 8000);
  env.click(card);
  return await waitFor(`detail ${taskId}`, () => env.findByAttribute("data-task-detail-page", "true"));
}

async function selectInboxFilter(fixture: Awaited<ReturnType<typeof createOfflineUi>>, label: string) {
  const { env } = fixture;
  const nav = await waitFor(`inbox nav ${label}`, () => env.findAll(env.root, element =>
    element.getAttribute("data-nav-label") === label && element.localName === "button")[0]);
  env.click(nav);
  await new Promise(resolve => setTimeout(resolve, 0));
}

function itemRow(fixture: Awaited<ReturnType<typeof createOfflineUi>>, itemId: string) {
  const key = `${fixture.work}|${itemId}`;
  return fixture.env.findAll(fixture.env.root, element =>
    element.getAttribute("data-item-key") === key && element.localName === "button")[0] ?? null;
}

function deliveryCount(fixture: Awaited<ReturnType<typeof createOfflineUi>>, itemId: string): number {
  return fixture.fake.logs().filter((entry: { cmd: string; text: string; target: string }) =>
    entry.cmd === "send-delivered" && String(entry.text).includes(`id=${itemId}`)).length;
}

test("an inbox ask opens its task detail and deep link, including tasks from another workspace", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  const { env, home, work } = fixture;
  setupHandlers(fixture);
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  const registered = await api(fixture, "/api/workspaces/register", { method: "POST", body: { home } });
  assert.equal(registered.status, 200, registered.text);
  const created = await api(fixture, "/api/tasks", {
    method: "POST",
    body: { title: "跨工作区审核", prompt: "等待确认", handler: "supervisor", workspace: work, originWorkspace: home },
  });
  assert.equal(created.status, 200, created.text);
  assert.equal(created.task.workspace, home);
  const item = await createAsk(fixture, created.task.id, "t9911", "确认发布");
  assert.equal(item.home, home);
  const link = await waitFor("linked task title", () => env.findAll(env.root, element =>
    element.localName === "button" && element.textContent.includes("查看任务 · 跨工作区审核"))[0]);
  env.click(link);
  const page = await waitFor("linked task detail", () => env.findByAttribute("data-task-detail-page", "true"));
  assert.equal(env.window.location.hash, `#task=${created.task.id}`);
  assert.ok(page.querySelector(`[data-task-ask-card="${item.id}"]`));
});

test("the inbox keeps unavailable task links local and omits them for standalone asks", async t => {
  const fixture = await createOfflineUi(t, { launchTerminal });
  const { env, home, work } = fixture;
  setupHandlers(fixture);
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  const task = await createTask(fixture);
  const foreign = orphanAsk(work, home, "其他工作区的征询", "task-foreign");
  const missing = orphanAsk(work, work, "任务已移除", "task-missing");
  const standalone = createBoardItem({ home: work, title: "独立征询" });
  const registered = await api(fixture, "/api/workspaces/register", { method: "POST", body: { home } });
  assert.equal(registered.status, 200, registered.text);
  const select = async (item: typeof standalone) => {
    const key = `${item.home}|${item.id}`;
    const row = await waitFor("inbox row", () => env.findAll(env.root, element =>
      element.localName === "button" && element.getAttribute("data-item-key") === key)[0]);
    env.click(row);
    return waitFor("selected ask", () => env.findAll(env.root, element =>
      element.localName === "div" && element.getAttribute("data-item-key") === key)[0]);
  };
  const standaloneDetail = await select(standalone);
  assert.doesNotMatch(standaloneDetail.textContent, /查看任务/);
  for (const item of [foreign, missing]) {
    const detail = await select(item);
    assert.ok(!detail.textContent.includes(task.title));
    const link = env.findAll(detail, element => element.localName === "button" && element.textContent.includes("查看任务"))[0];
    assert.ok(link, "an unavailable task still has a shortcut");
    assert.ok(link.textContent.includes(item.taskId!));
    const hash = env.window.location.hash;
    env.click(link);
    await waitFor("missing task toast", () => env.findAll(env.root, element =>
      element.getAttribute("role") === "status" && element.textContent.includes(`未找到任务 ${item.taskId}`))[0]);
    assert.equal(env.window.location.hash, hash);
    assert.ok(env.root.contains(detail));
  }
});

test("answering a task ask in the inbox syncs the timeline, task status and filters", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env } = fixture;
  setupHandlers(fixture);
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  const task = await createTask(fixture);
  const owner = task.roles.find(role => role.role === "owner" && role.active);
  const item = await createAsk(fixture, task.id, owner.terminalId, "收件箱应答征询");

  await openTasks(fixture);
  const card = await waitFor("waiting task card", () => env.findByAttribute("data-task-card", task.id), 8000);
  await waitFor("task card pending badge", () => card.textContent.includes("待审批"));
  const modal = await openTaskDetail(fixture, task.id);
  const askCard = await waitFor("inline ask card", () => modal.querySelector(`[data-task-ask-card="${item.id}"]`), 8000);
  assert.match(askCard.textContent, /收件箱应答征询/);
  assert.match(askCard.textContent, /请确认执行方案/);
  assert.ok(askCard.querySelector('[data-task-ask-field="decision"]'), "inline ask renders its form fields");
  assert.equal(modal.querySelectorAll('[data-task-floor-role="owner"]').length, 1);
  assert.equal(modal.querySelector('[data-task-floor-process="true"]'), null, "an unavailable resident has no visible steps");
  env.click(env.findByAttribute("data-task-back", "true")!);
  await waitFor("detail closed", () => env.findByAttribute("data-task-detail-page", "true") === null);

  await selectInboxFilter(fixture, "待处理");
  const row = await waitFor("pending ask row", () => itemRow(fixture, item.id), 8000);
  env.click(row);
  const detail = await waitFor("inbox detail", () => env.findByAttribute("data-item-key", `${fixture.work}|${item.id}`)
    && env.findAll(env.root, element => element.localName === "form").length > 0);
  assert.ok(detail);
  const input = await waitFor("ask form input", () =>
    env.findAll(env.root, element => element.getAttribute("id") === `f-${item.id}-0`)[0]);
  await setInput(env, input, "GO");
  const form = await waitFor("ask form", () => env.findAll(env.root, element => element.localName === "form")[0]);
  env.fire(form, "submit", { bubbles: true, cancelable: true });

  await waitFor("item delivered", () => deliveryCount(fixture, item.id) === 1, 6000);
  const afterTask = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(afterTask.status, 200, afterTask.text);
  assert.equal(afterTask.task.status, "working");
  const askEvent = afterTask.task.timeline.filter(event => event.kind === "ask").find(event => event.itemId === item.id);
  assert.equal(askEvent?.status, "answered");
  assert.ok(afterTask.task.timeline.some(event =>
    event.kind === "status" && event.status === "working" && event.previous === "waiting"));

  await waitFor("pending row leaves inbox", () => itemRow(fixture, item.id) === null, 6000);
  await selectInboxFilter(fixture, "投递异常");
  await waitFor("failed filter has no delivered item", () => itemRow(fixture, item.id) === null);
  await selectInboxFilter(fixture, "已归档");
  const archivedRow = await waitFor("archived item row", () => itemRow(fixture, item.id), 6000);
  assert.match(archivedRow.textContent, /收件箱应答征询/);
  await selectInboxFilter(fixture, "全部");
  await waitFor("all items row", () => itemRow(fixture, item.id), 6000);

  await openTasks(fixture);
  const syncedModal = await openTaskDetail(fixture, task.id);
  const syncedAsk = await waitFor("inline answer delivered", () =>
    syncedModal.querySelector(`[data-task-ask-card="${item.id}"][data-task-ask-status="answered"][data-task-ask-delivery="delivered"]`), 8000);
  assert.match(syncedAsk.textContent, /GO/);
  assert.match(syncedAsk.textContent, /已送达/);
  assert.equal(syncedAsk.querySelector('[data-task-ask-submit="true"]'), null);
  assert.equal(deliveryCount(fixture, item.id), 1, "answering from either side delivers exactly once");
  const duplicate = await api(fixture, "/api/items/submit", {
    method: "POST", body: { home: fixture.work, id: item.id, answers: { decision: "AGAIN" } },
  });
  assert.equal(duplicate.status, 409, duplicate.text);

  const navigate = (hash: string) => {
    env.window.location.hash = hash;
    env.fire(env.window, "hashchange", {});
  };
  navigate(`#item=${item.id}`);
  await waitFor("archived item link opens from the task", () => itemRow(fixture, item.id));
  navigate(`#task=${task.id}`);
  await waitFor("task link restores the inline answer", () => env.findByAttribute("data-task-ask-card", item.id));
  navigate(`#item=${item.id}`);
  await waitFor("same item link works after leaving via task", () => itemRow(fixture, item.id));
  assert.equal(deliveryCount(fixture, item.id), 1);
});

test("inline task ask stays in sync while delivering, marks offline SSE and retries failures", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400, launchTerminal });
  const { env, work } = fixture;
  setupHandlers(fixture);
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  fixture.fake.update(state => {
    const target = state.terminals.find((entry: { address: string }) => entry.address === "t9911");
    if (target) target.status = { app: "pi", state: "working" };
  });
  const task = await createTask(fixture);
  const owner = task.roles.find(role => role.role === "owner" && role.active);
  const item = await createAsk(fixture, task.id, owner.terminalId, "内联应答征询");
  await openTasks(fixture);
  const modal = await openTaskDetail(fixture, task.id);
  const askCard = await waitFor("inline ask", () => modal.querySelector(`[data-task-ask-card="${item.id}"]`), 8000);
  const input = await waitFor("inline field", () => askCard.querySelector('[data-task-ask-field="decision"]'));
  await setInput(env, input, "INLINE");
  assert.equal(input.value, "INLINE", "the first keystrokes survive the initial render of the ask");
  env.click(askCard.querySelector('[data-task-ask-submit="true"]')!);

  const delivering = await waitFor("inline ask delivering", () =>
    modal.querySelector(`[data-task-ask-card="${item.id}"][data-task-ask-delivery="delivering"]`), 8000);
  assert.match(delivering.textContent, /投递中/);
  assert.doesNotMatch(delivering.textContent, /尝试 0 次/);
  await waitFor("inline ask explains the busy target", () =>
    delivering.textContent.includes("排队等待 t9911 空闲后自动投递（当前 working）"));
  const afterTask = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(afterTask.task.status, "working");
  const askEvent = afterTask.task.timeline.filter(event => event.kind === "ask").find(event => event.itemId === item.id);
  assert.equal(askEvent?.status, "answered");

  env.setReconnectDelay(350);
  env.dropConnections();
  await waitFor("inline ask offline marker", () =>
    modal.querySelector('[data-delivery-offline="true"]'), 4000);
  assert.match(modal.textContent, /看板离线/);
  assert.match(modal.textContent, /重连中/);
  assert.match(delivering.textContent, /终端状态暂不可用/);
  assert.doesNotMatch(delivering.textContent, /当前 working/);
  await waitFor("SSE reconnected", () => env.findByAttribute("data-sse-status", "connected"), 4000);
  await waitFor("inline ask offline marker cleared", () =>
    modal.querySelector('[data-delivery-offline="true"]') === null, 4000);

  fixture.fake.update(state => {
    const target = state.terminals.find((entry: { address: string }) => entry.address === "t9911");
    if (target) target.status = { app: "pi", state: "done" };
  });
  fixture.controller.processDeliveries();
  await waitFor("inline ask delivered", () =>
    modal.querySelector(`[data-task-ask-card="${item.id}"][data-task-ask-delivery="delivered"]`), 6000);
  assert.equal(deliveryCount(fixture, item.id), 1);
  env.click(env.findByAttribute("data-task-back", "true")!);
  await waitFor("detail closed", () => env.findByAttribute("data-task-detail-page", "true") === null);
  await selectInboxFilter(fixture, "已归档");
  await waitFor("delivered item archived", () => itemRow(fixture, item.id), 6000);
  assert.match(itemRow(fixture, item.id)!.textContent, /内联应答征询/);
  await selectInboxFilter(fixture, "待处理");
  await waitFor("pending cleared after delivery", () => itemRow(fixture, item.id) === null);

  // Failure path: blocked terminal produces delivery_failed, inline retry delivers once after recovery.
  fixture.fake.update(state => {
    const target = state.terminals.find((entry: { address: string }) => entry.address === "t9911");
    if (target) target.status = { app: "pi", state: "blocked" };
  });
  const failedItem = await createAsk(fixture, task.id, owner.terminalId, "失败重试征询");
  const answerApi = await api(fixture, "/api/items/submit", {
    method: "POST", body: { home: work, id: failedItem.id, answers: { decision: "RETRY" } },
  });
  assert.equal(answerApi.status, 200, answerApi.text);
  await waitFor("failed delivery state", async () => {
    const { items } = await api(fixture, "/api/items");
    const found = items.find(entry => entry.id === failedItem.id);
    return found?.delivery?.status === "delivery_failed";
  }, 6000);
  await waitFor("failed row in inbox anomalies", async () => {
    await selectInboxFilter(fixture, "投递异常");
    return itemRow(fixture, failedItem.id);
  }, 6000);
  await openTasks(fixture);
  const retryModal = await openTaskDetail(fixture, task.id);
  const failedCard = await waitFor("inline failed ask", () =>
    retryModal.querySelector(`[data-task-ask-card="${failedItem.id}"][data-task-ask-delivery="delivery_failed"]`), 8000);
  assert.match(failedCard.textContent, /投递失败/);
  fixture.fake.update(state => {
    const target = state.terminals.find((entry: { address: string }) => entry.address === "t9911");
    if (target) target.status = { app: "pi", state: "done" };
  });
  env.click(failedCard.querySelector('[data-task-ask-retry="true"]')!);
  await waitFor("retried ask delivered", () =>
    retryModal.querySelector(`[data-task-ask-card="${failedItem.id}"][data-task-ask-delivery="delivered"]`), 8000);
  assert.equal(deliveryCount(fixture, failedItem.id), 1);
  env.click(env.findByAttribute("data-task-back", "true")!);
  await selectInboxFilter(fixture, "已归档");
  await waitFor("retried item archived", () => itemRow(fixture, failedItem.id), 6000);
});
