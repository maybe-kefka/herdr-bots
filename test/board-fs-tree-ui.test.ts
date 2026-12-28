import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  acceptDirNotModified, acceptDirResponse, acceptPreviewResponse, beginDirLoad, beginPreviewLoad, buildFsRows,
  closePreview, collapseDir, createFsBrowserState, dirNotice, expandDir, expandedPaths, failDirLoad,
  failPreviewLoad, isExpanded, requestContext, restoreExpandedPaths, selectFile, switchHome, toggleDir,
  type FsDirState,
} from "../dist/board-ui/features/fs-tree-browser/model.js";
import { compareFsEntries, naturalCompare } from "../dist/board/shared/fs-tree.js";

const boardUi = join(PACKAGE_ROOT, "src", "board-ui");
const readUI = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");
const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const readBundledJs = () => readFileSync(join(bundledDir, "app.js"), "utf8");

const dirEntry = (path: string, extra: Partial<Record<string, unknown>> = {}) => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "dir" as const,
  symlink: false,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
});

const fileEntry = (path: string, extra: Partial<Record<string, unknown>> = {}) => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "file" as const,
  symlink: false,
  size: 4,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
});

const readyDir = (entries: ReturnType<typeof dirEntry | typeof fileEntry>[], total = entries.length, truncated = false): FsDirState => ({
  status: "ready",
  entries,
  total,
  truncated,
  error: null,
});

test("shared fs tree helpers order directories first and names naturally", () => {
  assert.ok(naturalCompare("dir2", "dir10") < 0);
  assert.ok(naturalCompare("alpha.txt", "beta.txt") < 0);
  assert.equal(naturalCompare("same", "same"), 0);
  const entries = [
    fileEntry("b.txt"),
    dirEntry("dir10"),
    dirEntry("dir2"),
    fileEntry("a.txt"),
  ];
  entries.sort(compareFsEntries);
  assert.deepEqual(entries.map(entry => entry.path), ["dir2", "dir10", "a.txt", "b.txt"]);
});

test("fs browser state lazily expands directories and collapses descendants", () => {
  let state = createFsBrowserState("/work/one");
  assert.equal(state.home, "/work/one");
  assert.equal(isExpanded(state, ""), true, "root is always expanded");
  assert.equal(isExpanded(state, "src"), false);
  let ctx = requestContext(state);
  assert.deepEqual(ctx, { home: "/work/one", epoch: state.epoch });

  state = beginDirLoad(state, ctx, "");
  assert.equal(state.dirs[""].status, "loading");
  state = acceptDirResponse(state, ctx, "", {
    entries: [dirEntry("src"), dirEntry("node_modules", { heavy: true, hidden: true }), fileEntry("readme.md")],
    total: 3,
    truncated: false,
  });
  assert.equal(state.dirs[""].status, "ready");
  assert.deepEqual(buildFsRows(state).map(row => [row.kind, row.path, row.depth]), [
    ["entry", "src", 0],
    ["entry", "node_modules", 0],
    ["entry", "readme.md", 0],
  ]);
  assert.equal(state.dirs["src"], undefined, "child directories are not fetched until expanded");

  state = toggleDir(state, "src");
  assert.equal(isExpanded(state, "src"), true);
  ctx = requestContext(state);
  state = beginDirLoad(state, ctx, "src");
  state = acceptDirResponse(state, ctx, "src", {
    entries: [dirEntry("src/nested"), fileEntry("src/index.ts")],
    total: 2,
    truncated: false,
  });
  state = expandDir(state, "src/nested");
  ctx = requestContext(state);
  state = acceptDirResponse(state, ctx, "src/nested", {
    entries: [fileEntry("src/nested/deep.ts")],
    total: 1,
    truncated: false,
  });
  assert.deepEqual(buildFsRows(state).map(row => [row.kind, row.path, row.depth]), [
    ["entry", "src", 0],
    ["entry", "src/nested", 1],
    ["entry", "src/nested/deep.ts", 2],
    ["entry", "src/index.ts", 1],
    ["entry", "node_modules", 0],
    ["entry", "readme.md", 0],
  ]);

  state = collapseDir(state, "src");
  assert.equal(isExpanded(state, "src"), false);
  assert.equal(isExpanded(state, "src/nested"), false, "collapsing a directory drops descendant expansion state");
  assert.deepEqual(buildFsRows(state).map(row => [row.kind, row.path, row.depth]), [
    ["entry", "src", 0],
    ["entry", "node_modules", 0],
    ["entry", "readme.md", 0],
  ]);
  assert.equal(collapseDir(state, ""), state, "root cannot be collapsed");
  const reopened = expandDir(state, "src");
  assert.equal(expandDir(reopened, "src"), reopened, "expanding an already expanded directory is a no-op");
});

