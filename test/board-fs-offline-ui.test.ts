import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { BOTS_SKILL_MANUAL } from "../dist/workspace/skill-manual.js";
import { FS_UI_STORAGE_KEY } from "../dist/board-ui/features/fs-tree-browser/ui-persistence.js";
import { FS_TREE_ROW_HEIGHT, contextMenuAnchorForRow } from "../dist/board-ui/entities/fs-tree/anchor.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  createOfflineUi, expandRow, findRow, openFilesView, sleep, treePaths, waitFor,
} from "./support/offline-ui-harness.mjs";

test("packaged offline UI lazily browses the workspace, previews files and avoids redraw on 304", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  await openFilesView(env);
  assert.deepEqual(
    ["docs", "node_modules", "readme.md", "src"].every(path => treePaths(env).includes(path)),
    true,
    `root rows: ${treePaths(env).join(", ")}`,
  );
  assert.equal(treePaths(env).some(path => path.startsWith("src/nested")), false, "child directories load lazily");

  await expandRow(env, "src");
  await waitFor("src children", () => findRow(env, "src/nested") && findRow(env, "src/index.ts"));
  const srcTreeCall = env.requests.find(entry => entry.url.includes("/api/fs/tree") && entry.url.includes("path=src"));
  assert.ok(srcTreeCall && srcTreeCall.status === 200 && srcTreeCall.etag, "src directory fetch returns an ETag");

  env.click(findRow(env, "src/index.ts").querySelector('[role="treeitem"]'));
  await waitFor("file preview content", () => env.root.textContent.includes("export const hello = 'world'"));
  assert.ok(env.requests.some(entry => entry.url.includes("/api/fs/file") && entry.url.includes("src%2Findex.ts")));
  env.click(findRow(env, "readme.md").querySelector('[role="treeitem"]'));
  await waitFor("second preview content", () => env.root.textContent.includes("Some docs."));
  env.click(findRow(env, "src/index.ts").querySelector('[role="treeitem"]'));
  await waitFor("cached preview content", () => env.root.textContent.includes("export const hello = 'world'"));
  assert.equal(
    env.requests.filter(entry => entry.url.includes("/api/fs/file") && entry.url.includes("src%2Findex.ts")).length,
    1,
    "the memory preview LRU serves the previously opened file without refetching",
  );

  env.click(findRow(env, "src").querySelector('[role="treeitem"]'));
  await waitFor("src collapsed", () => !findRow(env, "src/index.ts"));
  const beforeReexpand = env.requests.length;
  env.click(findRow(env, "src").querySelector('[role="treeitem"]'));
  await waitFor("src re-expanded", () => findRow(env, "src/index.ts"));
  const revalidate = await waitFor("conditional src request", () =>
    env.requests.slice(beforeReexpand).find(entry => entry.url.includes("path=src") && entry.method === "GET"));
  await waitFor("src 304 response", () =>
    env.requests.slice(beforeReexpand).some(entry => entry.url.includes("path=src") && entry.status === 304));
  assert.equal(revalidate.headerRecord["if-none-match"]?.length > 0, true, "revalidate sends If-None-Match");
  assert.ok(findRow(env, "src/index.ts"), "cached rows stay visible after 304");
});

test("target entry launches from the files view and opens an interactive terminal drawer without leaving the view", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  const tree = await openFilesView(env);
  const workspaceSelect = env.findByAttribute("aria-label", "切换文件工作区");
  workspaceSelect.value = fixture.work;
  env.fire(workspaceSelect, "change");
  await waitFor("workspace selection", () => workspaceSelect.value === fixture.work);

  const betaChip = await waitFor("bot beta quick launch chip", () =>
    env.findByAttribute("data-quick-launch-target", "bot:beta"));
  env.click(betaChip);
  const modal = await waitFor("quick launch modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.ok(modal);
  const cwdText = env.findByAttribute("data-quick-launch-cwd", "true");
  assert.equal(cwdText.textContent.trim(), fixture.work);
  const previewButton = modal.querySelectorAll("button").find(button => button.textContent.trim() === "预览");
  env.click(previewButton);
  await waitFor("preview summary", () => env.findByAttribute("data-quick-launch-preview", "ready"));
  assert.match(modal.textContent, /Bot beta/);
  assert.match(modal.textContent, /model-x/);
  env.click(modal.querySelector('[data-quick-launch-submit="true"]'));

  assert.ok(await waitFor("launch run call", () =>
    fixture.launchCalls.find(call => call.phase === "run" && call.target === "beta")));
  await waitFor("drawer opens", () => env.findByAttribute("aria-label", "终端检视器"));
  const drawer = env.findByAttribute("aria-label", "终端检视器");
  assert.match(drawer.textContent, /t9911/);
  assert.match(drawer.textContent, /ql-beta/);
  assert.equal(env.findByAttribute("data-quick-launch-modal", "true"), null, "modal closes after launch");
  assert.ok(env.findByAttribute("role", "tree"), "file tree stays mounted in the same view");
  assert.ok(env.root.contains(tree));
  assert.equal(workspaceSelect.value, fixture.work, "selected workspace stays unchanged");
  assert.equal(env.findByAttribute("aria-label", "终端检视器").textContent.includes("t9990"), false);
  await waitFor("interactive drawer state", () => env.findByAttribute("data-state", "interactive"));
});

