import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  FS_ROW_FLASH_MS,
  acceptDirResponse,
  activeFlashPaths,
  beginDirLoad,
  buildFsRows,
  buildVisibleRows,
  createFsBrowserState,
  diffFsEntries,
  expandDir,
  expireFlashes,
  requestContext,
  switchHome,
  type VisibleTreeRow,
} from "../dist/board-ui/features/fs-tree-browser/model.js";
import type { FsTreeEntry } from "../dist/board-ui/entities/fs-tree/types.js";
import {
  DEFAULT_TREE_VIEWPORT_HEIGHT,
  FS_TREE_ROW_HEIGHT,
  VIRTUAL_ROW_THRESHOLD,
  createTreeScrollState,
  revealTreeRow,
  scrollTreeTo,
  virtualTreeSlice,
  visibleWindowRows,
} from "../dist/board-ui/features/fs-tree-browser/visible-tree.js";
import {
  closeTreeContextMenu,
  createTreeNavigation,
  openTreeContextMenu,
  reconcileTreeNavigation,
  reduceTreeKey,
  rowIndexForPath,
  selectTreeRow,
} from "../dist/board-ui/features/fs-tree-browser/tree-navigation.js";

const boardUi = join(PACKAGE_ROOT, "src", "board-ui");
const readUI = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");
const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");

const dirEntry = (path: string, extra: Partial<Record<string, unknown>> = {}): FsTreeEntry => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "dir",
  symlink: false,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
} as FsTreeEntry);

const fileEntry = (path: string, extra: Partial<Record<string, unknown>> = {}): FsTreeEntry => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "file",
  symlink: false,
  size: 4,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
} as FsTreeEntry);

function buildSampleState() {
  let state = createFsBrowserState("/work/one");
  const ctx = requestContext(state)!;
  state = acceptDirResponse(state, ctx, "", {
    entries: [dirEntry("src"), dirEntry("docs"), fileEntry("readme.md"), fileEntry("zeta.txt")],
    total: 4,
    truncated: false,
  });
  state = expandDir(state, "src");
  state = acceptDirResponse(state, ctx, "src", {
    entries: [dirEntry("src/nested"), fileEntry("src/index.ts"), fileEntry("src/a.ts")],
    total: 3,
    truncated: false,
  });
  state = expandDir(state, "docs");
  return state;
}

test("visible tree rows flatten expansion state, depth, parent and notices", () => {
  const state = buildSampleState();
  const rows = buildVisibleRows(state);
  assert.deepEqual(
    rows.map(row => [
      row.kind,
      row.path,
      row.depth,
      row.kind === "entry" ? row.expanded : null,
      row.kind === "entry" ? row.parentPath : row.notice,
    ]),
    [
      ["entry", "src", 0, true, null],
      ["entry", "src/nested", 1, false, "src"],
      ["entry", "src/index.ts", 1, false, "src"],
      ["entry", "src/a.ts", 1, false, "src"],
      ["entry", "docs", 0, true, null],
      ["notice", "docs", 1, null, "加载中…"],
      ["entry", "readme.md", 0, false, null],
      ["entry", "zeta.txt", 0, false, null],
    ],
  );
  const src = rows[0];
  assert.equal(src.kind, "entry");
  if (src.kind === "entry") {
    assert.equal(src.entry.kind, "dir");
    assert.equal(src.entry.path, "src");
    assert.equal(src.key, "entry:src");
  }
  const notice = rows[5];
  assert.equal(notice.kind, "notice");
  if (notice.kind === "notice") {
    assert.equal(notice.tone, "muted");
    assert.equal(notice.notice, "加载中…");
  }
  assert.deepEqual(buildFsRows(state).map(row => [row.kind, row.path, row.depth]), [
    ["entry", "src", 0],
    ["entry", "src/nested", 1],
    ["entry", "src/index.ts", 1],
    ["entry", "src/a.ts", 1],
    ["entry", "docs", 0],
    ["notice", "docs", 1],
    ["entry", "readme.md", 0],
    ["entry", "zeta.txt", 0],
  ], "legacy FsTreeRow view stays compatible with the visible tree");

  let collapsed = buildSampleState();
  const ctx = requestContext(collapsed)!;
  collapsed = { ...collapsed, expanded: new Set([""]) };
  assert.equal(buildVisibleRows(collapsed).some(row => row.path.startsWith("src/")), false);
  assert.equal(buildVisibleRows(collapsed).length, 4);
  collapsed = acceptDirResponse(collapsed, ctx, "src", {
    entries: [fileEntry("src/new.ts")],
    total: 1,
    truncated: false,
  });
  assert.equal(buildVisibleRows(collapsed).some(row => row.path === "src/new.ts"), false, "collapsed children stay hidden");
});

