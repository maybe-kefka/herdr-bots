import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  FS_CONTEXT_MENU_MARGIN,
  buildDirectoryLaunchPrompt,
  contextMenuAnchorForRow,
  executeFsContextMenuAction,
  planFsContextMenu,
  positionContextMenu,
  type DirectoryLaunchPrompt,
  type FsContextMenuPlan,
} from "../dist/board-ui/features/fs-tree-context-menu/model.js";
import {
  acceptDirResponse,
  buildVisibleRows,
  createFsBrowserState,
  requestContext,
} from "../dist/board-ui/features/fs-tree-browser/model.js";
import {
  createTreeNavigation,
  openTreeContextMenu,
  reduceTreeKey,
  rowIndexForPath,
  selectTreeRow,
} from "../dist/board-ui/features/fs-tree-browser/tree-navigation.js";
import {
  FS_TREE_ROW_HEIGHT,
  revealTreeRow,
  virtualTreeSlice,
  visibleWindowRows,
  createTreeScrollState,
} from "../dist/board-ui/features/fs-tree-browser/visible-tree.js";
import {
  buildLaunchRequestBody,
  createQuickLaunchState,
  selectQuickLaunchTarget,
} from "../dist/board-ui/features/quick-launch/model.js";
import type { FsTreeEntry } from "../dist/board-ui/entities/fs-tree/types.js";

const UI_ROOT = join(PACKAGE_ROOT, "src", "board-ui");
const BUNDLED_DIR = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const readUi = (path: string) => readFileSync(join(UI_ROOT, path), "utf8");
const readBundled = (name: string) => readFileSync(join(BUNDLED_DIR, name), "utf8");
const normalizeUnicode = (text: string) => text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

const fileEntry = (path: string): FsTreeEntry => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "file",
  symlink: false,
  size: 4,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
}) as FsTreeEntry;

const dirEntry = (path: string): FsTreeEntry => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "dir",
  symlink: false,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
}) as FsTreeEntry;

test("context menu plans items, copy paths and launch directories for files, dirs and root", () => {
  const dirPlan = planFsContextMenu("/ws/alpha", { path: "src/lib", kind: "dir" });
  assert.equal(dirPlan.relativeCopy, "src/lib");
  assert.equal(dirPlan.absoluteCopy, "/ws/alpha/src/lib");
  assert.equal(dirPlan.launchDir, "src/lib");
  assert.equal(dirPlan.launchCwd, "/ws/alpha/src/lib");
  assert.deepEqual(dirPlan.items.map(item => [item.action, item.label]), [
    ["copy-relative", "复制相对路径"],
    ["copy-absolute", "复制绝对路径"],
    ["launch-bot", "在此目录启动 Bot…"],
    ["launch-team", "在此目录启动 Team…"],
  ]);

  const filePlan = planFsContextMenu("/ws/alpha", { path: "src/lib/index.ts", kind: "file" });
  assert.equal(filePlan.relativeCopy, "src/lib/index.ts");
  assert.equal(filePlan.absoluteCopy, "/ws/alpha/src/lib/index.ts");
  assert.equal(filePlan.launchDir, "src/lib", "file targets launch from their parent directory");
  assert.equal(filePlan.launchCwd, "/ws/alpha/src/lib");

  const rootFilePlan = planFsContextMenu("/ws/alpha", { path: "readme.md", kind: "file" });
  assert.equal(rootFilePlan.launchDir, "");
  assert.equal(rootFilePlan.launchCwd, "/ws/alpha", "root-level files launch from the workspace root");

  const rootPlan = planFsContextMenu("/ws/alpha/", { path: "", kind: "dir" });
  assert.equal(rootPlan.relativeCopy, ".");
  assert.equal(rootPlan.absoluteCopy, "/ws/alpha");
  assert.equal(rootPlan.launchDir, "");
  assert.equal(rootPlan.launchCwd, "/ws/alpha");

  const windowsPlan = planFsContextMenu("C:\\ws\\alpha", { path: "src/a.ts", kind: "file" });
  assert.equal(windowsPlan.absoluteCopy, "C:\\ws\\alpha\\src\\a.ts");
  assert.equal(windowsPlan.launchCwd, "C:\\ws\\alpha\\src");
});