function modalButton(env, text) {
  const modal = env.findByAttribute("data-quick-launch-modal", "true");
  assert.ok(modal);
  return modal.querySelectorAll("button").find(button => button.textContent.trim() === text);
}

async function selectModalTarget(env, name) {
  const select = env.findByAttribute("aria-label", "选择启动目标");
  assert.ok(select);
  select.value = name;
  env.fire(select, "change");
  await waitFor(`target ${name} selected`, () => select.value === name);
}

test("directory entries prefill workspace, directory and kind and reuse the launch drawer", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  await openFilesView(env);
  await expandRow(env, "src");
  await waitFor("src index row", () => findRow(env, "src/index.ts"));

  env.fire(findRow(env, "src/index.ts"), "contextmenu", { clientX: 120, clientY: 160, button: 2 });
  const fileMenu = await waitFor("file context menu", () => env.findByAttribute("data-fs-context-menu", "pointer"));
  assert.equal(fileMenu.getAttribute("data-fs-menu-path"), "src/index.ts");
  assert.equal(fileMenu.getAttribute("data-fs-menu-launch-dir"), "src");
  env.click(fileMenu.querySelector('[data-fs-menu-item="launch-bot"]'));
  const modal = await waitFor("directory launch modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-kind", "bot").getAttribute("aria-selected"), "true");
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), join(fixture.work, "src"));
  await selectModalTarget(env, "alpha");
  env.click(modalButton(env, "预览"));
  await waitFor("directory preview ready", () => env.findByAttribute("data-quick-launch-preview", "ready"));
  env.click(modal.querySelector('[data-quick-launch-submit="true"]'));
  await waitFor("alpha drawer", () => env.findByAttribute("aria-label", "终端检视器")?.textContent.includes("t9933"));
  assert.ok(fixture.launchCalls.some(call => call.phase === "run" && call.target === "alpha" && call.args.includes(join(fixture.work, "src"))));
  assert.equal(env.findByAttribute("data-quick-launch-modal", "true"), null);

  env.click(env.findByAttribute("aria-label", "关闭终端检视器"));
  await waitFor("drawer closed", () => env.findByAttribute("aria-label", "终端检视器") === null);

  env.fire(findRow(env, "docs"), "contextmenu", { clientX: 200, clientY: 300, button: 2 });
  const dirMenu = await waitFor("directory context menu", () => env.findByAttribute("data-fs-context-menu", "pointer"));
  assert.equal(dirMenu.getAttribute("data-fs-menu-path"), "docs");
  assert.equal(dirMenu.getAttribute("data-fs-menu-kind"), "dir");
  assert.equal(dirMenu.getAttribute("data-fs-menu-launch-dir"), "docs");
  env.click(dirMenu.querySelector('[data-fs-menu-item="launch-team"]'));
  const teamModal = await waitFor("team directory modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-kind", "team").getAttribute("aria-selected"), "true");
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), join(fixture.work, "docs"));
  await selectModalTarget(env, "crew");
  env.click(modalButton(env, "预览"));
  await waitFor("team preview ready", () => env.findByAttribute("data-quick-launch-preview", "ready"));
  assert.match(teamModal.textContent, /Team crew/);
  env.click(teamModal.querySelector('[data-quick-launch-submit="true"]'));
  await waitFor("team drawer target", () => env.findByAttribute("aria-label", "终端检视器")?.textContent.includes("t9922"));
  const drawer = env.findByAttribute("aria-label", "终端检视器");
  assert.match(drawer.textContent, /t9922/);
  assert.equal(drawer.textContent.includes("t9990"), false, "watcher id must never become the drawer target");
  assert.ok(fixture.launchCalls.some(call => call.phase === "run" && call.target === "crew" && call.args.includes(join(fixture.work, "docs"))));
  env.click(env.findByAttribute("aria-label", "关闭终端检视器"));
  await waitFor("team drawer closed", () => env.findByAttribute("aria-label", "终端检视器") === null);

  const rootBot = env.findByAttribute("data-fs-root-launch", "bot");
  assert.ok(rootBot);
  env.click(rootBot);
  const rootModal = await waitFor("root launch modal", () => env.findByAttribute("data-quick-launch-modal", "true"));
  assert.equal(env.findByAttribute("data-quick-launch-cwd", "true").textContent.trim(), fixture.work);
  assert.match(rootModal.textContent, /从目录出发/);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("modal closed by Escape", () => env.findByAttribute("data-quick-launch-modal", "true") === null);

  const tree = env.findByAttribute("role", "tree");
  tree.focus();
  const previousSelected = env.findAll(env.root, element => element.getAttribute("data-fs-selected") === "true")
    .at(0)?.getAttribute("data-fs-path") ?? null;
  env.fire(tree, "keydown", { key: "ArrowDown", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false });
  const selected = await waitFor("keyboard selected row", () => {
    const row = env.findAll(env.root, element => element.getAttribute("data-fs-selected") === "true").at(0);
    const path = row?.getAttribute("data-fs-path");
    return path && path !== previousSelected ? row : null;
  });
  const selectedPath = selected.getAttribute("data-fs-path");
  env.fire(tree, "keydown", { key: "F10", shiftKey: true, ctrlKey: false, metaKey: false, altKey: false });
  const keyMenu = await waitFor("keyboard context menu", () => env.findByAttribute("data-fs-context-menu", "keyboard"));
  assert.equal(keyMenu.getAttribute("data-fs-menu-path"), selectedPath);
  const selectedRowIndex = treePaths(env).indexOf(selectedPath);
  assert.ok(selectedRowIndex >= 0);
  const expectedAnchor = contextMenuAnchorForRow(selectedRowIndex, tree.scrollTop, FS_TREE_ROW_HEIGHT, {
    left: 0, top: 0, width: 0, height: 0,
  });
  assert.equal(Number.parseFloat(keyMenu.style.left), expectedAnchor.x,
    "production keyboard menus anchor through the shared row geometry helper");
  assert.equal(Number.parseFloat(keyMenu.style.top), expectedAnchor.y);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("keyboard menu Esc", () => env.findByAttribute("data-fs-context-menu", "keyboard") === null);
  assert.equal(env.document.activeElement, tree, "closing the menu restores tree focus");

  env.fire(tree, "keydown", { key: "ContextMenu", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false });
  const contextMenu = await waitFor("context key menu", () => env.findByAttribute("data-fs-context-menu", "context-key"));
  assert.equal(contextMenu.getAttribute("data-fs-menu-path"), selectedPath);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("context menu Esc", () => env.findByAttribute("data-fs-context-menu", "context-key") === null);
});