test("fs browser state surfaces loading, empty, error and truncation notices", () => {
  let state = createFsBrowserState("/work/one");
  const ctx = requestContext(state)!;
  state = acceptDirResponse(state, ctx, "", {
    entries: [dirEntry("docs"), dirEntry("many")],
    total: 2,
    truncated: false,
  });
  state = expandDir(state, "docs");
  assert.equal(dirNotice(state.dirs["docs"])?.text, "加载中…");
  assert.equal(dirNotice(undefined)?.text, "加载中…");
  assert.deepEqual(buildFsRows(state).map(row => [row.kind, row.path, row.depth]), [
    ["entry", "docs", 0],
    ["notice", "docs", 1],
    ["entry", "many", 0],
  ]);

  state = failDirLoad(state, ctx, "docs", "HTTP 403");
  assert.equal(state.dirs["docs"].status, "error");
  assert.equal(state.dirs["docs"].error, "HTTP 403");
  assert.equal(dirNotice(state.dirs["docs"])?.tone, "error");
  assert.match(dirNotice(state.dirs["docs"])?.text ?? "", /加载失败.*HTTP 403/);
  const errorNotice = buildFsRows(state).find(row => row.kind === "notice" && row.path === "docs");
  assert.deepEqual(errorNotice, {
    kind: "notice", depth: 1, path: "docs", notice: "加载失败：HTTP 403", tone: "error",
  });

  state = beginDirLoad(state, ctx, "docs");
  assert.equal(state.dirs["docs"].status, "loading");
  assert.equal(state.dirs["docs"].error, null, "retry clears the previous error");
  state = acceptDirResponse(state, ctx, "docs", { entries: [], total: 0, truncated: false });
  assert.equal(dirNotice(state.dirs["docs"])?.text, "空目录");
  assert.ok(buildFsRows(state).some(row => row.kind === "notice" && row.path === "docs" && row.notice === "空目录"));

  state = expandDir(state, "many");
  state = acceptDirResponse(state, ctx, "many", {
    entries: [fileEntry("many/a.txt"), fileEntry("many/b.txt")],
    total: 12,
    truncated: true,
  });
  assert.equal(dirNotice(state.dirs["many"])?.tone, "warn");
  const notice = dirNotice(state.dirs["many"]);
  assert.match(notice?.text ?? "", /已截断/);
  assert.match(notice?.text ?? "", /2/);
  assert.match(notice?.text ?? "", /12/);
  assert.deepEqual(
    buildFsRows(state).filter(row => row.path === "many" || row.path.startsWith("many/")).map(row => [row.kind, row.path, row.depth]),
    [
      ["entry", "many", 0],
      ["entry", "many/a.txt", 1],
      ["entry", "many/b.txt", 1],
      ["notice", "many", 1],
    ],
  );

  state = beginDirLoad(state, ctx, "many");
  assert.equal(dirNotice(state.dirs["many"])?.text, "刷新中…", "refreshing keeps entries visible");
  assert.ok(buildFsRows(state).some(row => row.kind === "entry" && row.path === "many/a.txt"));

  state = acceptDirResponse(state, ctx, "many", {
    entries: [fileEntry("many/a.txt")],
    total: 1,
    truncated: false,
  }, { etag: '"etag-1"', loadedAt: 100 });
  assert.equal(state.dirs["many"].etag, '"etag-1"');
  assert.equal(state.dirs["many"].loadedAt, 100);
  state = beginDirLoad(state, ctx, "many");
  state = acceptDirNotModified(state, ctx, "many", '"etag-1"', 200);
  assert.equal(state.dirs["many"].status, "ready");
  assert.equal(state.dirs["many"].entries.length, 1, "304 keeps cached entries");
  assert.equal(state.dirs["many"].etag, '"etag-1"');
  assert.equal(state.dirs["many"].loadedAt, 200);

  state = restoreExpandedPaths(state, ["many", "docs", "", "bad\0path"]);
  assert.deepEqual(expandedPaths(state), ["docs", "many"]);
});