test("virtual tree slice mounts only the viewport and overscan rows for large directories", () => {
  assert.equal(VIRTUAL_ROW_THRESHOLD, 80);
  assert.equal(FS_TREE_ROW_HEIGHT, 28);
  const small = virtualTreeSlice(80, 0, 280);
  assert.equal(small.virtualized, false);
  assert.deepEqual([small.start, small.end, small.topSpacer, small.bottomSpacer], [0, 80, 0, 0]);
  assert.equal(small.totalHeight, 80 * 28);

  const large = virtualTreeSlice(200, 0, 280);
  assert.equal(large.virtualized, true);
  assert.equal(large.totalHeight, 200 * 28);
  assert.equal(large.start, 0);
  assert.equal(large.end, 16, "10 visible rows plus 6 overscan rows");
  assert.equal(large.topSpacer, 0);
  assert.equal(large.bottomSpacer, (200 - 16) * 28);
  assert.ok(large.end - large.start < 200, "only a window of rows mounts");

  const middle = virtualTreeSlice(200, 2800, 280);
  assert.deepEqual([middle.start, middle.end], [94, 116]);
  assert.equal(middle.topSpacer, 94 * 28);
  assert.equal(middle.bottomSpacer, (200 - 116) * 28);

  const beyondEnd = virtualTreeSlice(200, 999999, 280);
  assert.equal(beyondEnd.end, 200);
  assert.equal(beyondEnd.bottomSpacer, 0);
  const negative = virtualTreeSlice(200, -400, 280);
  assert.equal(negative.start, 0);

  const custom = virtualTreeSlice(12, 0, 40, { threshold: 10, rowHeight: 20, overscan: 2 });
  assert.equal(custom.virtualized, true);
  assert.equal(custom.start, 0);
  assert.equal(custom.end, 4, "2 visible rows plus overscan");
  assert.equal(custom.totalHeight, 240);

  const rows: VisibleTreeRow[] = Array.from({ length: 200 }, (_, index) => ({
    kind: "entry" as const,
    key: `entry:file-${index}.txt`,
    path: `file-${index}.txt`,
    depth: 0,
    entry: fileEntry(`file-${index}.txt`),
    expanded: false,
    parentPath: null,
  }));
  const mounted = visibleWindowRows(rows, middle);
  assert.equal(mounted.length, middle.end - middle.start);
  assert.equal(mounted[0]?.path, "file-94.txt");
  assert.equal(mounted[mounted.length - 1]?.path, "file-115.txt");
});

test("scroll state reveals selected rows and handles viewport boundaries", () => {
  const initial = createTreeScrollState(280);
  assert.equal(initial.scrollTop, 0);
  assert.equal(initial.viewportHeight, 280);
  assert.equal(createTreeScrollState().viewportHeight, DEFAULT_TREE_VIEWPORT_HEIGHT);

  assert.equal(scrollTreeTo(initial, -50, 200).scrollTop, 0);
  const maxScroll = 200 * FS_TREE_ROW_HEIGHT - 280;
  assert.equal(scrollTreeTo(initial, 999999, 200).scrollTop, maxScroll);
  assert.equal(scrollTreeTo(initial, 140, 200).scrollTop, 140);

  const scrolled = scrollTreeTo(initial, 2800, 200);
  assert.equal(revealTreeRow(scrolled, 2, 200).scrollTop, 56, "rows above the viewport become visible");
  assert.equal(revealTreeRow(initial, 2, 200).scrollTop, 0, "already visible rows keep scroll position");

  const revealed = revealTreeRow(initial, 150, 200);
  assert.equal(revealed.scrollTop, 151 * FS_TREE_ROW_HEIGHT - 280);
  const rows: VisibleTreeRow[] = Array.from({ length: 200 }, (_, index) => ({
    kind: "entry" as const,
    key: `entry:file-${index}.txt`,
    path: `file-${index}.txt`,
    depth: 0,
    entry: fileEntry(`file-${index}.txt`),
    expanded: false,
    parentPath: null,
  }));
  const slice = virtualTreeSlice(rows.length, revealed.scrollTop, revealed.viewportHeight);
  assert.ok(visibleWindowRows(rows, slice).some(row => row.path === "file-150.txt"));

  const selectedOutside = selectTreeRow(createTreeNavigation(), "file-150.txt");
  const initialSlice = virtualTreeSlice(rows.length, initial.scrollTop, initial.viewportHeight);
  assert.equal(visibleWindowRows(rows, initialSlice).some(row => row.path === selectedOutside.selectedPath), false);
  assert.equal(selectedOutside.selectedPath, "file-150.txt", "selection persists while scrolled out of the virtual window");
  const selectedIndex = rowIndexForPath(rows, selectedOutside.selectedPath!);
  assert.equal(selectedIndex, 150);
  const nextScroll = revealTreeRow(initial, selectedIndex, rows.length);
  const nextSlice = virtualTreeSlice(rows.length, nextScroll.scrollTop, nextScroll.viewportHeight);
  assert.ok(visibleWindowRows(rows, nextSlice).some(row => row.path === "file-150.txt"));
});