test("SSE refreshes expanded directories, hot-updates and reports deleted previews, and reloads changed catalog", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  await openFilesView(env);
  await expandRow(env, "docs");
  await waitFor("guide row", () => findRow(env, "docs/guide.md"));
  env.click(findRow(env, "docs/guide.md").querySelector('[role="treeitem"]'));
  await waitFor("initial preview", () => env.root.textContent.includes("Initial content."));
  assert.equal([...env.storage.values()].join("\n").includes("Initial content."), false, "preview text never persists in localStorage");

  writeFileSync(join(work, "docs", "guide.md"), "# Guide\n\nUpdated content for the live preview.\n");
  await waitFor("preview hot update", () => env.root.textContent.includes("Updated content for the live preview."));
  await waitFor("changed row flash", () => findRow(env, "docs/guide.md")?.getAttribute("data-fs-flash") === "true");

  writeFileSync(join(work, "docs", "extra.md"), "# Extra\n\nNew row from SSE.\n");
  await waitFor("new file row", () => findRow(env, "docs/extra.md"));

  rmSync(join(work, "docs", "guide.md"));
  await waitFor("deleted preview notice", () => env.root.textContent.includes("文件不存在或已被删除"));
  await waitFor("deleted row removed", () => findRow(env, "docs/guide.md") === null);

  await waitFor("watch declared", () =>
    env.requests.some(entry => entry.url.includes("/api/fs/watch") && entry.status === 200));
  fixture.catalogState.bots.push({
    name: "gamma", description: "Gamma added", mode: "ro", source: "shared", spawn: "forbidden",
  });
  writeFileSync(join(work, ".herdr-bots", "marker.json"), "{}\n");
  await waitFor("catalog chip refresh", () => env.findByAttribute("data-quick-launch-target", "bot:gamma"));
  assert.ok(env.sseEvents.some(event => {
    if (event.type !== "fs") return false;
    try { return JSON.parse(event.data).catalogChanged === true; } catch { return false; }
  }), "catalog manifest change emits a catalogChanged fs event");
});

