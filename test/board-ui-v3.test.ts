import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { addArtifact } from "@herdr-bots/collab/artifacts";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { createOfflineUi, waitFor } from "./support/offline-ui-harness.mjs";

function urlPath(url: string): string {
  return new URL(url).pathname;
}

test("offline UI negotiates compatible protocol 2 health before loading board data", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  assert.ok(await waitFor("board navigation", () => env.findByAttribute("data-nav-label", "任务")));
  const healthIndex = env.requests.findIndex(entry =>
    entry.method === "GET" && urlPath(entry.url) === "/api/health" && entry.status === 200);
  const itemsIndex = env.requests.findIndex(entry => urlPath(entry.url) === "/api/items");
  assert.ok(healthIndex >= 0, "the Web UI requests /api/health before loading data");
  assert.ok(itemsIndex > healthIndex, "health negotiation completes before snapshot requests");
});

test("offline UI renders an upgrade prompt for an incompatible Board protocol and never loads board data", async t => {
  const fixture = await createOfflineUi(t, {
    beforeRequest: async ({ url }: { url: string }) => {
      if (urlPath(url) !== "/api/health") return undefined;
      return Response.json({ ok: true, protocolMajor: 1, capabilities: ["rest", "sse", "web"] });
    },
  });
  const { env } = fixture;
  const prompt = await waitFor("protocol error prompt", () => env.findByAttribute("data-protocol-error", "true"));
  assert.match(prompt.textContent, /protocolMajor=1/);
  assert.match(prompt.textContent, /capabilities=\[rest, sse, web\]/);
  assert.match(prompt.textContent, /protocolMajor=2/);
  assert.match(prompt.textContent, /scoped-assets/);
  assert.match(prompt.textContent, /board stop/);
  assert.equal(env.findByAttribute("data-nav-label", "任务"), null, "incompatible servers never render the normal board");
  assert.equal(env.requests.some(entry => ["/api/items", "/api/tasks", "/api/artifacts"].includes(urlPath(entry.url))), false);
  assert.equal(env.requests.some(entry => urlPath(entry.url) === "/api/events"), false);
});

test("offline UI renders a restart prompt when the health check fails", async t => {
  const fixture = await createOfflineUi(t, {
    beforeRequest: async ({ url }: { url: string }) => {
      if (urlPath(url) !== "/api/health") return undefined;
      return new Response(JSON.stringify({ error: "health probe failed" }), {
        status: 503, headers: { "Content-Type": "application/json" },
      });
    },
  });
  const { env } = fixture;
  const prompt = await waitFor("health failure prompt", () => env.findByAttribute("data-protocol-error", "true"));
  assert.match(prompt.textContent, /\/api\/health/);
  assert.match(prompt.textContent, /health probe failed/);
  assert.match(prompt.textContent, /board stop/);
  assert.equal(env.requests.some(entry => urlPath(entry.url) === "/api/items"), false);
});

