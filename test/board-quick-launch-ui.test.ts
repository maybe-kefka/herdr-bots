import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  applyLaunchError, applyPreviewError, applyPreviewSuccess, beginLaunch, beginPreview, buildLaunchRequestBody,
  cancelStaleLaunch, createQuickLaunchState, currentRequestKey, declaredTargets, editQuickLaunch, isLaunchCurrent,
  isPreviewCurrent, launchRequestKey, planQuickLaunchCompletion, selectLaunchTerminal, selectQuickLaunchTarget,
  setQuickLaunchKind, targetModeBadge, toggleQuickLaunchAdvanced, toggleQuickLaunchPicker,
  type QuickLaunchPrompt,
} from "../dist/board-ui/features/quick-launch/model.js";
import type { LaunchPreviewResponse, QuickLaunchResponse } from "../dist/board-ui/shared/api/endpoints.js";
import type { WorkspaceCatalogPayload } from "../dist/board-ui/entities/workspace-catalog/types.js";
import { joinWorkspacePath, relativeToWorkspace } from "../dist/board-ui/shared/lib/path.js";
import { fetchTasks, requestLaunchPreview, requestQuickLaunch } from "../dist/board-ui/shared/api/endpoints.js";

const UI_ROOT = join(PACKAGE_ROOT, "src", "board-ui");
const BUNDLED_DIR = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const readUi = (path: string) => readFileSync(join(UI_ROOT, path), "utf8");
const readBundled = (name: string) => readFileSync(join(BUNDLED_DIR, name), "utf8");
const normalizeUnicode = (text: string) => text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

function payload(overrides: Partial<WorkspaceCatalogPayload> = {}): WorkspaceCatalogPayload {
  return {
    home: "/ws/alpha",
    bots: [
      { name: "alpha", description: "Alpha reader", mode: "ro", source: "shared", spawn: "forbidden" },
      { name: "beta", description: "Beta writer", mode: "rw", source: "local", spawn: "allowed" },
    ],
    teams: [{
      name: "crew",
      description: "Crew team",
      leader: "lead",
      roles: [
        { name: "lead", bot: "alpha", mode: "ro", spawn: ["worker"] },
        { name: "worker", bot: "beta", mode: "rw", spawn: [] },
      ],
    }],
    launches: ["nightly"],
    worktrees: ["/ws/alpha", "/ws/alpha/.worktrees/feature-a"],
    ...overrides,
  };
}

function preview(overrides: Partial<LaunchPreviewResponse> = {}): LaunchPreviewResponse {
  return {
    ok: true,
    kind: "bot",
    bot: "beta",
    team: null,
    role: null,
    cli: "pi",
    provider: null,
    model: "model-x",
    thinking: "high",
    mode: "rw",
    trust: "always",
    cwd: "/ws/alpha",
    launchPreset: "nightly",
    matchedBy: "name",
    name: "auto-beta",
    scope: null,
    ...overrides,
  };
}

function receipt(overrides: Partial<QuickLaunchResponse> = {}): QuickLaunchResponse {
  return {
    ok: true,
    terminal: "t9911",
    name: "ql-launch",
    mode: "rw",
    cwd: "/ws/alpha",
    launch: { cli: "pi", provider: null, model: "model-x", thinking: null },
    ...overrides,
  };
}