test("overflow events reconcile every expanded directory, refresh the open preview and reconnects re-report watches", async t => {
  const overflow = await createOfflineUi(t, { fsWatchOverflowThreshold: 1 });
  const { env, work } = overflow;
  await openFilesView(env);
  await expandRow(env, "src");
  await expandRow(env, "docs");
  await waitFor("expanded children", () => findRow(env, "src/index.ts") && findRow(env, "docs/guide.md"));
  env.click(findRow(env, "docs/guide.md").querySelector('[role="treeitem"]'));
  await waitFor("overflow preview initial", () => env.root.textContent.includes("Initial content."));
  await waitFor("watch declared", () => env.requests.some(entry =>
    entry.url.includes("/api/fs/watch") && entry.status === 200 &&
    Array.isArray(entry.body?.paths) && entry.body.paths.includes("src") && entry.body.paths.includes("docs")));
  writeFileSync(join(work, "root-new.txt"), "root\n");
  writeFileSync(join(work, "src", "new.ts"), "export const fresh = 1;\n");
  writeFileSync(join(work, "docs", "new.md"), "# New\n");
  writeFileSync(join(work, "docs", "guide.md"), "# Guide\n\nRefreshed by overflow reconciliation.\n");
  await waitFor("overflow event", () => env.sseEvents.some(event => {
    if (event.type !== "fs") return false;
    try { return JSON.parse(event.data).kind === "overflow"; } catch { return false; }
  }));
  await waitFor("overflow rows refreshed", () =>
    findRow(env, "root-new.txt") && findRow(env, "src/new.ts") && findRow(env, "docs/new.md"));
  await waitFor("overflow preview refreshed", () =>
    env.root.textContent.includes("Refreshed by overflow reconciliation."));

  const reconnect = await createOfflineUi(t);
  const r = reconnect.env;
  await openFilesView(r);
  await expandRow(r, "src");
  await waitFor("src watch", () => r.requests.some(entry =>
    entry.url.includes("/api/fs/watch") && entry.status === 200 && entry.body?.paths?.includes("src")));
  const firstReady = await waitFor("initial ready", () =>
    r.sseEvents.filter(event => event.type === "ready").map(event => JSON.parse(event.data)).at(-1));
  r.setReconnectDelay(350);
  r.dropConnections();
  await sleep(40);
  writeFileSync(join(reconnect.work, "src", "offline.ts"), "export const offline = true;\n");
  const secondReady = await waitFor("reconnected ready", () =>
    r.sseEvents.filter(event => event.type === "ready")
      .map(event => JSON.parse(event.data))
      .find(data => data.clientId !== firstReady.clientId), 4000);
  assert.notEqual(secondReady.clientId, firstReady.clientId);
  await waitFor("reconciled offline change", () => findRow(r, "src/offline.ts"), 4000);
  await waitFor("rewatch with new clientId", () => r.requests.some(entry =>
    entry.url.includes("/api/fs/watch") && entry.body?.clientId === secondReady.clientId &&
    Array.isArray(entry.body.paths) && entry.body.paths.includes("src")), 4000);
});

function latestReadyClientId(env) {
  const ready = env.sseEvents.filter(event => event.type === "ready").map(event => JSON.parse(event.data));
  return ready.at(-1)?.clientId ?? null;
}

async function beginOfflineReconnect(env) {
  const previous = latestReadyClientId(env);
  env.setReconnectDelay(350);
  env.dropConnections();
  await sleep(40);
  return previous;
}

function waitForReconnect(env, previous) {
  return waitFor("reconnected ready", () =>
    env.sseEvents.filter(event => event.type === "ready")
      .map(event => JSON.parse(event.data))
      .find(data => data.clientId !== previous), 5000);
}

test("reconnect reconciliation refreshes modified and deleted previews including image versions", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work } = fixture;
  const pngOne = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
  writeFileSync(join(work, "pixel.png"), pngOne);
  await openFilesView(env);
  await expandRow(env, "src");
  await waitFor("src child", () => findRow(env, "src/index.ts"));
  env.click(findRow(env, "src/index.ts").querySelector('[role="treeitem"]'));
  await waitFor("initial src preview", () => env.root.textContent.includes("export const hello = 'world'"));

  const firstReconnect = await beginOfflineReconnect(env);
  writeFileSync(join(work, "src", "index.ts"), "export const reconnected = 2;\n");
  writeFileSync(join(work, "src", "offline.ts"), "export const added = 1;\n");
  await waitForReconnect(env, firstReconnect);
  await waitFor("reconciled src listing and preview", () =>
    findRow(env, "src/offline.ts") && env.root.textContent.includes("export const reconnected = 2;"), 6000);

  env.click(findRow(env, "pixel.png").querySelector('[role="treeitem"]'));
  const firstImage = await waitFor("image preview", () => env.findAll(env.root, element => element.localName === "img")[0]);
  const firstSrc = firstImage.getAttribute("src");
  assert.match(firstSrc, /pixel\.png/);
  const secondReconnect = await beginOfflineReconnect(env);
  const pngTwo = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x02, 0x03]);
  writeFileSync(join(work, "pixel.png"), pngTwo);
  const future = new Date(Date.now() + 4000);
  utimesSync(join(work, "pixel.png"), future, future);
  await waitForReconnect(env, secondReconnect);
  await waitFor("image version refreshed after reconnect", () => {
    const image = env.findAll(env.root, element => element.localName === "img")[0];
    const src = image?.getAttribute("src") ?? "";
    return src !== firstSrc && /v=/.test(src) ? src : null;
  }, 6000);

  env.click(findRow(env, "src/index.ts").querySelector('[role="treeitem"]'));
  await waitFor("current src preview before delete", () =>
    env.root.textContent.includes("export const reconnected = 2;"));
  const thirdReconnect = await beginOfflineReconnect(env);
  rmSync(join(work, "src", "index.ts"));
  await waitForReconnect(env, thirdReconnect);
  await waitFor("reconciled deletion notice", () =>
    env.root.textContent.includes("文件不存在或已被删除"), 6000);
  assert.equal(findRow(env, "src/index.ts"), null, "deleted row disappears during reconciliation");
});

