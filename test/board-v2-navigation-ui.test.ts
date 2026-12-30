import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { workspaceTerminalGroups } from "@herdr-bots/board-ui/entities/terminal/model";
import type { TerminalView } from "@herdr-bots/board-ui/entities/terminal/types";
import { createOfflineUi, openFilesView, waitFor } from "./support/offline-ui-harness.mjs";

const UI = join(PACKAGE_ROOT, "packages", "board-ui", "src");
const readUI = (relativePath: string) => readFileSync(join(UI, relativePath), "utf8");
const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");

function terminal(overrides: Partial<TerminalView> & { address: string }): TerminalView {
  return {
    name: null,
    agent: "pi",
    cwd: null,
    state: "live",
    status: "idle",
    turn: null,
    where: null,
    parent: null,
    exitCode: null,
    labels: {},
    group: "idle",
    workspaceMatch: true,
    workspace: "/work/a",
    kind: "agent",
    ...overrides,
  };
}

test("board v2 navigation keeps App slim and exposes accordion, SSE dot, workspace tabs and centered width", () => {
  const app = readUI("app/App.tsx");
  const topStrip = readUI("app/ui/TopStrip.tsx");
  const sidebar = readUI("widgets/sidebar/Sidebar.tsx");
  const workspacePage = readUI("app/ui/WorkspacePage.tsx");
  const controls = readUI("app/ui/WorkspaceControls.tsx");
  const runs = readUI("widgets/workspace-page/WorkspaceRunsTab.tsx");
  const assets = readUI("widgets/workspace-page/WorkspaceAssetsTab.tsx");

  assert.ok(app.split("\n").length < 300, `App.tsx has ${app.split("\n").length} lines; must be clearly below 500`);
  for (const removed of ["终端看板", "全部 hc", "收件箱", "WorkspaceCatalogEntry", "快捷启动"]) {
    assert.equal(topStrip.includes(removed), false, `TopStrip must not keep duplicate entry ${removed}`);
  }
  assert.match(topStrip, /max-w-\[1240px\]/);
  assert.match(topStrip, /mx-auto/);
  assert.match(topStrip, /staleBuildNotice\(\{ staleBuild \}\)/);
  assert.match(topStrip, /data-page-header="true"/);

  for (const label of ["任务", "收件箱", "待处理", "投递异常", "已归档", "全部", "制品", "终端", "工作区"]) {
    assert.ok(sidebar.includes(label), `Sidebar must include ${label}`);
  }
  assert.match(sidebar, /data-sse-status=\{sseConnected \? "connected" : "disconnected"\}/);
  assert.match(sidebar, /data-accordion="inbox"/);
  assert.match(sidebar, /data-accordion="workspaces"/);
  assert.match(sidebar, /data-workspace-add="true"/);
  assert.match(sidebar, /设默认/);
  assert.match(sidebar, /移除/);
  assert.match(sidebar, /data-workspace-nav=\{workspace\}/);

  assert.match(controls, /Bots & Teams/);
  assert.match(controls, /文件/);
  assert.match(controls, /Teams \/ Run/);
  assert.match(controls, /data-workspace-tab=\{key\}/);
  assert.match(controls, /显示全部 hc 终端/);
  assert.match(controls, /data-terminal-scope-all="true"/);
  assert.match(controls, /＋ 启动会话/);

  assert.match(workspacePage, /FilesWorkspace/);
  assert.match(workspacePage, /WorkspaceAssetsTab/);
  assert.match(workspacePage, /WorkspaceRunsTab/);
  assert.match(workspacePage, /max-w-\[1240px\]/);
  assert.match(workspacePage, /mx-auto/);
  assert.match(workspacePage, /data-page-content="true"/);

  assert.match(assets, /useWorkspaceCatalog\(home\)/);
  assert.match(assets, /taskHandler/);
  assert.match(assets, /data-asset-card="true"/);
  assert.match(assets, /data-asset-handler=/);
  assert.match(assets, /data-asset-launch=/);
  assert.match(assets, /Owner · 常驻/);
  assert.match(assets, /Owner · 按任务/);
  assert.equal(assets.includes("未声明 Handler"), false, "non-handler bots stay clean without a negative badge");

  assert.match(runs, /workspaceTerminalGroups\(terminals, home\)/);
  assert.match(runs, /data-workspace-run=/);
  assert.match(runs, /data-run-member=/);
  assert.match(runs, /data-standalone-terminal=/);

  const allUi = [app, topStrip, sidebar, controls, workspacePage, assets, runs].join("\n");
  assert.equal((allUi.match(/显示全部 hc 终端/g) ?? []).length, 1, "global hc scope toggle must exist only on the terminals page");
  assert.ok(readFileSync(join(bundledDir, "app.js"), "utf8").length > 200_000);
});