test("directory refreshes keep expansion state and briefly highlight added or modified rows", () => {
  let state = createFsBrowserState("/work/two");
  const ctx = requestContext(state)!;
  state = acceptDirResponse(state, ctx, "", {
    entries: [fileEntry("a.txt"), fileEntry("b.txt"), dirEntry("src")],
    total: 3,
    truncated: false,
  });
  assert.deepEqual(state.flashes, {}, "initial load does not flash every row");

  state = expandDir(state, "src");
  state = beginDirLoad(state, ctx, "src");
  assert.equal(state.dirs["src"].status, "loading");
  state = acceptDirResponse(state, ctx, "src", {
    entries: [fileEntry("src/old.ts")],
    total: 1,
    truncated: false,
  }, { loadedAt: 1000, now: 1000 });
  state = acceptDirResponse(state, ctx, "", {
    entries: [
      fileEntry("a.txt", { mtimeMs: 5 }),
      fileEntry("b.txt"),
      fileEntry("c.txt"),
      dirEntry("src"),
    ],
    total: 4,
    truncated: false,
  }, { loadedAt: 2000, now: 2000 });
  assert.deepEqual(Object.keys(state.flashes).sort(), ["a.txt", "c.txt"]);
  assert.equal(state.flashes["b.txt"], undefined, "unchanged rows do not flash");
  assert.equal(state.dirs[""].loadedAt, 2000);
  assert.equal(state.expanded.has("src"), true, "expanded state survives refresh");
  assert.ok(buildVisibleRows(state).some(row => row.path === "src/old.ts"), "expanded children stay visible");

  const activeAtStart = activeFlashPaths(state, 2000);
  assert.deepEqual([...activeAtStart].sort(), ["a.txt", "c.txt"]);
  assert.equal(activeFlashPaths(state, 2000 + FS_ROW_FLASH_MS - 1).has("a.txt"), true);
  assert.equal(activeFlashPaths(state, 2000 + FS_ROW_FLASH_MS).has("a.txt"), false, "flash expires after about 2.6s");
  const expired = expireFlashes(state, 2000 + FS_ROW_FLASH_MS);
  assert.deepEqual(expired.flashes, {});
  assert.equal(expireFlashes(expired, 5000), expired, "no expired flashes leaves state untouched");

  const switched = switchHome(state, "/work/three");
  assert.deepEqual(switched.flashes, {}, "workspace switches clear pending highlights");
  assert.equal(switched.expanded.has("src"), false);

  assert.deepEqual(
    diffFsEntries(
      [fileEntry("same.txt"), fileEntry("moved.txt", { size: 4 }), dirEntry("keep")],
      [fileEntry("same.txt"), fileEntry("moved.txt", { size: 8 }), fileEntry("new.txt"), dirEntry("keep", { mtimeMs: 2 })],
    ),
    ["moved.txt", "new.txt", "keep"],
  );
});