test("manual directory refresh updates or flags the open preview in heavy and cap-reached directories", async t => {
  const heavy = await createOfflineUi(t);
  await openFilesView(heavy.env);
  await expandRow(heavy.env, "node_modules");
  await waitFor("pkg row", () => findRow(heavy.env, "node_modules/pkg"));
  await expandRow(heavy.env, "node_modules/pkg");
  await waitFor("heavy child file", () => findRow(heavy.env, "node_modules/pkg/index.js"));
  heavy.env.click(findRow(heavy.env, "node_modules/pkg/index.js").querySelector('[role="treeitem"]'));
  await waitFor("heavy preview initial", () => heavy.env.root.textContent.includes("module.exports = 1"));
  writeFileSync(join(heavy.work, "node_modules", "pkg", "index.js"), "module.exports = 2;\n");
  heavy.env.click(findRow(heavy.env, "node_modules/pkg").querySelector('button[aria-label="刷新目录 node_modules/pkg"]'));
  await waitFor("heavy preview refreshed", () => heavy.env.root.textContent.includes("module.exports = 2"), 5000);
  rmSync(join(heavy.work, "node_modules", "pkg", "index.js"));
  heavy.env.click(findRow(heavy.env, "node_modules/pkg").querySelector('button[aria-label="刷新目录 node_modules/pkg"]'));
  await waitFor("heavy preview deletion notice", () => heavy.env.root.textContent.includes("文件不存在或已被删除"), 5000);

  const capped = await createOfflineUi(t, { fsWatchLimit: 1 });
  await openFilesView(capped.env);
  await expandRow(capped.env, "src");
  await waitFor("cap reached src", () => findRow(capped.env, "src")?.querySelector('[data-fs-watch-state="cap-reached"]'));
  capped.env.click(findRow(capped.env, "src/index.ts").querySelector('[role="treeitem"]'));
  await waitFor("capped preview initial", () => capped.env.root.textContent.includes("export const hello = 'world'"));
  writeFileSync(join(capped.work, "src", "index.ts"), "export const manual = 7;\n");
  capped.env.click(findRow(capped.env, "src").querySelector('button[aria-label="刷新目录 src"]'));
  await waitFor("capped preview refreshed", () => capped.env.root.textContent.includes("export const manual = 7;"), 5000);
});

test("re-clicking the open file triggers one revalidation without relying on events", async t => {
  const fixture = await createOfflineUi(t, { fsWatchSupported: false });
  const { env, work } = fixture;
  await openFilesView(env);
  await expandRow(env, "docs");
  await waitFor("guide row", () => findRow(env, "docs/guide.md"));
  env.click(findRow(env, "docs/guide.md").querySelector('[role="treeitem"]'));
  await waitFor("initial guide preview", () => env.root.textContent.includes("Initial content."));
  const fileFetches = () => env.requests.filter(entry =>
    entry.url.includes("/api/fs/file") && entry.url.includes("docs%2Fguide.md")).length;
  const before = fileFetches();
  writeFileSync(join(work, "docs", "guide.md"), "# Guide\n\nRevalidated on explicit click.\n");
  env.click(findRow(env, "docs/guide.md").querySelector('[role="treeitem"]'));
  await waitFor("revalidated preview content", () => env.root.textContent.includes("Revalidated on explicit click."), 5000);
  assert.ok(fileFetches() > before, "explicit same-file click must revalidate against the server");
});

test("watch degradation labels heavy, cap-reached and unsupported directories and keeps manual refresh available", async t => {
  const heavy = await createOfflineUi(t);
  await openFilesView(heavy.env);
  await expandRow(heavy.env, "node_modules");
  await waitFor("heavy watch state", () =>
    findRow(heavy.env, "node_modules")?.querySelector('[data-fs-watch-state="unwatched-heavy"]'));
  await expandRow(heavy.env, "node_modules/pkg");
  await waitFor("heavy directory still browseable", () => findRow(heavy.env, "node_modules/pkg/index.js"));

  const capped = await createOfflineUi(t, { fsWatchLimit: 1 });
  await openFilesView(capped.env);
  await expandRow(capped.env, "src");
  await waitFor("cap reached label", () =>
    findRow(capped.env, "src")?.querySelector('[data-fs-watch-state="cap-reached"]'));
  const beforeRefresh = capped.env.requests.filter(entry => entry.url.includes("/api/fs/tree") && entry.url.includes("path=src")).length;
  capped.env.click(findRow(capped.env, "src").querySelector('button[aria-label="刷新目录 src"]'));
  await waitFor("manual refresh after cap", () =>
    capped.env.requests.filter(entry => entry.url.includes("/api/fs/tree") && entry.url.includes("path=src")).length > beforeRefresh);
  assert.ok(findRow(capped.env, "src/index.ts"));

  const unsupported = await createOfflineUi(t, { fsWatchSupported: false });
  await openFilesView(unsupported.env);
  const banner = await waitFor("unsupported banner", () =>
    unsupported.env.findByAttribute("data-fs-watch-root", "true"));
  assert.equal(banner.getAttribute("data-fs-watch-state"), "unsupported");
  const beforeRootRefresh = unsupported.env.requests.filter(entry => entry.url.includes("/api/fs/tree") && /[?&]path=&?$/.test(entry.url)).length;
  const refresh = banner.querySelectorAll("button").find(button => button.textContent.includes("刷新"));
  unsupported.env.click(refresh);
  await waitFor("manual root refresh", () =>
    unsupported.env.requests.filter(entry => entry.url.includes("/api/fs/tree") && /[?&]path=&?$/.test(entry.url)).length > beforeRootRefresh);
});