test("artifacts use id for deep links, preview and delete while showing assetScope and legacy scope labels", async t => {
  const fixture = await createOfflineUi(t);
  const { work, root, info } = fixture;
  mkdirSync(join(root, "artifact-files"), { recursive: true });
  const workspaceTarget = join(root, "artifact-files", "workspace.html");
  const taskTarget = join(root, "artifact-files", "task.md");
  writeFileSync(workspaceTarget, "<!doctype html><h1>Workspace artifact</h1>");
  writeFileSync(taskTarget, "# Task artifact\n");
  const task = createTaskRecord({
    id: "task-ui", home: work, title: "UI 任务", workspace: work, cwd: work, source: "cli",
    owner: { name: "router", workspace: work, session: "per-task", terminalId: "t9911" },
  });
  const workspaceArtifact = addArtifact({
    home: work, target: workspaceTarget, name: "workspace-name", title: "工作区制品标题", scope: "legacy-ws",
  }).artifact;
  const taskArtifact = addArtifact({
    home: work, target: taskTarget, name: "task-name", title: "任务制品标题", scope: "legacy-task",
    assetScope: { kind: "task", taskId: task.id },
  }).artifact;
  assert.notEqual(workspaceArtifact.id, workspaceArtifact.name);
  assert.notEqual(taskArtifact.id, taskArtifact.name);
  const collaboration = createCollaboration({ home: work });
  const ask = collaboration.workspace().asks.create({
    title: "引用工作区制品的征询", summary: "请确认", scope: "legacy-ask", artifacts: [workspaceArtifact.id],
  });
  collaboration.task(task.id, { kind: "human" }).artifacts.link(workspaceArtifact.id);
  const workspaceScopeLabel = `workspace:${workspaceArtifact.assetScope.kind === "workspace" ? workspaceArtifact.assetScope.workspaceId : ""}`;
  const taskScopeLabel = `task:${task.id}`;

  const env = await fixture.remount();
  await waitFor("connected SSE after remount", () => env.findByAttribute("data-sse-status", "connected"));
  const askDetail = await waitFor("ask detail with linked artifact", () =>
    env.findAll(env.root, element => element.getAttribute("data-item-key") === `${work}|${ask.id}`
      && element.localName === "div")[0]);
  assert.match(askDetail.textContent, /legacy-ask/);
  assert.ok(askDetail.querySelector(`[data-item-asset-scope="${workspaceScopeLabel}"]`));
  const linkedChip = await waitFor("linked artifact chip", () =>
    env.findAll(askDetail, element => element.localName === "button" &&
      element.getAttribute("title") === "点击展开或收起制品内联预览")[0]);
  assert.match(linkedChip.textContent, /工作区制品标题/);
  assert.match(linkedChip.textContent, /legacy-ws/);
  env.click(linkedChip);
  const inlinePreview = await waitFor("inline preview by artifact id", () =>
    env.findByAttribute("data-artifact-preview", workspaceArtifact.id));
  assert.match(inlinePreview.textContent, /工作区制品标题/);

  env.window.location.hash = `#artifact=${encodeURIComponent(workspaceArtifact.id)}`;
  env.fire(env.window, "hashchange", {});
  const preview = await waitFor("deep-linked artifact preview by id", () =>
    env.findByAttribute("data-artifact-preview", workspaceArtifact.id));
  assert.match(preview.textContent, /工作区制品标题/);
  assert.match(preview.textContent, /workspace-name/);
  assert.ok(preview.querySelector(`[data-artifact-asset-scope="${workspaceScopeLabel}"][data-artifact-scope-kind="workspace"]`));
  assert.ok(preview.querySelector('[data-artifact-scope-label="legacy-ws"]'));
  assert.equal(env.window.location.hash, `#artifact=${encodeURIComponent(workspaceArtifact.id)}`);

  const workspaceRow = () => env.findAll(env.root, element => element.getAttribute("data-artifact-id") === workspaceArtifact.id)[0];
  const taskRow = () => env.findAll(env.root, element => element.getAttribute("data-artifact-id") === taskArtifact.id)[0];
  assert.match(workspaceRow().textContent, /工作区制品标题/);
  assert.match(workspaceRow().textContent, /workspace-name/);
  assert.match(workspaceRow().textContent, /legacy-ws/);
  assert.match(workspaceRow().textContent, new RegExp(workspaceScopeLabel));
  assert.match(taskRow().textContent, /任务制品标题/);
  assert.match(taskRow().textContent, /task-name/);
  assert.match(taskRow().textContent, /legacy-task/);
  assert.ok(taskRow().querySelector(`[data-artifact-asset-scope="${taskScopeLabel}"][data-artifact-scope-kind="task"]`));

  env.click(taskRow().querySelector("button")!);
  const taskPreview = await waitFor("task artifact preview", () =>
    env.findByAttribute("data-artifact-preview", taskArtifact.id));
  assert.match(taskPreview.textContent, /任务制品标题/);
  assert.ok(taskPreview.querySelector(`[data-artifact-asset-scope="${taskScopeLabel}"]`));

  env.window.location.hash = `#artifact=${encodeURIComponent(workspaceArtifact.id)}`;
  env.fire(env.window, "hashchange", {});
  await waitFor("workspace artifact preview selected", () => env.findByAttribute("data-artifact-preview", workspaceArtifact.id));
  env.click(env.findAll(env.root, element =>
    element.getAttribute("aria-label") === `删除制品 ${workspaceArtifact.id}`)[0]);
  const confirmDelete = await waitFor("delete confirm for referenced artifact", () =>
    env.findAll(workspaceRow(), element => element.localName === "button" && element.textContent.trim() === "确认")[0]);
  env.click(confirmDelete);
  const conflict = await waitFor("artifact reference conflict toast", () =>
    env.findAll(env.root, element => element.getAttribute("role") === "status"
      && element.textContent.includes("无法删除制品"))[0]);
  assert.match(conflict.textContent, /1 个 Task/);
  assert.match(conflict.textContent, /1 个 Ask/);
  assert.match(conflict.textContent, /共 2 处/);
  assert.match(conflict.textContent, /未删除/);
  assert.equal(env.root.textContent.includes("已移除制品登记"), false);
  assert.ok(workspaceRow(), "referenced artifact stays listed after a 409 conflict");
  const afterConflict = await fetch(`${info.url}/api/artifacts`, {
    headers: { Authorization: `Bearer ${info.token}` },
  }).then(response => response.json()) as { artifacts: Array<{ id: string }> };
  assert.ok(afterConflict.artifacts.some(artifact => artifact.id === workspaceArtifact.id));

  env.click(taskRow().querySelector("button")!);
  await waitFor("task artifact preview selected for delete", () => env.findByAttribute("data-artifact-preview", taskArtifact.id));
  env.click(env.findAll(env.root, element =>
    element.getAttribute("aria-label") === `删除制品 ${taskArtifact.id}`)[0]);
  const confirmTaskDelete = await waitFor("delete confirm for unreferenced artifact", () =>
    env.findAll(taskRow(), element => element.localName === "button" && element.textContent.trim() === "确认")[0]);
  env.click(confirmTaskDelete);
  await waitFor("unreferenced artifact removed from UI", () => taskRow() === undefined
    ? true
    : !env.findAll(env.root, element => element.getAttribute("data-artifact-id") === taskArtifact.id).length);
  await waitFor("artifact removal success toast", () =>
    env.findAll(env.root, element => element.getAttribute("role") === "status"
      && element.textContent.includes("已移除制品登记（源文件保留）: 任务制品标题"))[0]);
  assert.equal(existsSync(taskTarget), true, "deleting metadata keeps source files");
});