test("quick launch state prefills target and directory entries without mixing bot and team fields", () => {
  const targetPrompt: QuickLaunchPrompt = {
    entry: "target",
    home: "/ws/alpha",
    target: { kind: "bot", bot: "alpha" },
  };
  let state = createQuickLaunchState(targetPrompt);
  assert.equal(state.kind, "bot");
  assert.equal(state.targetName, "alpha");
  assert.equal(state.cwd, "/ws/alpha");
  assert.deepEqual(buildLaunchRequestBody(state), {
    kind: "bot", home: "/ws/alpha", cwd: "/ws/alpha", bot: "alpha",
  });

  state = setQuickLaunchKind(state, "team");
  assert.equal(state.kind, "team");
  assert.equal(state.targetName, "", "switching kind clears the previous target name");
  assert.equal(buildLaunchRequestBody(state), null, "team drafts require a team target");
  state = editQuickLaunch(state, { targetName: "crew" });
  const body = buildLaunchRequestBody(state);
  assert.deepEqual(body, { kind: "team", home: "/ws/alpha", cwd: "/ws/alpha", team: "crew" });
  assert.equal(body && "bot" in body, false, "team requests never carry a bot field");
  assert.equal(setQuickLaunchKind(state, "team"), state, "re-selecting the current kind is a no-op");

  const directoryPrompt: QuickLaunchPrompt = {
    entry: "directory",
    home: "/ws/alpha",
    cwd: "/ws/alpha/.worktrees/feature-a",
    initialKind: "team",
  };
  const fromDirectory = createQuickLaunchState(directoryPrompt);
  assert.equal(fromDirectory.kind, "team");
  assert.equal(fromDirectory.targetName, "");
  assert.equal(fromDirectory.cwd, "/ws/alpha/.worktrees/feature-a");

  state = selectQuickLaunchTarget(fromDirectory, { kind: "bot", bot: "beta" });
  assert.equal(state.kind, "bot");
  assert.equal(state.targetName, "beta");
  const viaSelect = buildLaunchRequestBody(state)!;
  assert.equal("team" in viaSelect, false);
});

test("quick launch request body keeps only declared optional fields and trims values", () => {
  let state = createQuickLaunchState({ entry: "target", home: "/ws/alpha", target: { kind: "team", team: "crew" } });
  state = editQuickLaunch(state, {
    cwd: " /ws/alpha/.worktrees/feature-a ",
    mode: "ro",
    launch: " nightly ",
    task: "  check receipt  ",
    taskId: " task-demo ",
    scope: " receipt ",
    name: " ql-launch ",
  });
  assert.deepEqual(buildLaunchRequestBody(state), {
    kind: "team",
    home: "/ws/alpha",
    cwd: "/ws/alpha/.worktrees/feature-a",
    team: "crew",
    mode: "ro",
    launch: "nightly",
    task: "check receipt",
    taskId: "task-demo",
    scope: "receipt",
    name: "ql-launch",
  });
  assert.equal(launchRequestKey(buildLaunchRequestBody(state)!), currentRequestKey(state));
  assert.equal(launchRequestKey(buildLaunchRequestBody(state)!), launchRequestKey(buildLaunchRequestBody(state)!));
  state = editQuickLaunch(state, { task: "   " });
  assert.equal("task" in buildLaunchRequestBody(state)!, false, "blank optional values are omitted");

  state = toggleQuickLaunchAdvanced(state);
  assert.equal(state.advancedOpen, true);
  state = toggleQuickLaunchPicker(state);
  assert.equal(state.pickerOpen, true);
  assert.ok(targetModeBadge(payload(), "team", "crew") === "ro");
  assert.ok(targetModeBadge(payload(), "bot", "beta") === "rw");
  assert.deepEqual(declaredTargets(payload(), "bot").map(entry => entry.name), ["alpha", "beta"]);
  assert.deepEqual(declaredTargets(payload(), "team").map(entry => entry.name), ["crew"]);
});

