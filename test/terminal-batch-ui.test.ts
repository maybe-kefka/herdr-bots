import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import {
  buildBatchCleanSummary,
  isFinishedTerminal,
  isManageableTerminal,
  pruneTerminalSelection,
  runBatchCleanRequest,
  selectAllCurrentTerminals,
  selectAllFinishedTerminals,
  summarizeBatchCleanResult,
} from "@herdr-bots/board-ui/entities/terminal/model";
import type { TerminalView } from "@herdr-bots/board-ui/entities/terminal/types";

function terminal(overrides: Partial<TerminalView> & { address: string }): TerminalView {
  return {
    name: null,
    agent: "pi",
    cwd: "/repo",
    state: "live",
    status: null,
    turn: null,
    where: null,
    parent: null,
    exitCode: null,
    labels: {},
    group: "idle",
    workspaceMatch: true,
    workspace: "/repo",
    kind: null,
    ...overrides,
  };
}

test("manageable terminal predicate excludes remote and board infrastructure terminals", () => {
  assert.equal(isManageableTerminal(terminal({ address: "t1" })), true);
  assert.equal(isManageableTerminal(terminal({ address: "machine/t1" })), false);
  assert.equal(isManageableTerminal(terminal({ address: "t-board", kind: "board" })), false);
  assert.equal(isManageableTerminal(terminal({ address: "t-service", kind: null, labels: { kind: "board" } })), false);
  assert.equal(isManageableTerminal(terminal({ address: "t-local", kind: "board-link" })), true);
  assert.equal(isManageableTerminal(terminal({ address: "t-fin", state: "finished" })), true);
});

test("selection model prunes stale or unmanageable ids and supports finished/current bulk picks", () => {
  const list = [
    terminal({ address: "t-live", name: "live-one", state: "live" }),
    terminal({ address: "t-fin", name: "fin-one", state: "finished", group: "finished" }),
    terminal({ address: "machine/t-remote", name: "remote", state: "live" }),
    terminal({ address: "t-board", name: "board", kind: "board", state: "live" }),
  ];
  assert.equal(isFinishedTerminal(list[0]), false);
  assert.equal(isFinishedTerminal(list[1]), true);
  assert.deepEqual([...pruneTerminalSelection(["t-live", "t-fin", "gone", "machine/t-remote", "t-board"], list)].sort(), ["t-fin", "t-live"]);
  assert.deepEqual([...selectAllFinishedTerminals(list)], ["t-fin"]);
  assert.deepEqual([...selectAllCurrentTerminals(list)].sort(), ["t-fin", "t-live"]);
  assert.deepEqual([...pruneTerminalSelection([], list)], []);
});

test("batch summary counts live and finished selections and lists excluded ids", () => {
  const list = [
    terminal({ address: "t-live", name: "live-one", state: "live", agent: "pi" }),
    terminal({ address: "t-fin", name: "fin-one", state: "finished", group: "finished" }),
    terminal({ address: "t-idle", name: "idle-one", state: "live", group: "idle" }),
  ];
  const summary = buildBatchCleanSummary(list, ["t-fin", "t-live", "t-fin", "missing", "machine/t9"]);
  assert.equal(summary.total, 2);
  assert.equal(summary.liveCount, 1);
  assert.equal(summary.finishedCount, 1);
  assert.deepEqual(summary.items.map(item => item.address), ["t-fin", "t-live"]);
  assert.deepEqual(summary.excludedIds, ["missing", "machine/t9"]);
});

test("batch result summary reports all-success and partial failure details", () => {
  const allSuccess = summarizeBatchCleanResult({
    ok: true,
    total: 2,
    succeeded: 2,
    failed: 0,
    live: 1,
    finished: 1,
    results: [
      { id: "t-fin", address: "t-fin", name: "fin-one", initialState: "finished", operation: "rm", ok: true },
      { id: "t-live", address: "t-live", name: "live-one", initialState: "live", operation: "kill+rm", ok: true },
    ],
  });
  assert.equal(allSuccess.ok, true);
  assert.equal(allSuccess.succeeded, 2);
  assert.equal(allSuccess.failed, 0);
  assert.deepEqual(allSuccess.succeededIds, ["t-fin", "t-live"]);
  assert.deepEqual(allSuccess.failures, []);
  assert.equal(allSuccess.message, "已清理 2 个终端");

  const partial = summarizeBatchCleanResult({
    ok: false,
    total: 3,
    succeeded: 1,
    failed: 2,
    live: 2,
    finished: 1,
    results: [
      { id: "t-ok", address: "t-ok", name: "ok-one", initialState: "finished", operation: "rm", ok: true },
      { id: "t-board", address: "t-board", name: "board", initialState: "live", operation: "none", ok: false, stage: "guard", error: "The board terminal cannot be managed" },
      { id: "t-missing", address: "t-missing", name: null, initialState: "unknown", operation: "none", ok: false, stage: "resolve", error: "Terminal not found" },
    ],
  });
  assert.equal(partial.ok, false);
  assert.equal(partial.message, "已清理 1 个终端，2 个失败");
  assert.deepEqual(partial.succeededIds, ["t-ok"]);
  assert.deepEqual(partial.failedIds, ["t-board", "t-missing"]);
  assert.deepEqual(partial.failures, [
    { id: "t-board", label: "board", reason: "The board terminal cannot be managed", stage: "guard" },
    { id: "t-missing", label: "t-missing", reason: "Terminal not found", stage: "resolve" },
  ]);
});