test("watch declarations serialize concurrent expansions so late older responses cannot erase cap-reached labels", async t => {
  let releaseFirst;
  const firstGate = new Promise(resolve => { releaseFirst = resolve; });
  let markFirstWatch;
  const firstWatchStarted = new Promise(resolve => { markFirstWatch = resolve; });
  let held = false;
  const fixture = await createOfflineUi(t, {
    fsWatchLimit: 1,
    beforeRequest: async ({ url, method }) => {
      if (held || method !== "POST" || !url.includes("/api/fs/watch")) return;
      held = true;
      markFirstWatch();
      await firstGate;
    },
  });
  const { env } = fixture;
  await openFilesView(env);
  await firstWatchStarted;
  await expandRow(env, "src");
  await waitFor("src children while root watch request is still pending", () => findRow(env, "src/index.ts"));
  releaseFirst();
  await waitFor("cap reached label after serialized watch declarations", () =>
    findRow(env, "src")?.querySelector('[data-fs-watch-state="cap-reached"]'));
  const watchEntries = () => env.requests.filter(entry =>
    entry.url.includes("/api/fs/watch") && entry.status === 200);
  await waitFor("latest watch declaration settles last", () => {
    const entries = watchEntries();
    const latest = entries.at(-1)?.body?.paths;
    return entries.length >= 2 && Array.isArray(latest) && latest.includes("src");
  });
  const entries = watchEntries();
  assert.equal(entries[0].body?.paths?.includes("src"), false,
    "the older in-flight declaration must settle before any later declaration is sent");
  assert.deepEqual(entries.at(-1).body?.paths, ["", "src"]);
});

test("escaping symlink expansion prunes expanded state and shows degraded watch marker without poisoning watchers", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work, root } = fixture;
  const outside = join(root, "outside");
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "secret\n");
  symlinkSync(outside, join(work, "escape-dir"), "dir");
  await openFilesView(env);
  await waitFor("escape-dir row", () => findRow(env, "escape-dir"));
  await expandRow(env, "escape-dir");
  const marker = await waitFor("escape-dir degraded marker", () =>
    findRow(env, "escape-dir")?.querySelector('[data-fs-watch-state="unsupported"]'), 5000);
  assert.equal(marker.getAttribute("data-fs-watch-reason"), "outside-root");
  assert.equal(findRow(env, "escape-dir/secret.txt"), null, "escaping symlink directories never expand");

  await expandRow(env, "src");
  await waitFor("src child after degraded path", () => findRow(env, "src/index.ts"));
  await waitFor("filtered watch declaration", () => {
    const requests = env.requests.filter(entry => entry.url.includes("/api/fs/watch") && entry.status === 200);
    return requests.some(entry => {
      const paths = entry.body?.paths;
      return Array.isArray(paths)
        && paths.includes("")
        && paths.includes("src")
        && !paths.includes("escape-dir");
    });
  });
  await waitFor("root and src watchers established", () =>
    fixture.controller.fsWatchStats().watchers >= 2 ? true : null);
  assert.equal(env.findByAttribute("data-fs-watch-root", "true"), null, "root stays watched");
  await waitFor("persisted expanded paths drop escape-dir", () => {
    const raw = env.localStorage.getItem(FS_UI_STORAGE_KEY);
    if (!raw) return false;
    const paths = JSON.parse(raw).homes?.[work]?.expandedPaths ?? [];
    return paths.includes("src") && !paths.includes("escape-dir");
  });
});