test("fs browser preview state handles loading, errors and close", () => {
  let state = createFsBrowserState("/work/one");
  const ctx = requestContext(state);
  const rowsBefore = buildFsRows(state);
  state = selectFile(state, "src/index.ts");
  assert.deepEqual(state.preview, { path: "src/index.ts", status: "loading", data: null, error: null });
  assert.deepEqual(buildFsRows(state), rowsBefore, "selecting a file does not alter directory rows");

  state = failPreviewLoad(state, ctx, "src/index.ts", "Text preview limit exceeded: 2 MiB");
  assert.equal(state.preview?.status, "error");
  assert.match(state.preview?.error ?? "", /limit exceeded/);

  state = beginPreviewLoad(state, ctx, "src/index.ts");
  state = acceptPreviewResponse(state, ctx, "src/index.ts", {
    home: "/work/one",
    path: "src/index.ts",
    kind: "text",
    mime: "text/plain; charset=utf-8",
    size: 4,
    content: "code",
  });
  assert.equal(state.preview?.status, "ready");
  assert.equal(state.preview?.data?.content, "code");

  state = selectFile(state, "pixel.png");
  state = acceptPreviewResponse(state, ctx, "pixel.png", {
    home: "/work/one",
    path: "pixel.png",
    kind: "image",
    mime: "image/png",
    size: 12,
    rawUrl: "/api/fs/file?home=%2Fwork%2Fone&path=pixel.png&raw=1",
  });
  assert.equal(state.preview?.data?.rawUrl?.includes("raw=1"), true);
  assert.equal(closePreview(state).preview, null);
});

test("fs browser state ignores stale responses after workspace switches", () => {
  let state = createFsBrowserState("/work/one");
  const oldCtx = requestContext(state);
  state = beginDirLoad(state, oldCtx, "");
  state = selectFile(state, "readme.md");

  state = switchHome(state, "/work/two");
  assert.equal(state.home, "/work/two");
  assert.equal(state.epoch, oldCtx.epoch + 1);
  assert.equal(isExpanded(state, ""), true);
  assert.equal(isExpanded(state, "src"), false);
  assert.deepEqual(state.dirs, {});
  assert.equal(state.preview, null);
  assert.equal(requestContext(state)?.home, "/work/two");

  const afterSwitch = state;
  assert.equal(acceptDirResponse(state, oldCtx, "", {
    entries: [fileEntry("stale.txt")], total: 1, truncated: false,
  }), afterSwitch, "old workspace tree responses must not apply");
  assert.equal(failDirLoad(state, oldCtx, "", "late error"), afterSwitch);
  assert.equal(acceptPreviewResponse(state, oldCtx, "readme.md", {
    home: "/work/one", path: "readme.md", kind: "text", mime: "text/plain", size: 1, content: "stale",
  }), afterSwitch, "old workspace preview responses must not apply");

  const freshCtx = requestContext(state)!;
  state = acceptDirResponse(state, oldCtx, "", {
    entries: [fileEntry("stale.txt")], total: 1, truncated: false,
  });
  assert.equal(state.dirs[""], undefined);

  state = beginDirLoad(state, freshCtx, "");
  const switchedAgain = switchHome(state, "/work/three");
  assert.equal(acceptDirResponse(switchedAgain, freshCtx, "", {
    entries: [fileEntry("from-two.txt")], total: 1, truncated: false,
  }), switchedAgain, "same-workspace older epoch responses are stale too");
});

test("files view wiring keeps App slim and exposes the upcoming endpoints in the bundle", () => {
  const sidebar = readUI("widgets/sidebar/Sidebar.tsx");
  const app = readUI("app/App.tsx");
  const endpoints = readUI("shared/api/endpoints.ts");
  const workspace = readUI("widgets/files-workspace/FilesWorkspace.tsx");
  const preview = readUI("widgets/files-workspace/FsPreviewPane.tsx");
  const tree = readUI("features/fs-tree-browser/FsTreeView.tsx");
  const model = readUI("features/fs-tree-browser/model.ts");

  assert.match(sidebar, /onSelectView\("files"\)/);
  assert.match(sidebar, /<span>文件<\/span>/);
  assert.match(app, /FilesWorkspace/);
  assert.match(app, /view === "files"/);
  assert.match(app, /setView\(next\)/);
  assert.match(endpoints, /\/api\/fs\/tree\?/);
  assert.match(endpoints, /\/api\/fs\/file\?/);
  assert.match(workspace, /effectiveHom|全部工作区/);
  assert.match(tree, /onToggleDir/);
  assert.match(tree, /buildFsRows/);
  assert.match(tree, /heavy/);
  assert.match(tree, /symlink/);
  assert.match(tree, /已截断|notice/);
  assert.match(model, /已截断/);
  assert.match(model, /etag/);
  assert.match(endpoints, /If-None-Match/);
  assert.match(endpoints, /status: 304|status === 304/);
  assert.match(preview, /MarkdownView/);
  assert.match(preview, /ImageLightbox/);
  assert.match(preview, /rawUrl/);

  const appLines = app.split("\n").length;
  assert.ok(appLines <= 500, `App.tsx has ${appLines} lines; keep under 500`);

  const js = readBundledJs();
  for (const marker of [
    "/api/fs/tree", "/api/fs/file", "文件", "工作区文件", "加载中…", "加载失败",
    "空目录", "已截断", "重目录", "选择左侧文件", "放大预览", "rawUrl",
  ]) {
    assert.ok(js.includes(marker), `bundled app.js missing ${marker}`);
  }
});