test("keyboard navigation moves, expands, collapses, previews and opens menus at boundaries", () => {
  const rows = buildVisibleRows(buildSampleState());
  const first = reduceTreeKey(createTreeNavigation(), rows, { key: "ArrowDown" });
  assert.equal(first.handled, true);
  assert.deepEqual(first.command, { type: "select", path: "src" });
  assert.equal(first.navigation.selectedPath, "src");

  const down = reduceTreeKey(first.navigation, rows, { key: "ArrowDown" });
  assert.equal(down.navigation.selectedPath, "src/nested");
  assert.deepEqual(down.command, { type: "select", path: "src/nested" });

  const upBoundary = reduceTreeKey(first.navigation, rows, { key: "ArrowUp" });
  assert.equal(upBoundary.handled, true);
  assert.equal(upBoundary.navigation.selectedPath, "src");
  assert.deepEqual(upBoundary.command, { type: "none" });

  const atLast = selectTreeRow(createTreeNavigation(), "zeta.txt");
  const downBoundary = reduceTreeKey(atLast, rows, { key: "ArrowDown" });
  assert.equal(downBoundary.navigation.selectedPath, "zeta.txt");
  assert.deepEqual(downBoundary.command, { type: "none" });

  const fromNoneUp = reduceTreeKey(createTreeNavigation(), rows, { key: "ArrowUp" });
  assert.equal(fromNoneUp.navigation.selectedPath, "zeta.txt", "ArrowUp without selection starts at the last entry");

  const collapsedDir = selectTreeRow(createTreeNavigation(), "src/nested");
  const expand = reduceTreeKey(collapsedDir, rows, { key: "ArrowRight" });
  assert.deepEqual(expand.command, { type: "toggle-dir", path: "src/nested" });
  assert.equal(expand.navigation.selectedPath, "src/nested");

  const expandedDir = selectTreeRow(createTreeNavigation(), "src");
  const enterChild = reduceTreeKey(expandedDir, rows, { key: "ArrowRight" });
  assert.deepEqual(enterChild.command, { type: "select", path: "src/nested" });
  const fileRight = reduceTreeKey(selectTreeRow(createTreeNavigation(), "readme.md"), rows, { key: "ArrowRight" });
  assert.deepEqual(fileRight.command, { type: "none" });

  const collapse = reduceTreeKey(expandedDir, rows, { key: "ArrowLeft" });
  assert.deepEqual(collapse.command, { type: "toggle-dir", path: "src" });
  assert.equal(collapse.navigation.selectedPath, "src");

  const parent = reduceTreeKey(selectTreeRow(createTreeNavigation(), "src/index.ts"), rows, { key: "ArrowLeft" });
  assert.deepEqual(parent.command, { type: "select", path: "src" });
  const rootFileLeft = reduceTreeKey(selectTreeRow(createTreeNavigation(), "readme.md"), rows, { key: "ArrowLeft" });
  assert.deepEqual(rootFileLeft.command, { type: "none" });
  assert.equal(rootFileLeft.navigation.selectedPath, "readme.md");

  const dirEnter = reduceTreeKey(selectTreeRow(createTreeNavigation(), "docs"), rows, { key: "Enter" });
  assert.deepEqual(dirEnter.command, { type: "toggle-dir", path: "docs" });
  const fileEnter = reduceTreeKey(selectTreeRow(createTreeNavigation(), "readme.md"), rows, { key: "Enter" });
  assert.deepEqual(fileEnter.command, { type: "preview-file", path: "readme.md" });

  const skipNotice = reduceTreeKey(selectTreeRow(createTreeNavigation(), "docs"), rows, { key: "ArrowDown" });
  assert.equal(skipNotice.navigation.selectedPath, "readme.md", "arrows skip loading notices");

  const empty = reduceTreeKey(createTreeNavigation(), [], { key: "ArrowDown" });
  assert.equal(empty.handled, false);
  assert.deepEqual(empty.command, { type: "none" });
});