test("quick launch preview and launch isolate stale responses, failures and retries", () => {
  let state = createQuickLaunchState({ entry: "target", home: "/ws/alpha", target: { kind: "bot", bot: "beta" } });
  const body = buildLaunchRequestBody(state)!;
  const key = launchRequestKey(body);

  state = beginPreview(state, 1, key);
  assert.equal(state.preview.status, "loading");
  assert.equal(isPreviewCurrent(state, 1, key), true);
  assert.equal(applyPreviewSuccess(state, 2, key, preview()), state, "stale request ids must not apply");
  state = applyPreviewSuccess(state, 1, key, preview());
  assert.equal(state.preview.status, "ready");
  assert.equal(state.preview.summary?.model, "model-x");

  state = editQuickLaunch(state, { cwd: "/ws/alpha/.worktrees/feature-a" });
  assert.equal(state.preview.status, "idle", "form edits invalidate the current preview");
  assert.equal(state.preview.summary, null);
  const movedKey = currentRequestKey(state)!;
  assert.notEqual(movedKey, key);

  state = beginPreview(state, 3, movedKey);
  assert.equal(isPreviewCurrent(state, 1, key), false);
  assert.equal(applyPreviewSuccess(state, 1, key, preview({ cwd: "/ws/alpha" })), state, "old key responses are ignored");
  state = applyPreviewError(state, 3, movedKey, "workspace not registered");
  assert.equal(state.preview.status, "error");
  assert.equal(state.preview.error, "workspace not registered");
  state = beginPreview(state, 4, movedKey);
  assert.equal(state.preview.status, "loading");
  state = applyPreviewSuccess(state, 4, movedKey, preview({ cwd: "/ws/alpha/.worktrees/feature-a" }));
  assert.equal(state.preview.status, "ready");
  assert.equal(state.preview.summary?.cwd, "/ws/alpha/.worktrees/feature-a");

  state = beginLaunch(state, 1, movedKey);
  assert.equal(state.launchState.status, "launching");
  assert.equal(isLaunchCurrent(state, 1, movedKey), true);
  assert.equal(isLaunchCurrent(state, 2, movedKey), false);
  state = applyLaunchError(state, 1, movedKey, "launch command failed (exit 1)");
  assert.equal(state.launchState.status, "error");
  assert.equal(state.launchState.error, "launch command failed (exit 1)");
  const retried = beginLaunch(state, 2, movedKey);
  assert.equal(retried.launchState.status, "launching");
  assert.equal(retried.launchState.error, null);

  // Editing while a launch is pending makes the old response stale and clears the error on next edit.
  const edited = editQuickLaunch(retried, { name: "ql-other" });
  assert.equal(isLaunchCurrent(edited, 2, movedKey), false);
  assert.equal(applyLaunchError(edited, 2, movedKey, "late failure"), edited);
  const cancelled = cancelStaleLaunch(edited, 2);
  assert.equal(cancelled.launchState.status, "idle");
  assert.equal(cancelStaleLaunch(cancelled, 2), cancelled);
  assert.equal(applyLaunchError(state, 2, movedKey, "late failure"), state);
});

test("drawer completion connects only the returned target terminal, never a watcher", () => {
  const terminals = [
    { address: "t9911", name: "ql-launch" },
    { address: "t9912", name: "ql-launch-watcher" },
    { address: "t9900", name: "other" },
  ];
  assert.equal(selectLaunchTerminal(terminals, receipt()), "t9911");
  assert.equal(selectLaunchTerminal(terminals, receipt({ watcher: "t9912" })), "t9911");
  assert.equal(selectLaunchTerminal(terminals, receipt({ terminal: "t9912", watcher: "t9912" })), null);
  assert.equal(selectLaunchTerminal(terminals, receipt({ terminal: "t-missing", watcher: "t9912" })), null);
  assert.deepEqual(planQuickLaunchCompletion(terminals, receipt({ team: "crew", watcher: "t9912" })), {
    kind: "open", terminal: "t9911", name: "ql-launch", team: "crew",
  });
  const missing = planQuickLaunchCompletion([terminals[0]], receipt({ terminal: "t-missing" }));
  assert.equal(missing.kind, "missing");
  assert.match(missing.kind === "missing" ? missing.message : "", /t-missing/);
});

test("workspace path helpers map picker relative paths for POSIX and Windows roots", () => {
  assert.equal(joinWorkspacePath("/ws/alpha", ""), "/ws/alpha");
  assert.equal(joinWorkspacePath("/ws/alpha/", "src/lib"), "/ws/alpha/src/lib");
  assert.equal(relativeToWorkspace("/ws/alpha", "/ws/alpha"), "");
  assert.equal(relativeToWorkspace("/ws/alpha", "/ws/alpha/src/lib"), "src/lib");
  assert.equal(relativeToWorkspace("/ws/alpha", "/ws/alpha-two/src"), null);
  assert.equal(joinWorkspacePath("C:\\ws\\alpha", "src/lib"), "C:\\ws\\alpha\\src\\lib");
  assert.equal(relativeToWorkspace("C:\\ws\\alpha", "C:\\ws\\alpha\\src"), "src");
});

