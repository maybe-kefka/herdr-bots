import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createOfflineUi, expandRow, findRow, openFilesView, waitFor } from "./support/offline-ui-harness.mjs";

function classTokens(element: Element | null): string[] {
  assert.ok(element);
  return (element.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
}

async function clickWorkspaceTab(env: Awaited<ReturnType<typeof createOfflineUi>>["env"], tab: string) {
  const button = await waitFor(`${tab} tab`, () => env.findByAttribute("data-workspace-tab", tab));
  env.click(button);
}

async function escapeModal(env: Awaited<ReturnType<typeof createOfflineUi>>["env"]) {
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("quick launch modal closed", () => env.findByAttribute("data-quick-launch-modal", "true") === null);
}

test("workspace asset cards surface real taskHandler declarations and runs omit helper terminals", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  fixture.catalogState.bots.push({
    name: "supervisor",
    description: "Project supervisor",
    mode: "ro",
    source: "shared",
    spawn: "forbidden",
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review"] },
  });
  const workspaceNav = await waitFor("workspace nav", () =>
    env.findAll(env.root, element => element.hasAttribute("data-workspace-nav"))[0]);
  env.click(workspaceNav);

  const card = await waitFor("supervisor asset card", () =>
    env.findAll(env.root, element => element.getAttribute("data-asset-card") === "true" &&
      element.getAttribute("data-asset-name") === "supervisor")[0]);
  assert.match(card.textContent, /supervisor/);
  assert.match(card.textContent, /ro/);
  assert.match(card.textContent, /Project supervisor/);
  assert.match(card.textContent, /Owner · 常驻/);
  assert.ok(card.querySelector('[data-asset-handler="resident"]'));
  assert.equal(card.querySelector("[data-asset-capabilities]"), null,
    "brief bot cards stay restrained and move capability tags into the detail modal");
  assert.ok(card.querySelector("[data-asset-launch]"));

  // Clicking the bot card opens the restrained detail modal with full capabilities and metadata.
  env.click(card);
  const botModal = await waitFor("bot detail modal", () => env.findByAttribute("data-asset-detail-modal", "true"));
  const capabilities = botModal.querySelector("[data-asset-capabilities]");
  assert.ok(capabilities, "taskHandler capabilities are accessible in the detail modal");
  assert.match(capabilities.textContent, /software-dev/);
  assert.match(capabilities.textContent, /code-review/);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("bot detail modal closed", () => env.findByAttribute("data-asset-detail-modal", "true") === null);

  // Team card stays brief and reveals role assignments inside its detail modal.
  const crewCard = env.findAll(env.root, element => element.getAttribute("data-asset-card") === "true" &&
    element.getAttribute("data-asset-name") === "crew")[0];
  assert.ok(crewCard);
  assert.equal(crewCard.textContent.includes("lead:beta"), false, "brief team card omits full role chips");
  env.click(crewCard);
  const teamModal = await waitFor("team detail modal", () => env.findByAttribute("data-asset-detail-modal", "true"));
  assert.ok(teamModal.querySelector('[data-asset-detail-roles="true"]'));
  assert.match(teamModal.textContent, /lead/);
  assert.match(teamModal.textContent, /worker/);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("team detail modal closed", () => env.findByAttribute("data-asset-detail-modal", "true") === null);

  env.click(await waitFor("runs tab", () => env.findByAttribute("data-workspace-tab", "runs")));
  const run = await waitFor("crew run", () =>
    env.findAll(env.root, element => element.getAttribute("data-workspace-run-team") === "crew")[0]);
  assert.equal(run.querySelector("[data-run-member]"), null);
  assert.match(run.textContent, /1 成员 · 1 运行中/);
  env.click(run);
  const member = await waitFor("crew member without a run ID", () => env.findByAttribute("data-run-member", "t9922"));
  assert.ok(member.closest('[role="dialog"]'));
  assert.match(member.textContent, /ql-team/);
  env.click(env.findByAttribute("aria-label", "关闭成员树"));
  await waitFor("crew detail closed", () => !env.findByAttribute("data-run-member", "t9922"));
  assert.ok(env.findByAttribute("data-standalone-terminal", "t9911"));
  assert.ok(env.findByAttribute("data-standalone-terminal", "t9933"));
  assert.equal(env.findByAttribute("data-standalone-terminal", "t9990"), null,
    "watcher helper terminals are not standalone sessions");
  assert.equal(work.length > 0, true);
});