test("context menu placement clamps to the viewport edges and anchors onto row geometry", () => {
  assert.equal(FS_CONTEXT_MENU_MARGIN, 8);
  const viewport = { width: 800, height: 600 };
  const size = { width: 232, height: 140 };
  assert.deepEqual(positionContextMenu({ x: 100, y: 80 }, viewport, size), { x: 100, y: 80 });
  assert.deepEqual(positionContextMenu({ x: 790, y: 590 }, viewport, size), { x: 560, y: 452 });
  assert.deepEqual(positionContextMenu({ x: 2, y: 2 }, viewport, size), { x: 8, y: 8 });
  assert.deepEqual(positionContextMenu({ x: 700, y: 500 }, viewport, size, 16), { x: 552, y: 444 });
  assert.deepEqual(
    positionContextMenu({ x: 120, y: 90 }, { width: 120, height: 100 }, size),
    { x: 8, y: 8 },
    "tiny viewports stay inside the margin instead of producing negative offsets",
  );

  const rect = { left: 20, top: 50, width: 320, height: 420 };
  assert.deepEqual(contextMenuAnchorForRow(105, 2800, FS_TREE_ROW_HEIGHT, rect), { x: 48, y: 222 });
  assert.deepEqual(contextMenuAnchorForRow(0, 0, FS_TREE_ROW_HEIGHT, rect), { x: 48, y: 82 });
  assert.deepEqual(contextMenuAnchorForRow(-4, 0, FS_TREE_ROW_HEIGHT, rect), { x: 48, y: 82 }, "negative indexes clamp to the first row");
});

test("context menu actions copy via injected clipboard and produce directory launch prompts", async () => {
  const plan = planFsContextMenu("/ws/alpha", { path: "src/components", kind: "dir" });
  const copied: string[] = [];
  const toasts: Array<{ message: string; kind?: "ok" | "error" }> = [];
  let closes = 0;
  const launches: DirectoryLaunchPrompt[] = [];
  const events: string[] = [];
  const baseDeps = {
    copyText: async (text: string) => {
      copied.push(text);
      return true;
    },
    onToast: (message: string, kind?: "ok" | "error") => {
      toasts.push({ message, kind });
    },
    onOpenQuickLaunch: (prompt: DirectoryLaunchPrompt) => {
      events.push(`open:${prompt.initialKind}:${prompt.cwd}`);
      launches.push(prompt);
    },
    onClose: () => {
      closes += 1;
      events.push("close");
    },
  };

  await executeFsContextMenuAction("copy-relative", plan, baseDeps);
  await executeFsContextMenuAction("copy-absolute", plan, baseDeps);
  assert.deepEqual(copied, ["src/components", "/ws/alpha/src/components"]);
  assert.equal(closes, 2);
  assert.equal(toasts.length, 2);
  assert.match(toasts[0]?.message ?? "", /已复制相对路径/);
  assert.match(toasts[0]?.message ?? "", /src\/components/);
  assert.equal(toasts[0]?.kind, "ok");
  assert.match(toasts[1]?.message ?? "", /已复制绝对路径/);
  assert.match(toasts[1]?.message ?? "", /\/ws\/alpha\/src\/components/);

  await executeFsContextMenuAction("copy-relative", plan, {
    ...baseDeps,
    copyText: async () => false,
  });
  assert.equal(toasts[2]?.kind, "error");
  assert.match(toasts[2]?.message ?? "", /复制相对路径失败/);

  events.length = 0;
  await executeFsContextMenuAction("launch-bot", plan, baseDeps);
  await executeFsContextMenuAction("launch-team", plan, baseDeps);
  assert.deepEqual(launches, [
    { entry: "directory", home: "/ws/alpha", cwd: "/ws/alpha/src/components", initialKind: "bot" },
    { entry: "directory", home: "/ws/alpha", cwd: "/ws/alpha/src/components", initialKind: "team" },
  ]);
  assert.deepEqual(events, [
    "close",
    "open:bot:/ws/alpha/src/components",
    "close",
    "open:team:/ws/alpha/src/components",
  ], "launch actions close the menu before opening quick launch");

  const fileLaunch: FsContextMenuPlan = planFsContextMenu("/ws/alpha", { path: "docs/notes.md", kind: "file" });
  launches.length = 0;
  await executeFsContextMenuAction("launch-team", fileLaunch, baseDeps);
  assert.deepEqual(launches[0], {
    entry: "directory",
    home: "/ws/alpha",
    cwd: "/ws/alpha/docs",
    initialKind: "team",
  });

  assert.deepEqual(buildDirectoryLaunchPrompt("/ws/alpha", "", "bot"), {
    entry: "directory",
    home: "/ws/alpha",
    cwd: "/ws/alpha",
    initialKind: "bot",
  });
});