test("context menu opens from keyboard, context key and right click and closes on escape", () => {
  const rows = buildVisibleRows(buildSampleState());
  const selected = selectTreeRow(createTreeNavigation(), "src/index.ts");

  const shiftF10 = reduceTreeKey(selected, rows, { key: "F10", shiftKey: true });
  assert.equal(shiftF10.handled, true);
  assert.equal(shiftF10.command.type, "open-menu");
  if (shiftF10.command.type === "open-menu") {
    assert.deepEqual(shiftF10.command.menu, {
      path: "src/index.ts",
      kind: "file",
      source: "keyboard",
      x: null,
      y: null,
    });
  }
  assert.equal(shiftF10.navigation.contextMenu?.path, "src/index.ts");

  const contextKey = reduceTreeKey(selectTreeRow(createTreeNavigation(), "docs"), rows, { key: "ContextMenu" });
  assert.equal(contextKey.command.type, "open-menu");
  if (contextKey.command.type === "open-menu") {
    assert.equal(contextKey.command.menu.kind, "dir");
    assert.equal(contextKey.command.menu.source, "context-key");
  }

  const pointer = openTreeContextMenu(
    selectTreeRow(createTreeNavigation(), "readme.md"),
    rows,
    "src/nested",
    "pointer",
    { x: 32, y: 48 },
  );
  assert.equal(pointer.selectedPath, "src/nested", "right click selects the target row");
  assert.deepEqual(pointer.contextMenu, {
    path: "src/nested",
    kind: "dir",
    source: "pointer",
    x: 32,
    y: 48,
  });

  assert.equal(closeTreeContextMenu(pointer).contextMenu, null);
  assert.equal(closeTreeContextMenu(createTreeNavigation()).contextMenu, null);

  const withMenu = reduceTreeKey(pointer, rows, { key: "Escape" });
  assert.equal(withMenu.handled, true);
  assert.deepEqual(withMenu.command, { type: "close-menu" });
  assert.equal(withMenu.navigation.contextMenu, null);
  assert.equal(withMenu.navigation.selectedPath, "src/nested");

  const withoutMenu = reduceTreeKey(createTreeNavigation(), rows, { key: "Escape" });
  assert.equal(withoutMenu.handled, false, "escape bubbles to App or modal handlers when no tree menu is open");
  assert.deepEqual(withoutMenu.command, { type: "none" });

  const noSelection = reduceTreeKey(createTreeNavigation(), rows, { key: "F10", shiftKey: true });
  assert.equal(noSelection.handled, false);

  const withCtrl = reduceTreeKey(selected, rows, { key: "ArrowDown", ctrlKey: true });
  assert.equal(withCtrl.handled, false, "modified keys stay with the browser");

  const missingTarget = openTreeContextMenu(pointer, rows, "missing.txt", "pointer");
  assert.equal(missingTarget, pointer, "unknown paths keep navigation unchanged");
});

test("reconciliation preserves valid selection and clears stale rows after updates", () => {
  const rows = buildVisibleRows(buildSampleState());
  const nav = openTreeContextMenu(
    selectTreeRow(createTreeNavigation(), "src/index.ts"),
    rows,
    "src/index.ts",
    "pointer",
    { x: 1, y: 2 },
  );
  assert.equal(reconcileTreeNavigation(nav, rows), nav, "valid selection and menu stay identical");

  let state = buildSampleState();
  const ctx = requestContext(state)!;
  state = acceptDirResponse(state, ctx, "src", {
    entries: [dirEntry("src/nested"), fileEntry("src/other.ts")],
    total: 2,
    truncated: false,
  });
  const updatedRows = buildVisibleRows(state);
  assert.ok(updatedRows.some(row => row.path === "src/other.ts"));
  assert.equal(updatedRows.some(row => row.path === "src/index.ts"), false);
  assert.equal(reconcileTreeNavigation(nav, updatedRows).selectedPath, null);
  assert.equal(reconcileTreeNavigation(nav, updatedRows).contextMenu, null);
});

test("tree view wires virtual windowing, keyboard hooks, flash animation and menu seam", () => {
  const treeSource = readUI("features/fs-tree-browser/FsTreeView.tsx");
  const cssSource = readUI("app/styles/index.css");
  const bundledJs = readFileSync(join(bundledDir, "app.js"), "utf8");
  const bundledCss = readFileSync(join(bundledDir, "styles.css"), "utf8");

  assert.match(treeSource, /buildVisibleRows/);
  assert.match(treeSource, /buildFsRows/);
  assert.match(treeSource, /virtualTreeSlice/);
  assert.match(treeSource, /visibleWindowRows/);
  assert.match(treeSource, /revealTreeRow/);
  assert.match(treeSource, /reduceTreeKey/);
  assert.match(treeSource, /openTreeContextMenu/);
  assert.match(treeSource, /onContextMenuRequest/);
  assert.match(treeSource, /onContextMenu=/);
  assert.match(treeSource, /onKeyDown=/);
  assert.match(treeSource, /tabIndex=\{0\}/);
  assert.match(treeSource, /role="tree"/);
  assert.match(treeSource, /role="menu"/);
  assert.match(treeSource, /fs-row-flash/);
  assert.match(treeSource, /aria-expanded/);
  assert.match(treeSource, /已截断|notice/);
  assert.match(cssSource, /@keyframes\s+fsRowFlash/);
  assert.match(cssSource, /\.fs-row-flash/);
  assert.ok(cssSource.split("\n").length <= 400, "handwritten stylesheet stays within 400 lines");
  assert.match(bundledCss, /@keyframes fsRowFlash/);
  assert.ok(bundledCss.includes(".fs-row-flash"));
  for (const marker of ["fs-row-flash", "ArrowDown", "ArrowLeft", "ContextMenu", "工作区文件树", "preview-file"]) {
    assert.ok(bundledJs.includes(marker), `bundled app.js missing ${marker}`);
  }
});
