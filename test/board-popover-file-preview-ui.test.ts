import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  DEFAULT_LIFECYCLE, mergeLifecycle, shutdownEmptyState, type BoardSession,
} from "../dist/board-ui/shared/lib/lifecycle.js";
import {
  canOpenSessionDrawer, describeSession, planSessionJump, sessionBotLabel, type SessionTerminalLike,
} from "../dist/board-ui/shared/lib/sessions.js";
import { formatFileBytes, previewFileKindForPath } from "../dist/board-ui/shared/lib/file.js";
import { filterVisibleTerminals } from "../dist/board-ui/entities/terminal/model.js";

const boardUi = join(PACKAGE_ROOT, "src", "board-ui");
const readUI = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");
const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const readBundledJs = () => readFileSync(join(bundledDir, "app.js"), "utf8");
const readBundledCss = () => readFileSync(join(bundledDir, "styles.css"), "utf8");

function terminal(overrides: Partial<SessionTerminalLike> = {}): SessionTerminalLike {
  return {
    address: "t-1",
    name: "worker",
    state: "live",
    group: "working",
    workspace: "/work/home",
    workspaceMatch: true,
    ...overrides,
  };
}

test("web lifecycle merges sanitized session leases and exposes empty-state countdown text", () => {
  assert.deepEqual(DEFAULT_LIFECYCLE.sessions, []);
  const sessions = [
    { sessionId: "s1", hcTerminal: null, bot: "helper", home: "/work/home", acquiredAt: "2026-01-01T00:00:00.000Z", pid: 9 },
    { sessionId: "s2", hcTerminal: "t-1", bot: null, home: "/work/other", acquiredAt: "2026-01-01T00:00:01.000Z" },
    { sessionId: 42, home: "/bad" },
  ];
  const merged = mergeLifecycle(DEFAULT_LIFECYCLE, {
    activeSessions: 2,
    sessions,
    autoShutdown: true,
    idleGraceMs: 30000,
    shutdownAt: null,
  });
  assert.equal(merged.sessions.length, 2);
  assert.deepEqual(merged.sessions[0], {
    sessionId: "s1", hcTerminal: null, bot: "helper", home: "/work/home", acquiredAt: "2026-01-01T00:00:00.000Z",
  });
  assert.equal("pid" in merged.sessions[0], false);
  assert.deepEqual(merged.sessions[1], {
    sessionId: "s2", hcTerminal: "t-1", bot: null, home: "/work/other", acquiredAt: "2026-01-01T00:00:01.000Z",
  });

  const nested = mergeLifecycle(merged, {
    lifecycle: { activeSessions: 1, sessions: [sessions[1]], autoShutdown: false },
  });
  assert.equal(nested.sessions.length, 1);
  assert.equal(nested.sessions[0].sessionId, "s2");
  assert.equal(nested.autoShutdown, false);
  const partial = mergeLifecycle(nested, { activeSessions: 0 });
  assert.equal(partial.sessions.length, 1, "missing sessions keeps the previous snapshot list");

  assert.equal(
    shutdownEmptyState({ autoShutdown: false, idleGraceMs: 30000, shutdownAt: null }, 0).text,
    "当前没有活跃连接（常驻模式）",
  );
  assert.match(
    shutdownEmptyState({ autoShutdown: true, idleGraceMs: 30000, shutdownAt: null }, 0).text,
    /自动托管模式，空闲 30s 后关闭/,
  );
  const countdown = shutdownEmptyState(
    { autoShutdown: true, idleGraceMs: 30000, shutdownAt: "2026-01-01T00:00:30.000Z" },
    Date.parse("2026-01-01T00:00:05.000Z"),
  );
  assert.equal(countdown.countingDown, true);
  assert.equal(countdown.remainingSec, 25);
  assert.match(countdown.text, /25s 内自动关闭/);
  assert.match(
    shutdownEmptyState({
      autoShutdown: true, idleGraceMs: 30000, shutdownAt: null,
      activeWork: { deliveringAsks: 1, activeTasks: 2 },
    }, 0).text,
    /1 个投递中 Ask 与 2 个进行中 Task，看板保持运行/,
  );
});