test("directory launch prompts prefill the shared quick launch form and request body", () => {
  const botPrompt = buildDirectoryLaunchPrompt("/ws/alpha", "src/components", "bot");
  let botState = createQuickLaunchState(botPrompt);
  assert.equal(botState.kind, "bot");
  assert.equal(botState.cwd, "/ws/alpha/src/components");
  assert.equal(botState.targetName, "");
  assert.equal(buildLaunchRequestBody(botState), null, "directory entry waits for an explicit target");
  botState = selectQuickLaunchTarget(botState, { kind: "bot", bot: "beta" });
  assert.deepEqual(buildLaunchRequestBody(botState), {
    kind: "bot",
    home: "/ws/alpha",
    cwd: "/ws/alpha/src/components",
    bot: "beta",
  });

  const teamPrompt = buildDirectoryLaunchPrompt("/ws/alpha", "", "team");
  let teamState = createQuickLaunchState(teamPrompt);
  assert.equal(teamState.kind, "team");
  assert.equal(teamState.cwd, "/ws/alpha", "root launch entry prefills the workspace root");
  teamState = selectQuickLaunchTarget(teamState, { kind: "team", team: "crew" });
  assert.deepEqual(buildLaunchRequestBody(teamState), {
    kind: "team",
    home: "/ws/alpha",
    cwd: "/ws/alpha",
    team: "crew",
  });
});

test("keyboard and pointer menus resolve paths from rows after virtual scrolling", () => {
  let state = createFsBrowserState("/ws/alpha");
  const ctx = requestContext(state)!;
  const entries = Array.from({ length: 200 }, (_, index) => fileEntry(`file-${index}.txt`));
  entries[10] = dirEntry("folder-10");
  state = acceptDirResponse(state, ctx, "", { entries, total: entries.length, truncated: false });
  const rows = buildVisibleRows(state);
  assert.equal(rows.length, 200);

  const initial = createTreeScrollState(280);
  const firstSlice = virtualTreeSlice(rows.length, initial.scrollTop, initial.viewportHeight);
  assert.equal(firstSlice.virtualized, true);
  assert.equal(visibleWindowRows(rows, firstSlice).some(row => row.path === "file-150.txt"), false);

  const targetPath = "file-150.txt";
  const selected = selectTreeRow(createTreeNavigation(), targetPath);
  const keyboardMenu = reduceTreeKey(selected, rows, { key: "F10", shiftKey: true });
  assert.equal(keyboardMenu.command.type, "open-menu");
  if (keyboardMenu.command.type === "open-menu") {
    assert.equal(keyboardMenu.command.menu.path, targetPath);
    assert.equal(keyboardMenu.command.menu.kind, "file");
    assert.equal(keyboardMenu.command.menu.x, null, "keyboard menus carry no pointer coordinates");
  }
  const contextKeyMenu = reduceTreeKey(selected, rows, { key: "ContextMenu" });
  if (contextKeyMenu.command.type === "open-menu") {
    assert.equal(contextKeyMenu.command.menu.path, targetPath);
  }

  const index = rowIndexForPath(rows, targetPath);
  assert.equal(index, 150);
  const revealed = revealTreeRow(initial, index, rows.length);
  const scrolledSlice = virtualTreeSlice(rows.length, revealed.scrollTop, revealed.viewportHeight);
  assert.equal(visibleWindowRows(rows, scrolledSlice).some(row => row.path === targetPath), true);
  const anchor = contextMenuAnchorForRow(index, revealed.scrollTop, FS_TREE_ROW_HEIGHT, {
    left: 16,
    top: 40,
    width: 300,
    height: revealed.viewportHeight,
  });
  assert.equal(anchor.x, 44);
  assert.ok(anchor.y >= 40 && anchor.y <= 40 + revealed.viewportHeight + 8, "keyboard anchor lands on the scrolled row near the viewport");

  const pointerMenu = openTreeContextMenu(createTreeNavigation(), rows, "file-199.txt", "pointer", { x: 310, y: 240 });
  assert.equal(pointerMenu.contextMenu?.path, "file-199.txt");
  assert.equal(pointerMenu.contextMenu?.x, 310);
  assert.equal(openTreeContextMenu(pointerMenu, rows, "missing.txt", "pointer"), pointerMenu);
});

