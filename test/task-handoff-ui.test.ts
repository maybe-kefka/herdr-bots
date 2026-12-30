import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { readTask, writeTask } from "@herdr-bots/board/store";
import { setupHome } from "@herdr-bots/board/runner";
import { waitFor as waitForResponse } from "./support/board-server.ts";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

type UiFixture = Awaited<ReturnType<typeof createOfflineUi>>;

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

async function api(
  fixture: UiFixture, path: string, init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${fixture.info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${fixture.info.url}${path}`, {
    method: init.method ?? "GET", headers, ...(body !== undefined ? { body } : {}),
  });
  const text = await response.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text) as Record<string, any>; } catch { /* raw response */ }
  return { status: response.status, json, text };
}

async function setupHandlers(fixture: UiFixture) {
  const { work: home, root, info } = fixture;
  const secondPath = join(root, "herdr-second");
  mkdirSync(secondPath, { recursive: true });
  const second = realpathSync(secondPath);
  setupHome({ homeDir: second });
  writeBot(home, "router", {
    description: "默认路由", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "项目主管",
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review"] },
  });
  writeBot(second, "worker", {
    description: "第二工作区执行者", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  const registered = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: second }),
  });
  assert.equal(registered.status, 200);
  return { second };
}

async function openTasks(fixture: UiFixture) {
  const { env } = fixture;
  const nav = await waitFor("tasks nav", () => env.findAll(env.root, element =>
    element.getAttribute("data-nav-label") === "任务")[0]);
  env.click(nav);
  await waitFor("tasks workspace", () => env.findByAttribute("data-tasks-workspace", "true"));
  return env.findByAttribute("data-task-feed", "true");
}

async function createTask(fixture: UiFixture, body: Record<string, unknown>) {
  const response = await api(fixture, "/api/tasks", { method: "POST", body });
  assert.equal(response.status, 200, response.text);
  return response.json;
}

async function launchOption(fixture: UiFixture, key: string) {
  const { env } = fixture;
  const button = await waitFor("launch picker", () => {
    const trigger = env.findByAttribute("data-task-handler-select", "true");
    return trigger && !trigger.disabled ? trigger : null;
  });
  env.click(button);
  return waitFor("launch option", () => env.findByAttribute("data-handler-option", key));
}

async function attachRunningWorker(fixture: UiFixture, task: Record<string, any>, workerName: string) {
  const current = readTask(fixture.work, String(task.id));
  const owner = current.roles.find((role: any) => role.role === "owner" && role.active);
  const now = new Date().toISOString();
  writeTask(fixture.work, {
    ...current,
    roles: [...current.roles, {
      id: "worker-running", role: "worker", kind: "bot", name: workerName, workspace: fixture.work,
      terminalId: "t9944", ownerEpoch: current.ownerEpoch, status: "running",
      reportToTerminalId: owner?.terminalId ?? null, assignedAt: now,
    }],
    timeline: [...current.timeline, {
      id: "ev-worker-running", taskId: current.id, at: now, kind: "worker",
      action: "assigned", workerId: "worker-running", ownerEpoch: current.ownerEpoch,
      name: workerName, workspace: fixture.work, status: "running",
    }],
  } as any);
  const broadcast = await api(fixture, `/api/tasks/${task.id}/reply`, {
    method: "POST", body: { result: "worker progress", actor: { human: true } },
  });
  assert.equal(broadcast.status, 200, broadcast.text);
}

test("task detail hands off across workspaces, repeats handoff and confirms before forcing a running worker", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400 });
  const { env } = fixture;
  const { second } = await setupHandlers(fixture);
  await openTasks(fixture);

  const task = await createTask(fixture, {
    title: "跨仓移交任务", prompt: "先确认再移交", handler: "supervisor", workspace: fixture.work,
  });
  await attachRunningWorker(fixture, task, "helper");
  const card = await waitFor("task card", () => env.findByAttribute("data-task-card", task.id));
  env.click(card);
  const detail = await waitFor("task detail", () => env.findByAttribute("data-task-detail-page", "true"));
  assert.ok(detail.textContent.includes("helper"), "timeline shows running worker assignment");

  env.click(env.findByAttribute("data-task-handoff-open", "true")!);
  env.click(await launchOption(fixture, `${second}::worker`));
  await waitFor("second target selected", () => env.findByAttribute("data-task-handler-select", "true")?.value === `${second}::worker`);
  env.click(env.findByAttribute("data-task-handoff-submit", "true")!);
  const confirm = await waitFor("force confirmation", () => env.findByAttribute("data-task-handoff-confirm", "true"));
  assert.match(confirm.textContent, /helper/);
  assert.match(confirm.textContent, /强制/);
  assert.match(confirm.textContent, /归档|回报/);
  const beforeAccept = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(beforeAccept.json.ownerEpoch, 1, "confirmation must not hand off before explicit acceptance");

  env.click(env.findByAttribute("data-task-handoff-confirm-accept", "true")!);
  await waitFor("handoff timeline event", () =>
    env.findAll(detail, element => element.getAttribute("data-task-event") === "owner")
      .some(element => element.textContent.includes("移交给 worker")));
  const handed = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(handed.status, 200, handed.text);
  assert.equal(handed.json.ownerEpoch, 2);
  const secondOwner = handed.json.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(secondOwner.name, "worker");
  assert.equal(secondOwner.workspace, second);
  const archived = handed.json.roles.find((role: any) => role.role === "worker" && role.id === "worker-running");
  assert.equal(archived.status, "archived");
  assert.equal(archived.ownerEpoch, 1);
  assert.ok(archived.reportToTerminalId);
  const launch = fixture.launchCalls.at(-1)!;
  assert.equal(launch.target, "worker");
  assert.ok(launch.args.includes("--home"));
  assert.ok(launch.args.includes(second));
  assert.ok(launch.args.includes("--task-id"));
  assert.ok(launch.args.includes(task.id));

  await waitFor("owner header updated", () => {
    const button = env.findByAttribute("data-task-owner-terminal", secondOwner.terminalId ?? "");
    return button && button.textContent.includes("worker");
  });
  env.click(env.findByAttribute("data-task-handoff-open", "true")!);
  env.click(await launchOption(fixture, `${fixture.work}::supervisor`));
  await waitFor("supervisor selected", () => env.findByAttribute("data-task-handler-select", "true")?.value === `${fixture.work}::supervisor`);
  env.click(env.findByAttribute("data-task-handoff-submit", "true")!);
  await waitFor("second handoff timeline event", () =>
    env.findAll(detail, element => element.getAttribute("data-task-event") === "owner")
      .filter(element => element.textContent.includes("移交给")).length === 2);
  assert.equal(env.findByAttribute("data-task-handoff-confirm", "true"), null,
    "archived previous-epoch workers need no force confirmation");
  const repeated = await api(fixture, `/api/tasks/${task.id}`);
  assert.equal(repeated.json.ownerEpoch, 3);
  const finalOwner = repeated.json.roles.find((role: any) => role.role === "owner" && role.active);
  assert.equal(finalOwner.name, "supervisor");
  assert.equal(finalOwner.workspace, fixture.work);
  assert.equal(repeated.json.roles.filter((role: any) => role.role === "owner").length, 3);
  assert.equal(
    repeated.json.roles.find((role: any) => role.id === "worker-running").reportToTerminalId,
    archived.reportToTerminalId,
  );
});

test("cancelling the force confirmation leaves ownership untouched", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400 });
  const { env } = fixture;
  const { second } = await setupHandlers(fixture);
  await openTasks(fixture);

  const task = await createTask(fixture, {
    title: "取消移交任务", prompt: "保持原 Owner", handler: "supervisor", workspace: fixture.work,
  });
  await attachRunningWorker(fixture, task, "helper-cancel");
  const card = await waitFor("task card", () => env.findByAttribute("data-task-card", task.id));
  env.click(card);
  await waitFor("task detail", () => env.findByAttribute("data-task-detail-page", "true"));
  env.click(env.findByAttribute("data-task-handoff-open", "true")!);
  env.click(await launchOption(fixture, `${second}::worker`));
  await waitFor("second target selected", () => env.findByAttribute("data-task-handler-select", "true")?.value === `${second}::worker`);
  env.click(env.findByAttribute("data-task-handoff-submit", "true")!);
  const confirm = await waitFor("force confirmation", () => env.findByAttribute("data-task-handoff-confirm", "true"));
  assert.match(confirm.textContent, /helper-cancel/);
  env.click(env.findByAttribute("data-task-handoff-confirm-cancel", "true")!);
  await waitFor("confirmation dismissed", () => env.findByAttribute("data-task-handoff-confirm", "true") === null);
  const unchanged = readTask(fixture.work, String(task.id));
  assert.equal(unchanged.ownerEpoch, 1);
  assert.equal(unchanged.roles.find((role: any) => role.role === "owner" && role.active).name, "supervisor");
  assert.equal(unchanged.roles.find((role: any) => role.id === "worker-running").status, "running");
});

test("handoff to a workspace without handlers explicitly borrows a default definition for that cwd", async t => {
  const fixture = await createOfflineUi(t, { viewportWidth: 1400 });
  const { env, work } = fixture;
  const { second } = await setupHandlers(fixture);
  const project = join(fixture.root, "uninitialized");
  mkdirSync(project);
  const registered = await api(fixture, "/api/workspaces/register", { method: "POST", body: { home: project } });
  assert.equal(registered.status, 200, registered.text);
  await openTasks(fixture);
  const task = await createTask(fixture, { title: "借用处理器", handler: "router", workspace: work });
  await attachRunningWorker(fixture, task, "helper");
  env.click(await waitFor("task card", () => env.findByAttribute("data-task-card", task.id)));
  env.click(await waitFor("handoff", () => env.findByAttribute("data-task-handoff-open", "true")));
  const panel = await waitFor("handoff panel", () => env.findByAttribute("data-task-handoff-panel", "true"));
  const native = await launchOption(fixture, `${work}::supervisor`);
  const borrowedKey = `${work}::supervisor::${project}`;
  const borrowed = env.findByAttribute("data-handler-option", borrowedKey);
  assert.ok(borrowed, "empty workspace offers the default supervisor");
  assert.match(borrowed.textContent, /借用/);
  assert.ok(env.findByAttribute("data-handler-option", `${work}::supervisor::${second}`));
  env.click(native);
  const trigger = env.findByAttribute("data-task-handler-select", "true")!;
  await waitFor("native selection", () => trigger.value === `${work}::supervisor`);
  env.click(await launchOption(fixture, borrowedKey));
  await waitFor("borrowed selection", () => trigger.value === borrowedKey);
  assert.ok(panel.textContent.includes(project));
  env.click(env.findByAttribute("data-task-handoff-submit", "true")!);
  const confirm = await waitFor("force confirmation", () => env.findByAttribute("data-task-handoff-confirm", "true"));
  assert.ok(confirm.textContent.includes(project));
  env.click(env.findByAttribute("data-task-handoff-confirm-accept", "true")!);
  const request = await waitFor("handoff request", () => env.requests.find(entry => entry.url.endsWith(`/api/tasks/${task.id}/handoff`)));
  assert.equal(request.status, 200);
  assert.deepEqual(request.body, { handler: "supervisor", workspace: work, cwd: project, startNew: true, force: true });
  assert.equal(readTask(work, task.id).cwd, project);
  const args = fixture.launchCalls.at(-1)!.args;
  assert.equal(args[args.indexOf("--home") + 1], work);
  assert.equal(args[args.indexOf("--cwd") + 1], project);
});

test("publish and handoff pick a specific borrowed resident before showing new launch options", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work, fake } = fixture;
  const { second } = await setupHandlers(fixture);
  fake.update(state => {
    for (const address of ["t71", "t72"]) {
      state.terminals.push({
        address, state: "live", status: "idle", cwd: second,
        labels: { kind: "agent", bot: "supervisor", role: "supervisor", "bots.home": work, mode: "rw" },
      });
    }
  });
  await waitForResponse(() => api(fixture, "/api/task-handlers"), response => response.json.instances?.length === 2);
  await openTasks(fixture);
  env.click(await waitFor("publish", () => env.findByAttribute("data-task-publish-open", "true")));
  const pick = async (id: string) => {
    const choice = await waitFor("resident", () => env.findByAttribute("data-handler-terminal", id));
    assert.ok(choice.textContent.includes(second));
    assert.ok(choice.textContent.includes(work));
    assert.match(choice.textContent, /supervisor.*借用/);
    assert.ok(choice.textContent.includes(id));
    assert.equal(env.findByAttribute("data-handler-option", work + "::router"), null);
    assert.match(env.findByAttribute("data-task-handler-select", "true")!.textContent, /\+ 启动新 Handler/);
    env.click(choice);
    await waitFor("selected", () => choice.getAttribute("aria-pressed") === "true");
  };
  const title = await waitFor("title", () => env.findByAttribute("data-task-title-input", "true"));
  title.value = "选择在线终端";
  env.fire(title, "input", { bubbles: true });
  await pick("t72");
  env.click(env.findByAttribute("data-task-publish-submit", "true")!);
  await waitFor("published", () => !env.findByAttribute("data-task-publish-modal", "true"));
  const [task] = (await api(fixture, "/api/tasks")).json.tasks;
  assert.equal(task.roles[0].terminalId, "t72");
  assert.equal(task.cwd, second);
  env.click(await waitFor("card", () => env.findByAttribute("data-task-card", task.id)));
  env.click(await waitFor("handoff", () => env.findByAttribute("data-task-handoff-open", "true")));
  await pick("t71");
  env.click(env.findByAttribute("data-task-handoff-submit", "true")!);
  await waitFor("transferred", () => readTask(work, task.id).ownerEpoch === 2);
  assert.equal(readTask(work, task.id).roles.find(role => role.role === "owner" && role.active)?.terminalId, "t71");
  assert.equal(fixture.launchCalls.length, 0);
});