test("session display labels, online status and jump filter planning stay deterministic", () => {
  const sessions: BoardSession[] = [
    { sessionId: "local", hcTerminal: null, bot: null, home: "/work/board-popover", acquiredAt: "2026-01-01T00:00:00.000Z" },
    { sessionId: "live", hcTerminal: "t-1", bot: "helper", home: "/work/board-popover", acquiredAt: "2026-01-01T00:00:01.000Z" },
    { sessionId: "gone", hcTerminal: "t-gone", bot: "gone", home: "/work/elsewhere", acquiredAt: "2026-01-01T00:00:02.000Z" },
  ];
  assert.equal(sessionBotLabel(sessions[0]), "默认 Bot");
  assert.equal(sessionBotLabel({ bot: "  helper  " }), "helper");

  const local = describeSession(sessions[0], [terminal()]);
  assert.deepEqual(local, {
    bot: "默认 Bot", workspace: "board-popover", terminal: null, status: "local", statusLabel: "本机进程", jumpable: false,
  });
  const live = describeSession(sessions[1], [terminal()]);
  assert.equal(live.status, "live");
  assert.equal(live.statusLabel, "在线");
  assert.equal(live.jumpable, true);
  assert.equal(live.workspace, "board-popover");
  const exited = describeSession(sessions[1], [terminal({ state: "finished", group: "finished" })]);
  assert.equal(exited.status, "exited");
  assert.equal(exited.statusLabel, "已退出");
  assert.equal(exited.jumpable, true);
  const liveGroupFinished = terminal({ state: "live", group: "finished" });
  assert.equal(canOpenSessionDrawer(liveGroupFinished), false);
  const liveButFinished = describeSession(sessions[1], [liveGroupFinished]);
  assert.equal(liveButFinished.status, "exited");
  assert.equal(liveButFinished.statusLabel, "已退出");
  const missing = describeSession(sessions[2], [terminal()]);
  assert.equal(missing.status, "missing");
  assert.match(missing.statusLabel, /未找到/);
  assert.equal(missing.terminal, "t-gone");
  assert.equal(missing.jumpable, true);
  assert.equal(canOpenSessionDrawer(terminal()), true);
  assert.equal(canOpenSessionDrawer(terminal({ state: "finished", group: "finished" })), false);
  assert.equal(canOpenSessionDrawer(terminal({ state: "finished", group: "idle" })), false);

  const externalFinished = terminal({
    address: "t-gone", state: "finished", group: "finished", workspace: null, workspaceMatch: false,
  });
  const jump = planSessionJump(externalFinished, {
    selectedWorkspace: "/work/board-popover", scopeAll: false, finishedExpanded: false,
  });
  assert.deepEqual(jump, {
    selectedWorkspace: "all", scopeAll: true, finishedExpanded: true, clearCollapsed: true,
  });
  const sameWorkspace = planSessionJump(terminal({ workspace: "/work/board-popover" }), {
    selectedWorkspace: "/work/board-popover", scopeAll: false, finishedExpanded: false,
  });
  assert.deepEqual(sameWorkspace, {
    selectedWorkspace: "/work/board-popover", scopeAll: false, finishedExpanded: false, clearCollapsed: true,
  });
  const otherWorkspace = planSessionJump(terminal({ workspace: "/work/other" }), {
    selectedWorkspace: "/work/board-popover", scopeAll: false, finishedExpanded: false,
  });
  assert.equal(otherWorkspace.selectedWorkspace, "/work/other");
  assert.equal(otherWorkspace.scopeAll, false);

  const fullTerminal = {
    address: "t-gone", name: "gone", agent: "pi", cwd: null, state: "finished", status: null, turn: null,
    where: null, parent: null, exitCode: 0, labels: {}, group: "finished" as const,
    workspaceMatch: false, workspace: null, kind: null,
  };
  const hiddenBefore = filterVisibleTerminals(
    [fullTerminal], "/work/board-popover", false,
  );
  assert.equal(hiddenBefore.length, 0, "workspace filter hides external finished terminals before the jump");
  const applied = planSessionJump(fullTerminal, {
    selectedWorkspace: "/work/board-popover", scopeAll: false, finishedExpanded: false,
  });
  const visibleAfter = filterVisibleTerminals([fullTerminal], applied.selectedWorkspace, applied.scopeAll);
  assert.equal(visibleAfter.length, 1, "planned filters make the target terminal visible");
});