test("workspace terminal grouping isolates team runs and standalone sessions per workspace", () => {
  const terminals = [
    terminal({ address: "t-leader", name: "crew-lead", labels: { kind: "agent", team: "crew", run: "run-1", role: "lead" }, parent: null }),
    terminal({ address: "t-worker", name: "crew-worker", labels: { kind: "agent", team: "crew", run: "run-1", role: "worker" }, parent: "t-leader" }),
    terminal({ address: "t-solo", name: "solo", labels: { kind: "agent", bot: "alpha" } }),
    terminal({ address: "t-other", name: "other-ws", labels: { kind: "agent", team: "crew", run: "run-2" }, workspace: "/work/b", cwd: "/work/b" }),
    terminal({ address: "t-team-only", name: "crew-bare", labels: { kind: "agent", team: "crew" } }),
    terminal({ address: "t-watch", name: "watcher-one", labels: { kind: "watcher", target: "t-leader" } }),
    terminal({ address: "t-job", name: "job-one", labels: { kind: "job", job: "j1" } }),
  ];
  const groups = workspaceTerminalGroups(terminals, "/work/a");
  assert.equal(groups.runs.length, 2);
  assert.deepEqual(groups.runs.map(run => [run.team, run.members.map(member => member.address)]).sort(), [
    ["crew", ["t-leader", "t-worker"]],
    ["crew", ["t-team-only"]],
  ]);
  assert.deepEqual(groups.standalone.map(entry => entry.address), ["t-solo"]);
});

test("sidebar surfaces SSE disconnect beside the brand and keeps a silent connected dot", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  const connected = await waitFor("connected SSE indicator", () => env.findByAttribute("data-sse-status", "connected"));
  assert.equal(connected.textContent.trim(), "", "connected SSE state stays a silent dot");
  assert.ok(connected.closest("[data-active-sessions]"), "SSE indicator is fused inside the session status pill");
  env.setReconnectDelay(5000);
  env.dropConnections();
  const disconnected = await waitFor("disconnected SSE indicator", () => env.findByAttribute("data-sse-status", "disconnected"));
  assert.match(disconnected.textContent, /重连中/);
  assert.match(disconnected.getAttribute("aria-label") ?? "", /SSE 断线/);
});