test("task cards and detail keep Task revision through v3 responses and SSE updates", async t => {
  const fixture = await createOfflineUi(t);
  const { work, root, info } = fixture;
  const task = createTaskRecord({
    id: "task-revision", home: work, title: "修订任务", workspace: work, cwd: work, source: "cli",
    owner: { name: "router", workspace: work, session: "per-task", terminalId: "t9911" },
  });
  const artifactFile = join(root, "revision-link.md");
  writeFileSync(artifactFile, "# Link\n");
  const artifact = addArtifact({
    home: work, target: artifactFile, name: "revision-link", title: "Revision link",
  }).artifact;
  const env = await fixture.remount();
  await waitFor("connected SSE", () => env.findByAttribute("data-sse-status", "connected"));
  env.click(await waitFor("tasks nav", () => env.findByAttribute("data-nav-label", "任务")));
  const card = await waitFor("task card with revision", () =>
    env.findByAttribute("data-task-card", task.id));
  assert.equal(card.getAttribute("data-task-revision"), String(task.revision));
  env.click(card);
  const detail = await waitFor("task detail with revision", () =>
    env.findByAttribute("data-task-detail-page", "true"));
  assert.equal(detail.getAttribute("data-task-revision"), String(task.revision));
  assert.match(detail.textContent, new RegExp(`rev ${task.revision}`));

  const linked = await fetch(`${info.url}/api/tasks/${task.id}/artifacts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ artifactId: artifact.id }),
  });
  const linkedText = await linked.text();
  assert.equal(linked.status, 200, linkedText);
  const payload = JSON.parse(linkedText) as { task: { revision: number } };
  assert.ok(payload.task.revision > task.revision);
  await waitFor("task detail revision updated from SSE", () =>
    env.findByAttribute("data-task-detail-page", "true")?.getAttribute("data-task-revision")
      === String(payload.task.revision));
  assert.match(env.findByAttribute("data-task-detail-page", "true")!.textContent,
    new RegExp(`rev ${payload.task.revision}`));
});