test("batch clean request helper returns summary on success and error text on overall failure", async () => {
  const failure = await runBatchCleanRequest(["t1"], async () => {
    throw new Error("模拟服务错误");
  });
  assert.deepEqual(failure, { ok: false, error: "模拟服务错误" });
  let requestedIds: string[] = [];
  const success = await runBatchCleanRequest(["t1"], async (ids) => {
    requestedIds = ids;
    return {
      ok: true,
      total: 1,
      succeeded: 1,
      failed: 0,
      live: 0,
      finished: 1,
      results: [{ id: "t1", address: "t1", name: "one", initialState: "finished", operation: "rm", ok: true }],
    };
  });
  assert.deepEqual(requestedIds, ["t1"]);
  assert.equal(success.ok, true);
  assert.equal(success.outcome?.message, "已清理 1 个终端");
});

test("terminal batch management UI wires selection controls, confirmation, API and bundled markers", () => {
  const boardUi = join(PACKAGE_ROOT, "packages", "board-ui", "src");
  const read = (path: string) => readFileSync(join(boardUi, path), "utf8");
  const kanban = read("widgets/terminal-kanban/TerminalKanban.tsx");
  const tree = read("widgets/terminal-kanban/TerminalTreeView.tsx");
  const columns = read("widgets/terminal-kanban/TerminalColumnsView.tsx");
  const runs = read("widgets/terminal-kanban/TerminalRunsView.tsx");
  const card = read("entities/terminal/ui.tsx");
  const dialog = read("features/terminal-batch-clean/BatchCleanDialog.tsx");
  const app = read("app/App.tsx");
  const endpoints = read("shared/api/endpoints.ts");

  assert.match(kanban, /批量管理/);
  assert.match(kanban, />全选已结束</);
  assert.match(kanban, />全选当前</);
  assert.match(kanban, />清空选择</);
  assert.match(kanban, />退出批量管理</);
  assert.match(kanban, /批量清理 \(\$\{batchSummary\.total\}\)/);
  assert.match(kanban, /pruneTerminalSelection\(prev, visibleTerminals\)/);
  assert.match(kanban, /runBatchCleanRequest\(ids, requestBatchCleanTerminals\)/);
  const failureBranch = /if \(!request\.ok \|\| !request\.outcome\) \{([\s\S]*?)\n      \}/.exec(kanban)?.[1] ?? "";
  assert.match(failureBranch, /setBatchDialog\(null\)/);
  assert.match(failureBranch, /onToast\(request\.error \?\? "批量清理失败", "error"\)/);
  assert.doesNotMatch(failureBranch, /setBatchSelectedIds/, "overall failure must retain the current selection");
  assert.match(kanban, /onTerminalsCleaned\(outcome\.succeededIds\)/);
  assert.match(kanban, /await onRefreshTerminals\(\)/);
  assert.match(kanban, /<BatchCleanDialog/);
  for (const view of [tree, columns, runs]) {
    assert.match(view, /batchMode: boolean;/);
    assert.match(view, /batchSelectedIds: Set<string>;/);
    assert.match(view, /onToggleBatchSelect: \(terminal: TerminalView\) => void;/);
  }
  assert.match(tree, /TerminalSelectCheckbox/);
  assert.match(columns, /batchSelected=\{batchSelectedIds\.has\(terminal\.address\)\}/);
  assert.match(runs, /batchSelected=\{batchSelectedIds\.has\(terminal\.address\)\}/);
  assert.match(tree, /不可管理/);
  assert.match(card, /role="checkbox"/);
  assert.match(card, /不可管理/);
  assert.match(dialog, /确认批量清理终端/);
  assert.match(dialog, /活跃（先 kill 再 rm）/);
  assert.match(dialog, /已结束（直接 rm）/);
  assert.match(dialog, /失败明细/);
  assert.match(dialog, /确认清理/);
  assert.match(dialog, /取消/);
  assert.match(dialog, />关闭</);
  assert.match(endpoints, /"\/api\/terminals\/batch-clean"/);
  assert.match(app, /onRefreshTerminals=\{async \(\) => \{[\s\S]{0,120}beginLocalMutation\(\)[\s\S]{0,120}await refreshTerminals\(\)/);
  assert.match(app, /setSelectedTerminalId\(current => \(current && ids\.includes\(current\) \? null : current\)\)/);

  const bundled = readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board", "app.js"), "utf8");
  for (const marker of [
    "/api/terminals/batch-clean", "批量管理", "全选已结束", "全选当前", "退出批量管理",
    "确认批量清理终端", "批量清理结果", "失败明细", "不可管理",
  ]) {
    assert.ok(bundled.includes(marker), `bundled app.js missing ${marker}`);
  }
});