test("quick launch endpoints post strict JSON bodies and propagate API errors", async () => {
  const original = globalThis.fetch;
  const calls: Array<{ input: string; init: RequestInit | undefined }> = [];
  let response = { status: 200, body: preview() };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ input: String(input), init });
    return new Response(JSON.stringify(response.body), {
      status: response.status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const body = { kind: "bot" as const, home: "/ws", cwd: "/ws", bot: "alpha" };
    const controller = new AbortController();
    const summary = await requestLaunchPreview(body, controller.signal);
    assert.equal(summary.model, "model-x");
    assert.equal(calls[0].input, "/api/launch/preview");
    assert.equal(calls[0].init?.method, "POST");
    assert.equal(calls[0].init?.body, JSON.stringify(body));
    assert.equal(calls[0].init?.signal, controller.signal);
    assert.equal(calls[0].init?.credentials, "same-origin");

    response = { status: 200, body: receipt({ watcher: "t9912" }) as unknown as LaunchPreviewResponse };
    const launched = await requestQuickLaunch({ kind: "team", home: "/ws", cwd: "/ws", team: "crew" });
    assert.equal(launched.terminal, "t9911");
    assert.equal(calls[1].input, "/api/launch");
    assert.equal(calls[1].init?.method, "POST");
    assert.equal(calls[1].init?.body, JSON.stringify({ kind: "team", home: "/ws", cwd: "/ws", team: "crew" }));

    response = { status: 403, body: { error: "Cannot widen a read-only target to rw" } as unknown as LaunchPreviewResponse };
    await assert.rejects(() => requestLaunchPreview({ ...body, mode: "rw" }), /Cannot widen a read-only target to rw/);
    await assert.rejects(() => requestQuickLaunch({ kind: "bot", home: "/ws", cwd: "/ws", bot: "alpha" }), /Cannot widen a read-only target to rw/);

    response = { status: 200, body: { tasks: [{ id: "task-1", title: "Demo" }] } as unknown as LaunchPreviewResponse };
    const tasks = await fetchTasks();
    assert.equal(tasks.tasks[0]?.id, "task-1");
    const taskCall = calls.find(call => call.input === "/api/tasks");
    assert.ok(taskCall);
    assert.equal(taskCall.init?.method, "GET");
  } finally {
    globalThis.fetch = original;
  }
});