test("reload prunes escaping symlink and missing expanded paths while keeping root and valid watchers", async t => {
  const fixture = await createOfflineUi(t);
  const { env, work, root } = fixture;
  const outside = join(root, "outside-reload");
  mkdirSync(outside, { recursive: true });
  symlinkSync(outside, join(work, "escape-dir"), "dir");
  await openFilesView(env);
  env.localStorage.setItem(FS_UI_STORAGE_KEY, JSON.stringify({
    version: 1,
    lastWorkspace: work,
    homes: { [work]: { expandedPaths: ["escape-dir", "gone", "gone/deep", "src"] } },
  }));
  const remounted = await fixture.remount();
  await openFilesView(remounted);
  await waitFor("restored src children", () => findRow(remounted, "src/index.ts"), 8000);
  await waitFor("restored escape marker", () =>
    findRow(remounted, "escape-dir")?.querySelector('[data-fs-watch-state="unsupported"]'), 8000);
  assert.equal(findRow(remounted, "gone"), null, "missing expanded directories never resurface");
  await waitFor("valid watch declaration after reload", () => {
    const requests = remounted.requests.filter(entry => entry.url.includes("/api/fs/watch") && entry.status === 200);
    return requests.some(entry => {
      const paths = entry.body?.paths;
      return Array.isArray(paths)
        && paths.includes("")
        && paths.includes("src")
        && !paths.includes("escape-dir")
        && !paths.includes("gone");
    });
  }, 8000);
  await waitFor("root and valid watchers after reload", () =>
    fixture.controller.fsWatchStats().watchers >= 2 ? true : null);
  assert.equal(remounted.findByAttribute("data-fs-watch-root", "true"), null, "root and valid directories stay watched");
  await waitFor("sanitized storage after reload", () => {
    const raw = remounted.localStorage.getItem(FS_UI_STORAGE_KEY);
    if (!raw) return false;
    const paths = JSON.parse(raw).homes?.[work]?.expandedPaths ?? [];
    return paths.includes("src") && !paths.includes("escape-dir") && !paths.includes("gone") && !paths.includes("gone/deep");
  });
});

test("reload through a truncated parent prunes missing descendants while keeping root and valid watchers", async t => {
  const fixture = await createOfflineUi(t, { fsTreeLimit: 4 });
  const { env, work } = fixture;
  await openFilesView(env);
  env.localStorage.setItem(FS_UI_STORAGE_KEY, JSON.stringify({
    version: 1,
    lastWorkspace: work,
    homes: { [work]: { expandedPaths: ["src", "zz-bad", "zz-bad/deep"] } },
  }));
  const remounted = await fixture.remount();
  await openFilesView(remounted);
  await waitFor("src restored behind truncated root", () => findRow(remounted, "src/index.ts"), 8000);
  await waitFor("truncation notice visible", () => remounted.root.textContent.includes("已截断"));
  await waitFor("missing descendants pruned from storage", () => {
    const raw = remounted.localStorage.getItem(FS_UI_STORAGE_KEY);
    if (!raw) return false;
    const paths = JSON.parse(raw).homes?.[work]?.expandedPaths ?? [];
    return paths.includes("src") && !paths.includes("zz-bad") && !paths.includes("zz-bad/deep");
  }, 8000);
  await waitFor("valid watch declaration after truncated reload", () => {
    const requests = remounted.requests.filter(entry => entry.url.includes("/api/fs/watch") && entry.status === 200);
    return requests.some(entry => {
      const paths = entry.body?.paths;
      return Array.isArray(paths) && paths.includes("") && paths.includes("src")
        && !paths.includes("zz-bad") && !paths.includes("zz-bad/deep");
    });
  }, 8000);
  await waitFor("root and valid watchers behind truncated parent", () =>
    fixture.controller.fsWatchStats().watchers >= 2 ? true : null);
  assert.equal(remounted.findByAttribute("data-fs-watch-root", "true"), null, "root stays watched");
});