test("file preview helpers classify all image extensions and format sizes", () => {
  for (const ext of [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp", ".ico", ".avif", ".PNG", ".JpEg"]) {
    assert.equal(previewFileKindForPath(`/tmp/picture${ext}`), "image", ext);
  }
  for (const path of ["/tmp/readme.md", "/tmp/main.ts", "/tmp/archive.tar.gz.bak", "/tmp/noext"]) {
    assert.equal(previewFileKindForPath(path), "text", path);
  }
  assert.equal(formatFileBytes(512), "512 B");
  assert.equal(formatFileBytes(2048), "2.0 KiB");
  assert.equal(formatFileBytes(3 * 1024 * 1024), "3.0 MiB");
  assert.equal(formatFileBytes(undefined), "-");
});

test("board UI wires the session popover, terminal jump and image preview in source and bundle", () => {
  const sidebarSource = readUI("widgets/sidebar/Sidebar.tsx");
  const popoverSource = readUI("widgets/sidebar/SessionPopover.tsx");
  const appSource = readUI("app/App.tsx");
  const streamSource = readUI("app/providers/useBoardStream.ts");
  const useFilePreviewSource = readUI("app/providers/useFilePreview.ts");
  const filePaneSource = readUI("widgets/inbox-workspace/FileSplitPane.tsx");
  const js = readBundledJs();
  const css = readBundledCss();

  assert.match(sidebarSource, /useState\(false\)/);
  assert.match(sidebarSource, /aria-haspopup="dialog"/);
  assert.match(sidebarSource, /aria-expanded=\{popoverOpen\}/);
  assert.match(sidebarSource, /aria-controls="board-sessions-popover"/);
  assert.match(sidebarSource, /<span class="sr-only" role="status" aria-live="polite">\{badge\.text\}<\/span>/);
  assert.match(sidebarSource, /document\.addEventListener\("pointerdown"/);
  assert.match(sidebarSource, /event\.key !== "Escape"/);
  assert.match(sidebarSource, /const popoverOpenRef = useRef\(false\)/);
  assert.match(sidebarSource, /if \(!popoverOpenRef\.current\) return;/);
  assert.match(sidebarSource, /if \(!popoverOpenRef\.current \|\| event\.key !== "Escape"\) return;/);
  assert.match(sidebarSource, /document\.addEventListener\("pointerdown", onPointerDown\);[\s\S]{0,400}\}, \[\]\);/);
  assert.equal(/document\.addEventListener\("pointerdown", onPointerDown\);[\s\S]{0,500}\}, \[popoverOpen\]\)/.test(sidebarSource), false, "dismiss listeners must be mounted once, not attached after open renders");
  assert.match(sidebarSource, /<SessionPopover/);

  assert.match(popoverSource, /role="dialog"/);
  assert.match(popoverSource, /aria-label="活跃连接"/);
  assert.match(popoverSource, /shutdownEmptyState\(lifecycle, clockNow\)/);
  assert.match(popoverSource, /describeSession\(session, terminals\)/);
  assert.match(popoverSource, /display\.jumpable && display\.terminal/);
  assert.match(popoverSource, /onClose\(\);\s*onOpenSessionTerminal\(display\.terminal!\);/);
  assert.match(popoverSource, /本机进程/);
  assert.match(popoverSource, /不可跳转/);
  assert.equal(/aria-disabled="true"/.test(popoverSource), false, "static rows must not misuse aria-disabled on generic divs");

  assert.match(appSource, /const openSessionTerminal = \(hcTerminal: string\) =>/);
  assert.match(appSource, /findSessionTerminal\(hcTerminal, terminals\)/);
  assert.match(appSource, /planSessionJump\(terminal, \{ selectedWorkspace, scopeAll, finishedExpanded \}\)/);
  assert.match(appSource, /setView\("terminals"\)/);
  assert.match(appSource, /setKanbanMode\("tree"\)/);
  assert.match(appSource, /setSelectedTerminalId\(terminal\.address\)/);
  assert.match(appSource, /canOpenSessionDrawer\(terminal\)/);
  assert.match(appSource, /if \(!canOpenSessionDrawer\(terminal\)\) \{[\s\S]{0,200}showToast\([^\n]*已退出或不在当前列表中[\s\S]{0,80}return;/);
  assert.match(appSource, /onOpenSessionTerminal=\{openSessionTerminal\}/);
  assert.match(streamSource, /mergeLifecycle\(prev, data\)/);

  assert.match(useFilePreviewSource, /data\.kind/);
  assert.match(useFilePreviewSource, /data\.rawUrl/);
  assert.match(useFilePreviewSource, /prev\.key === key/);
  assert.match(useFilePreviewSource, /const active = splitFileRef\.current\?\.key === key;/);
  assert.match(useFilePreviewSource, /if \(active\) onError\(message\);/);

  assert.match(filePaneSource, /<MarkdownView source=\{file\.content\}/);
  assert.match(filePaneSource, /file\.kind === "image" && imageSource/);
  assert.match(filePaneSource, /<img[\s\S]{0,260}max-h-full max-w-full cursor-zoom-in object-contain/);
  assert.match(filePaneSource, /naturalWidth/);
  assert.match(filePaneSource, /naturalHeight/);
  assert.match(filePaneSource, /formatFileBytes\(file\.size\)/);
  assert.match(filePaneSource, /onError=\{/);
  assert.match(filePaneSource, /图片加载失败/);
  assert.match(filePaneSource, /<ImageLightbox/);
  assert.match(filePaneSource, /放大预览/);

  for (const marker of [
    "活跃连接", "本机进程", "不可跳转", "默认 Bot", "在线", "已退出", "未找到",
    "当前没有活跃连接", "放大预览", "尺寸加载中", "rawUrl", "naturalWidth", "max-h-full",
  ]) {
    const escaped = /[^\x00-\x7f]/.test(marker)
      ? [...marker].map(ch => (ch.codePointAt(0)! > 0x7f ? `\\u${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` : ch)).join("")
      : marker;
    assert.ok(js.includes(marker) || js.includes(escaped), `bundled app.js missing ${marker}`);
  }
  for (const marker of [".cursor-zoom-in", ".max-h-full", ".max-w-full", ".object-contain", ".w-\\[320px\\]", ".sr-only"]) {
    assert.ok(css.includes(marker), `styles.css missing ${marker}`);
  }
});