test("files tab uses one edge-to-edge split frame, single tree refresh, directory hover launch and preview-header launch", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  await openFilesView(env);

  assert.equal(env.findByAttribute("data-quick-launch-bar", "true"), null, "bot chip bar must be gone");
  assert.equal(env.findByAttribute("data-fs-root-launch", "bot"), null, "root duplicate launch actions must be gone");
  assert.equal(env.findByAttribute("aria-label", "切换文件工作区"), null, "files tab is scoped to the selected workspace");
  assert.equal(env.findByAttribute("data-fs-root-launch-group", "true"), null);

  const treePane = env.querySelector('section[aria-label="工作区文件树"]');
  assert.ok(treePane);
  assert.ok((treePane.textContent ?? "").includes(work), "tree header shows the workspace path");
  const refresh = env.findByAttribute("data-fs-tree-refresh", "true");
  assert.ok(refresh, "tree header exposes the single refresh control");
  assert.equal(refresh.getAttribute("title"), "刷新目录树");
  const refreshButtons = env.findAll(treePane, element => element.localName === "button" &&
    (element.getAttribute("title") ?? "").includes("刷新"));
  assert.equal(refreshButtons.length, 1, "only the tree header refresh button remains");
  assert.equal(env.findAll(env.root, element => element.getAttribute("aria-label")?.startsWith("刷新目录"))
    .filter(element => element !== refresh).length, 0, "per-row refresh buttons must be removed");

  const previewHead = env.findByAttribute("data-fs-preview-head", "true");
  assert.ok(previewHead, "preview header is always mounted");
  assert.match(previewHead.textContent, /复制路径/);
  assert.match(previewHead.textContent, /在此目录启动…/);
  const previewLaunch = env.findByAttribute("data-fs-preview-launch", "true");
  assert.ok(previewLaunch);

  const shell = env.findByAttribute("data-fs-shell", "true");
  assert.ok(shell);
  const shellTokens = classTokens(shell);
  assert.ok(shellTokens.includes("overflow-hidden"), "files frame contains the scrolling panes");
  assert.ok(shellTokens.some(token => token.startsWith("grid-cols-[276px")), "wide layout uses the prototype tree width");
  assert.ok(shellTokens.includes("max-[820px]:grid-cols-[minmax(0,1fr)]"), "narrow layout stacks the split frame");
  assert.equal(env.findByAttribute("data-quick-launch-target", "bot:beta"), null);

  const srcRow = await waitFor("src row", () => findRow(env, "src"));
  const dirLaunch = srcRow.querySelector("[data-fs-dir-launch]");
  assert.ok(dirLaunch, "directory rows expose a hover launch action");
  assert.equal(dirLaunch.getAttribute("title"), "在此目录启动 Bot");
  env.click(dirLaunch);
  let modal = await waitFor("directory hover modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-kind", "bot").getAttribute("aria-selected"), "true");
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), join(work, "src"));
  await escapeModal(env);

  env.click(previewLaunch);
  modal = await waitFor("root preview modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.ok(modal);
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), work);
  assert.match(modal.textContent, /从目录出发/);
  await escapeModal(env);

  await expandRow(env, "docs");
  await waitFor("docs child", () => findRow(env, "docs/guide.md"));
  await waitFor("docs selected in preview header", () =>
    (env.findByAttribute("data-fs-preview-breadcrumb", "true")?.textContent ?? "").trim() === "docs");
  env.click(env.findByAttribute("data-fs-preview-launch", "true"));
  await waitFor("directory preview modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), join(work, "docs"));
  await escapeModal(env);

  env.click(findRow(env, "docs/guide.md").querySelector('[role="treeitem"]'));
  await waitFor("guide preview content", () => env.root.textContent.includes("Initial content."));
  await waitFor("file selected in preview header", () =>
    (env.findByAttribute("data-fs-preview-breadcrumb", "true")?.textContent ?? "").trim() === "docs/guide.md");
  env.click(env.findByAttribute("data-fs-preview-launch", "true"));
  await waitFor("file parent preview modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), join(work, "docs"));
  await escapeModal(env);
});

test("tree header refresh revalidates root, expanded directories and the open preview", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  await openFilesView(env);
  await expandRow(env, "src");
  await expandRow(env, "docs");
  await waitFor("children loaded", () => findRow(env, "src/index.ts") && findRow(env, "docs/guide.md"));
  env.click(findRow(env, "docs/guide.md").querySelector('[role="treeitem"]'));
  await waitFor("guide preview", () => env.root.textContent.includes("Initial content."));

  const before = env.requests.length;
  const refresh = env.findByAttribute("data-fs-tree-refresh", "true");
  assert.ok(refresh);
  env.click(refresh);
  const after = () => env.requests.slice(before).filter(entry => entry.url.includes("/api/fs/tree"));
  await waitFor("root revalidated", () => after().some(entry => /[?&]path=&?$/.test(entry.url)));
  await waitFor("src revalidated", () => after().some(entry => entry.url.includes("path=src")));
  await waitFor("docs revalidated", () => after().some(entry => entry.url.includes("path=docs")));
  const paths = after().map(entry => new URL(entry.url, "http://localhost").searchParams.get("path"));
  assert.equal(paths.filter(path => path === "").length, 1, "root is refreshed once per click");
  assert.equal(paths.filter(path => path === "src").length, 1, "expanded src is refreshed once per click");
  assert.equal(paths.filter(path => path === "docs").length, 1, "expanded docs is refreshed once per click");
  assert.ok(after().some(entry => entry.headerRecord["if-none-match"]), "tree refresh keeps conditional ETag requests");

  writeFileSync(join(work, "docs", "guide.md"), "# Guide\n\nHeader refresh content.\n");
  env.click(env.findByAttribute("data-fs-tree-refresh", "true"));
  await waitFor("preview hot refresh after tree refresh", () => env.root.textContent.includes("Header refresh content."), 5000);
});