test("files workspace wires the shared context menu, keyboard seam and root launch entries", () => {
  const files = readUi("widgets/files-workspace/FilesWorkspace.tsx");
  const tree = readUi("features/fs-tree-browser/FsTreeView.tsx");
  const menu = readUi("features/fs-tree-context-menu/FsContextMenu.tsx");
  const app = readUi("app/App.tsx");

  assert.match(files, /FsContextMenu/);
  assert.match(files, /onContextMenuRequest=\{/);
  assert.match(files, /contextMenu=\{/);
  assert.match(files, /onContextMenuClose=\{/);
  assert.match(files, /executeFsContextMenuAction/);
  assert.match(files, /copyTextToClipboard/);
  assert.match(files, /onToast/);
  assert.match(files, /buildDirectoryLaunchPrompt/);
  assert.match(files, /根目录启动 Bot/);
  assert.match(files, /根目录启动 Team/);
  assert.match(files, /data-fs-root-launch=/);
  assert.match(files, /entry: "directory"|buildDirectoryLaunchPrompt\(effectiveHome, "", kind\)/);
  assert.match(files, /onOpenQuickLaunch/);
  assert.match(files, /useState/);

  assert.match(tree, /onContextMenuRequest\?: \(menu: TreeContextMenuState/);
  assert.match(tree, /onContextMenuClose\?:/);
  assert.match(tree, /contextMenu\?:/);
  assert.match(tree, /contextMenuAnchorForRow|onContextMenuRequest\?\.\(/);
  assert.match(tree, /onContextMenuCloseRef/);
  assert.match(tree, /event\.stopPropagation\(\)/);
  assert.match(tree, /event\.preventDefault\(\)/);
  assert.match(tree, /rowIndexForPath/);

  assert.match(menu, /role="menu"/);
  assert.match(menu, /role="menuitem"/);
  assert.match(menu, /role="separator"/);
  assert.match(menu, /data-fs-context-menu=\{/);
  assert.match(menu, /data-fs-menu-path=\{/);
  assert.match(menu, /data-fs-menu-item=\{/);
  assert.match(menu, /positionContextMenu/);
  assert.match(menu, /style=\{\{ left:/);
  assert.match(menu, /addEventListener\("pointerdown"/);
  assert.match(menu, /addEventListener\("resize"/);
  assert.match(menu, /addEventListener\("scroll"/);
  assert.match(menu, /event\.key !== "Escape"/);
  assert.match(menu, /ArrowDown/);
  assert.match(menu, /ArrowUp/);
  assert.match(menu, /onAction\(/);

  assert.match(app, /onToast=\{showToast\}/);
  assert.ok(app.split("\n").length <= 500, "App.tsx must stay under the 500 line budget");

  const js = normalizeUnicode(readBundled("app.js"));
  for (const marker of [
    "data-fs-context-menu", "data-fs-menu-path", "data-fs-menu-item", "data-fs-root-launch",
    "复制相对路径", "复制绝对路径", "在此目录启动 Bot…", "在此目录启动 Team…",
    "根目录启动 Bot", "根目录启动 Team", "已复制", "失败：",
  ]) {
    assert.ok(js.includes(marker), `bundled app.js must contain ${marker}`);
  }
  const css = readBundled("styles.css");
  assert.ok(css.includes(".z-\\[70\\]"), "context menu float layer utility must be compiled");
});