test("large trees virtualize rows, keep scroll and selection stable, position menus and restore expansions after reload", async t => {
  const fixture = await createOfflineUi(t, { tree: true });
  const { env, work } = fixture;
  const tree = await openFilesView(env);
  const rowCount = Number(await waitFor("virtualized tree", () => tree.getAttribute("data-fs-row-count")));
  assert.ok(rowCount > 80, `expected >80 rows, got ${rowCount}`);
  assert.equal(tree.getAttribute("data-fs-virtualized"), "true");
  const mounted = env.findAll(env.root, element => element.hasAttribute("data-fs-path")).length;
  assert.ok(mounted < 60, `only the viewport window should mount, got ${mounted}`);

  tree.scrollTop = 700;
  env.fire(tree, "scroll");
  const scrolledRow = await waitFor("scrolled bulk row", () =>
    env.findAll(env.root, element => element.hasAttribute("data-fs-path"))
      .find(element => /^bulk-0(2[5-9]|3[0-9])/.test(element.getAttribute("data-fs-path") ?? "")));
  env.click(scrolledRow.querySelector('[role="treeitem"]'));
  const selectedPath = scrolledRow.getAttribute("data-fs-path");
  await waitFor("row selected", () => findRow(env, selectedPath)?.getAttribute("data-fs-selected") === "true");

  const menuTree = env.findByAttribute("role", "tree");
  env.fire(menuTree, "keydown", { key: "F10", shiftKey: true, ctrlKey: false, metaKey: false, altKey: false });
  const menu = await waitFor("virtualized menu", () => env.findByAttribute("data-fs-context-menu", "keyboard"));
  assert.equal(menu.getAttribute("data-fs-menu-path"), selectedPath);
  const left = Number.parseFloat(menu.style.left);
  const top = Number.parseFloat(menu.style.top);
  assert.ok(left >= 8 && left <= 1280 - 232 - 8, `menu left ${left} must stay inside viewport`);
  assert.ok(top >= 8 && top <= 800 - 8 - 132, `menu top ${top} must stay inside viewport`);
  env.fire(env.window, "keydown", { key: "Escape", bubbles: true, cancelable: true });
  await waitFor("virtualized menu closed", () => env.findByAttribute("data-fs-context-menu", "keyboard") === null);

  writeFileSync(join(work, "zz-after-refresh.txt"), "new entry\n");
  await waitFor("row count grows", () => Number(env.findByAttribute("role", "tree").getAttribute("data-fs-row-count")) > rowCount);
  assert.equal(env.findByAttribute("role", "tree").scrollTop, 700, "scroll position stays stable across refresh");
  assert.equal(findRow(env, selectedPath)?.getAttribute("data-fs-selected"), "true", "selection stays stable across refresh");

  const rootTree = env.findByAttribute("role", "tree");
  rootTree.scrollTop = 0;
  env.fire(rootTree, "scroll");
  await waitFor("src row back in viewport", () => findRow(env, "src"));
  const workspaceSelect = env.findByAttribute("aria-label", "切换文件工作区");
  workspaceSelect.value = work;
  env.fire(workspaceSelect, "change");
  await waitFor("selected workspace", () => workspaceSelect.value === work);
  await expandRow(env, "src");
  await waitFor("src restored children", () => findRow(env, "src/index.ts"));
  await waitFor("expanded paths persisted", () => {
    const raw = env.localStorage.getItem(FS_UI_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return parsed.homes?.[work]?.expandedPaths?.includes("src") && parsed.lastWorkspace === work;
  });

  rmSync(join(work, "docs"), { recursive: true, force: true });
  const refreshed = await fixture.remount();
  const restoredTree = await openFilesView(refreshed);
  await waitFor("restored src expansion", () => findRow(refreshed, "src/index.ts"), 6000);
  assert.equal(refreshed.findByAttribute("aria-label", "切换文件工作区").value, work);
  assert.equal(findRow(refreshed, "docs"), null, "removed directories are silently dropped");
  await waitFor("sanitized expanded paths", () => {
    const raw = refreshed.localStorage.getItem(FS_UI_STORAGE_KEY);
    if (!raw) return false;
    const paths = JSON.parse(raw).homes?.[work]?.expandedPaths ?? [];
    return paths.includes("src") && !paths.includes("docs");
  });
  assert.ok(restoredTree);
});

test("tree keyboard navigation expands, enters, previews, collapses and returns to the parent", async t => {
  const fixture = await createOfflineUi(t);
  const { env } = fixture;
  await openFilesView(env);
  const tree = env.findByAttribute("role", "tree");
  const selectedPath = () => env.findAll(env.root, element => element.getAttribute("data-fs-selected") === "true")
    .at(0)?.getAttribute("data-fs-path") ?? null;
  const key = (name, extra = {}) => env.fire(tree, "keydown", {
    key: name, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra,
  });
  tree.focus();
  for (let step = 0; step < 12 && selectedPath() !== "docs"; step += 1) {
    key("ArrowDown");
    await sleep(5);
  }
  await waitFor("docs selected", () => selectedPath() === "docs");
  key("ArrowRight");
  await waitFor("docs expanded by keyboard", () => findRow(env, "docs/guide.md"));
  key("ArrowRight");
  await waitFor("first child selected", () => selectedPath() === "docs/guide.md");
  key("Enter");
  await waitFor("file previewed by Enter", () => env.root.textContent.includes("Initial content."));
  key("ArrowLeft");
  await waitFor("parent selected", () => selectedPath() === "docs");
  key("ArrowLeft");
  await waitFor("docs collapsed by keyboard", () => findRow(env, "docs/guide.md") === null && findRow(env, "docs"));
});

test("board guides document the files view, realtime leases, caches, virtual tree, quick launch and offline check", () => {
  const read = path => readFileSync(join(PACKAGE_ROOT, path), "utf8");
  const board = read("skills/herdr-bots/references/board.md");
  for (const marker of [
    "Files and quick launch", "GET /api/fs/tree", "GET /api/fs/file", "POST /api/fs/watch", "overflow",
    "unwatched-heavy", "cap-reached", "unsupported", "ETag", "304", "localStorage", "VisibleTreeRow",
    "ContextMenu", "快捷启动", "TerminalDrawer", "test/board-fs-offline-ui.test.ts",
  ]) assert.ok(board.includes(marker), `board.md missing ${marker}`);
  const skill = read("skills/herdr-bots/SKILL.md");
  for (const marker of ["文件", "ETag", "overflow", "TerminalDrawer", "preview modal"]) {
    assert.ok(skill.includes(marker), `SKILL.md missing ${marker}`);
  }
  for (const marker of ["文件", "ETag", "overflow", "TerminalDrawer"]) {
    assert.ok(BOTS_SKILL_MANUAL.includes(marker), `bots --skill missing ${marker}`);
  }
  for (const file of ["README.md", "README.en.md"]) {
    const text = read(file);
    for (const marker of ["文件", "SSE", "ETag"]) assert.ok(text.includes(marker), `${file} missing ${marker}`);
  }
});