test("packaged offline UI delivers accordion navigation, workspace tabs, asset cards, runs grouping and global hc tree", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;

  await waitFor("SSE connected indicator", () =>
    env.findByAttribute("data-sse-status", "connected"));
  const header = await waitFor("page header", () => env.findByAttribute("data-page-header", "true"));
  const headerTokens = header.classList.value.split(/\s+/);
  assert.ok(headerTokens.includes("max-w-[1240px]") && headerTokens.includes("mx-auto") && headerTokens.includes("w-full"));
  assert.equal(env.root.textContent.includes("终端看板"), false);
  assert.equal(env.root.textContent.includes("全部 hc"), false);
  assert.equal(env.root.textContent.includes("快捷启动"), false);

  const sidebar = env.findByAttribute("aria-label", "导航与工作区");
  for (const label of ["任务", "收件箱", "待处理", "投递异常", "已归档", "制品", "终端", "工作区"]) {
    assert.ok(sidebar.textContent.includes(label), `sidebar missing ${label}`);
  }
  assert.ok(env.findByAttribute("data-workspace-add", "true"));

  const workspaceNav = await waitFor("workspace nav", () =>
    env.findAll(env.root, element => element.hasAttribute("data-workspace-nav"))[0]);
  env.click(workspaceNav);
  const assetsTab = await waitFor("assets tab", () => env.findByAttribute("data-workspace-tab", "assets"));
  assert.equal(assetsTab.textContent.trim(), "Bots & Teams");
  assert.ok(env.findByAttribute("data-workspace-tab", "files"));
  assert.ok(env.findByAttribute("data-workspace-tab", "runs"));

  const alphaCard = await waitFor("alpha asset card", () =>
    env.findAll(env.root, element => element.getAttribute("data-asset-card") === "true" &&
      element.getAttribute("data-asset-name") === "alpha")[0]);
  assert.match(alphaCard.textContent, /ro/);
  assert.match(alphaCard.textContent, /Alpha reader/);
  assert.equal(alphaCard.textContent.includes("未声明 Handler"), false);
  assert.equal(alphaCard.querySelector("[data-asset-handler]"), null);
  assert.equal(env.findAll(env.root, element => element.getAttribute("data-asset-card") === "true" &&
    element.getAttribute("data-asset-name") === "beta")[0].textContent.includes("未声明 Handler"), false);
  assert.ok(env.findAll(env.root, element => element.getAttribute("data-asset-card") === "true" &&
    element.getAttribute("data-asset-name") === "crew")[0], "team asset card must render");

  const launchButton = alphaCard.querySelector('[data-asset-launch]');
  env.click(launchButton);
  const modal = await waitFor("quick launch modal from asset", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.match(modal.textContent, /快捷启动/);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("quick launch modal closed", () => env.findByAttribute("data-quick-launch-modal", "true") === null);

  const widthTokens = (element: Element) => element.classList.value.split(/\s+/)
    .filter(token => /^(?:mx-auto|w-full|max-w-\[1240px\])$/.test(token)).sort();
  const assetsPanel = env.findByAttribute("data-page-content", "true");
  const expectedWidth = widthTokens(assetsPanel);
  assert.deepEqual(expectedWidth, ["max-w-[1240px]", "mx-auto", "w-full"]);

  const filesTab = env.findByAttribute("data-workspace-tab", "files");
  env.click(filesTab);
  await waitFor("workspace files tree", () => env.findByAttribute("role", "tree"));
  assert.deepEqual(widthTokens(env.findByAttribute("data-page-content", "true")), ["w-full"]);
  assert.equal(env.root.textContent.includes("显示全部 hc 终端"), false, "scope toggle stays off workspace files tab");

  const runsTab = env.findByAttribute("data-workspace-tab", "runs");
  env.click(runsTab);
  const crewRun = await waitFor("crew team run", () =>
    env.findAll(env.root, element => element.getAttribute("data-workspace-run-team") === "crew")[0]);
  assert.match(crewRun.textContent, /crew/);
  assert.equal(crewRun.querySelector("[data-run-member]"), null);
  assert.match(crewRun.textContent, /1 成员 · 1 运行中/);
  assert.ok(env.findByAttribute("data-standalone-terminal", "t9911"));
  assert.ok(env.findByAttribute("data-standalone-terminal", "t9933"));
  assert.deepEqual(widthTokens(env.findByAttribute("data-page-content", "true")), expectedWidth);
  assert.equal(env.root.textContent.includes("显示全部 hc 终端"), false, "scope toggle stays off workspace runs tab");

  const terminalNav = await waitFor("terminal nav", () =>
    env.findAll(sidebar, element => element.getAttribute("data-nav-label") === "终端")[0]);
  env.click(terminalNav);
  const terminalTree = await waitFor("global terminal tree", () =>
    env.findAll(env.root, element => element.textContent.includes("活跃层级"))[0]);
  assert.ok(terminalTree);
  const kanbanTab = await waitFor("terminal kanban mode tab", () =>
    env.findByAttribute("data-terminal-view-mode", "columns"));
  const treeTab = await waitFor("terminal tree mode tab", () =>
    env.findByAttribute("data-terminal-view-mode", "tree"));
  const terminalsHeader = env.findByAttribute("data-page-header", "true")!;
  assert.ok(terminalsHeader.contains(kanbanTab), "terminal view tabs live in the top page header");
  assert.ok(terminalsHeader.contains(env.findByAttribute("data-terminal-batch-toggle", "true")!), "batch toggle lives in the top page header");
  assert.equal(treeTab.getAttribute("aria-pressed"), "true");
  env.click(kanbanTab);
  await waitFor("terminal kanban columns rendered", () =>
    env.root.textContent.includes("Needs Attention") && env.root.textContent.includes("Working"));
  assert.equal(kanbanTab.getAttribute("aria-pressed"), "true");
  env.click(treeTab);
  await waitFor("terminal tree restored", () =>
    env.findAll(env.root, element => element.textContent.includes("活跃层级"))[0]);
  const scopeLabel = await waitFor("scope all label", () =>
    env.findAll(env.root, element => element.localName === "label" && element.textContent.includes("显示全部 hc 终端"))[0]);
  const scopeInput = scopeLabel.querySelector("input");
  assert.ok(scopeInput);
  assert.equal(scopeInput.getAttribute("type"), "checkbox");
  assert.ok(env.findAll(sidebar, element => element.textContent.includes("显示全部 hc 终端")).length === 0);

  const tasksNav = env.findAll(sidebar, element => element.getAttribute("data-nav-label") === "任务")[0];
  env.click(tasksNav);
  await waitFor("tasks workspace", () => env.findByAttribute("data-tasks-workspace", "true"));
  const tasksHeader = env.findByAttribute("data-page-header", "true")!;
  assert.ok(tasksHeader.contains(env.findByAttribute("data-task-filter", "all")!), "task filter tabs live in the top page header");
  assert.ok(tasksHeader.contains(env.findByAttribute("data-task-publish-open", "true")!), "publish task button lives in the top page header");
  assert.equal(env.root.textContent.includes("显示全部 hc 终端"), false);

  // Re-enter files view through the workspace page to keep the deep-link/file flows intact.
  await openFilesView(env);
  await waitFor("files tree restored", () => env.findByAttribute("role", "tree"));
  assert.equal(work.length > 0, true);
});