test("workspace card tabs restore the centered viewport after visiting the full-width files tab", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  const workspaceNav = await waitFor("workspace nav", () =>
    env.findAll(env.root, element => element.hasAttribute("data-workspace-nav"))[0]);
  env.click(workspaceNav);
  await waitFor("assets panel", () => env.findByAttribute("data-workspace-panel", "assets"));

  const header = env.findByAttribute("data-page-header", "true");
  assert.ok(header);
  const headerTokens = classTokens(header);
  for (const token of ["mx-auto", "w-full", "max-w-[1240px]"]) assert.ok(headerTokens.includes(token), `header missing ${token}`);

  const snapshot = () => ({
    content: env.findByAttribute("data-page-content", "true")?.getAttribute("class") ?? null,
    viewport: env.findByAttribute("data-workspace-viewport", "true")?.getAttribute("class") ?? null,
  });
  const assets = snapshot();
  assert.ok(assets.content && assets.viewport);
  for (const token of ["mx-auto", "w-full", "max-w-[1240px]"]) {
    assert.ok(classTokens(env.findByAttribute("data-page-content", "true")).includes(token), `content missing ${token}`);
  }
  assert.ok(classTokens(env.findByAttribute("data-workspace-viewport", "true")).includes("[scrollbar-gutter:stable]"));

  await clickWorkspaceTab(env, "files");
  await waitFor("files panel", () => env.findByAttribute("role", "tree"));
  const files = snapshot();
  assert.doesNotMatch(files.content, /max-w-|mx-auto/);
  assert.match(files.viewport, /\bp-0\b/);

  await clickWorkspaceTab(env, "runs");
  await waitFor("runs panel", () => env.findByAttribute("data-workspace-panel", "runs"));
  const runs = snapshot();
  assert.equal(runs.content, assets.content, "runs content keeps the exact same width and padding classes");
  assert.equal(runs.viewport, assets.viewport, "runs outer viewport matches Bots & Teams");

  await clickWorkspaceTab(env, "assets");
  await waitFor("assets panel again", () => env.findByAttribute("data-workspace-panel", "assets"));
  assert.equal(snapshot().content, assets.content);
});

test("empty workspace offers borrowing bots from the default workspace and renders Bloub bot avatars", async t => {
  const fixture = await createOfflineUi(t);
  const { env, root, work, info } = fixture;
  const emptyWsRaw = join(root, "empty-repo");
  mkdirSync(emptyWsRaw, { recursive: true });
  const emptyWs = realpathSync(emptyWsRaw);
  const reg = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: emptyWs }),
  });
  assert.equal(reg.status, 200);

  const defaultNav = await waitFor("default workspace nav", () => env.findByAttribute("data-workspace-nav", work));
  env.click(defaultNav);
  const avatar = await waitFor("Bloub bot avatar on asset card", () =>
    env.root.querySelector('[data-bot-avatar="alpha"] svg path'));
  assert.ok((avatar.getAttribute("d") ?? "").startsWith("M"));
  assert.equal(env.findByAttribute("data-borrow-default-launch", "bot"), null,
    "default workspace itself does not show borrow-from-default card");

  const emptyNav = await waitFor("non-default workspace nav", () => env.findByAttribute("data-workspace-nav", emptyWs));
  env.click(emptyNav);
  const borrowBotCard = await waitFor("borrow default bot card", () =>
    env.findByAttribute("data-borrow-default-launch", "bot"));
  const borrowTeamCard = await waitFor("borrow default team card", () =>
    env.findByAttribute("data-borrow-default-launch", "team"));
  assert.match(borrowBotCard.textContent, /从默认工作区启动/);
  assert.match(borrowTeamCard.textContent, /从默认工作区启动/);

  env.click(borrowTeamCard);
  const teamModal = await waitFor("quick launch modal borrowing default workspace team", () =>
    env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true")?.textContent?.trim(), emptyWs);
  assert.equal((teamModal.querySelector('[data-quick-launch-home="true"]') as HTMLSelectElement | null)?.value, work);
  assert.equal(env.findByAttribute("data-quick-launch-kind", "team")?.getAttribute("aria-selected"), "true");
  await escapeModal(env);

  env.click(borrowBotCard);
  const modal = await waitFor("quick launch modal borrowing default workspace bot", () =>
    env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true")?.textContent?.trim(), emptyWs);
  assert.equal((modal.querySelector('[data-quick-launch-home="true"]') as HTMLSelectElement | null)?.value, work);
  assert.equal(env.findByAttribute("data-quick-launch-kind", "bot")?.getAttribute("aria-selected"), "true");
  await escapeModal(env);
});