test("quick launch UI wires shared modal, directory launch entries and same-view terminal drawer refresh", () => {
  const modal = `${readUi("features/quick-launch/QuickLaunchModal.tsx")}\n${readUi("features/quick-launch/QuickLaunchSections.tsx")}`;
  const publishModal = readUi("features/publish-task/PublishTaskModal.tsx");
  const form = readUi("features/quick-launch/useQuickLaunchForm.ts");
  const picker = readUi("features/quick-launch/DirectoryPicker.tsx");
  const provider = readUi("app/providers/useQuickLaunch.ts");
  const stream = readUi("app/providers/useBoardStream.ts");
  const files = readUi("widgets/files-workspace/FilesWorkspace.tsx");
  const preview = readUi("widgets/files-workspace/FsPreviewPane.tsx");
  const assets = readUi("widgets/workspace-page/WorkspaceAssetsTab.tsx");
  const app = readUi("app/App.tsx");
  const endpoints = readUi("shared/api/endpoints.ts");

  assert.match(modal, /<div class="min-h-0 flex-1 overflow-y-auto/);
  assert.match(modal, /data-quick-launch-cwd-workspace="true"/);
  assert.match(publishModal, /<div class="min-h-0 flex-1 overflow-y-auto/);

  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /data-quick-launch-modal="true"/);
  assert.match(modal, /KindTabs/);
  assert.match(modal, /"bot", "team"/);
  assert.match(modal, /高级选项/);
  assert.match(modal, /初始任务/);
  assert.match(modal, /Scope/);
  assert.match(modal, /终端名/);
  assert.match(modal, /DirectoryPicker/);
  assert.match(modal, /data-quick-launch-cwd="true"/);
  assert.match(modal, /data-quick-launch-target-grid="true"/);
  assert.match(modal, /data-quick-launch-target=\{/);
  assert.match(modal, /data-quick-launch-task-id="true"/);
  assert.match(modal, /data-quick-launch-advanced-toggle="true"/);
  assert.match(modal, /data-quick-launch-picker-toggle="true"/);
  assert.match(modal, /data-quick-launch-preview="ready"/);
  assert.match(modal, /data-quick-launch-error="true"/);
  assert.match(modal, /启动终端/);
  assert.match(modal, /异步派发/);
  assert.match(modal, /fieldset disabled=\{launching\}/);
  assert.match(modal, /event\.key !== "Escape"/);
  assert.match(modal, /useQuickLaunchForm/);
  assert.equal(/aria-label="选择启动目标"/.test(modal), false, "native target select is removed");
  assert.equal(/>\s*预览\s*</.test(modal), false, "manual preview button is removed");

  assert.match(form, /requestLaunchPreview/);
  assert.match(form, /requestQuickLaunch/);
  assert.match(form, /AbortController/);
  assert.match(form, /abort\(\)/);
  assert.match(form, /setTimeout/);
  assert.match(form, /PREVIEW_DEBOUNCE_MS/);
  assert.match(form, /isLaunchCurrent/);
  assert.match(form, /cancelStaleLaunch/);

  assert.match(endpoints, /\/api\/launch\/preview/);
  assert.match(endpoints, /\/api\/launch"/);
  assert.match(endpoints, /requestLaunchPreview/);
  assert.match(endpoints, /requestQuickLaunch/);
  assert.match(endpoints, /\/api\/tasks/);
  assert.match(endpoints, /fetchTasks/);

  assert.match(picker, /fetchFsTree/);
  assert.match(picker, /data-directory-picker="true"/);
  assert.match(picker, /data-picker-select="true"/);
  assert.match(picker, /上一级/);
  assert.match(picker, /setBrowsePath/);

  assert.match(provider, /planQuickLaunchCompletion/);
  assert.match(provider, /await refreshTerminals\(\)/);
  assert.match(provider, /openDrawer\(completion\.terminal\)/);
  assert.match(provider, /setSession\(null\)/);
  assert.equal(/setView\(|setSelectedWorkspace\(|setKanbanMode\(/.test(provider), false, "launch success must preserve the current view and workspace");
  assert.match(stream, /Promise<TerminalView\[\] \| null>/);
  assert.match(stream, /return data\.terminals \?\? \[\]/);

  assert.equal(/QuickLaunchBar/.test(files), false, "files tab renders no bot chip bar");
  assert.match(files, /<FsPreviewPane/);
  assert.match(files, /onLaunchDirectory=/);
  assert.match(files, /data-fs-tree-refresh="true"/);
  assert.match(preview, /data-fs-preview-launch="true"/);
  assert.match(preview, /data-fs-copy-path="true"/);
  assert.match(preview, /在此目录启动…/);
  assert.match(assets, /onLaunchTarget/);
  assert.match(assets, /data-asset-launch=/);
  assert.match(app, /useQuickLaunch/);
  assert.match(app, /QuickLaunchModal/);
  assert.match(app, /onOpenQuickLaunch=\{quickLaunch\.openQuickLaunch\}/);
  assert.match(app, /openDrawer: setSelectedTerminalId/);
  assert.ok(app.split("\n").length <= 300, "App.tsx must stay clearly under the 500 line budget");

  const js = normalizeUnicode(readBundled("app.js"));
  for (const marker of [
    "/api/launch/preview", "/api/launch", "快捷启动", "高级选项", "逐级选择目录",
    "data-quick-launch-modal", "data-quick-launch-cwd",
    "data-quick-launch-target-grid", "data-quick-launch-target-card",
    "data-quick-launch-task-id", "data-quick-launch-preview", "data-quick-launch-error",
    "data-directory-picker", "data-quick-launch-worktree", "关闭快捷启动弹窗", "启动中…",
    "启动终端", "异步派发", "trust:",
  ]) {
    assert.ok(js.includes(marker), `bundled app.js must contain ${marker}`);
  }
  assert.equal(js.includes("data-quick-launch-bar"), false, "bundled app.js no longer carries the files chip bar");
  const css = readBundled("styles.css");
  for (const marker of [".z-\\[60\\]", ".max-h-\\[88vh\\]"]) {
    assert.ok(css.includes(marker), `bundled styles.css must contain ${marker}`);
  }
});
