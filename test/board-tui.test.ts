import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildBoardLinkHcArgs } from "../dist/board/lifecycle/board-link.js";
import { createBoardItem, parseFieldSpec, saveBoardAnswers } from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { createOfflineBoardTuiSource, createOnlineBoardTuiSource, resolveBoardTuiSource } from "../dist/board/tui/data.js";
import {
  ActivityFeed, buildAnswers, buildBoardLinkTitle, collectTreeTerminalScope, countScopeStatus,
  cycleInboxFilter, cycleScope, cycleView, filterActivityEntries, filterItemsByInboxFilter,
  filterItemsForScope, filterTerminalsForScope, flattenTerminalForest, formatBoardLinkTitle,
  formatSessionSummary, itemKey, markdownToPlainLines, resolveOpenTarget, stripAnsiEscapes, wrapPreviewContent, type TuiTerminal,
} from "../dist/board/tui/state.js";
import { BoardTuiApp, osc52CopySequence, osc8Link, oscTitleSequence, shouldUsePlainTui } from "../dist/board/tui/index.js";
import type { BoardTuiDataSource } from "../dist/board/tui/data.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { BOTS_SKILL_MANUAL } from "../dist/workspace/skill-manual.js";
import { setupHome } from "../dist/runner/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanupEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return env;
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-tui-"));
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, home, fake };
}

function makeTerminal(address: string, extra: Partial<TuiTerminal> = {}): TuiTerminal {
  return {
    address,
    name: extra.name ?? address,
    parent: extra.parent ?? null,
    state: extra.state ?? "live",
    status: extra.status ?? null,
    group: extra.group ?? "idle",
    exitCode: extra.exitCode ?? null,
    labels: extra.labels ?? {},
    workspace: extra.workspace ?? null,
    workspaceMatch: extra.workspaceMatch ?? false,
    cwd: extra.cwd ?? null,
    ...extra,
  };
}

function makeItem(id: string, home: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    home,
    title: overrides.title ? String(overrides.title) : `Item ${id}`,
    summary: "",
    scope: null,
    replyTo: (overrides.replyTo as string | null) ?? null,
    bot: null,
    team: null,
    role: null,
    runId: null,
    status: (overrides.status as "open" | "answered") ?? "open",
    fields: (overrides.fields as ReturnType<typeof parseFieldSpec>[]) ?? [],
    files: [],
    createdAt: String(overrides.createdAt ?? "2026-01-01T00:00:00.000Z"),
    delivery: (overrides.delivery as any) ?? { status: "pending", target: null, attempts: 0 },
    answers: overrides.answers as Record<string, unknown> | undefined,
  };
}

test("scope cycling, tree/workspace/all filtering, counts and title formatting", () => {
  assert.equal(cycleScope("tree"), "workspace");
  assert.equal(cycleScope("workspace"), "all");
  assert.equal(cycleScope("all"), "tree");
  assert.equal(cycleView("inbox"), "tree");
  assert.equal(cycleView("tree"), "feed");
  assert.equal(cycleView("feed"), "inbox");
  assert.equal(cycleInboxFilter("inbox"), "failed");
  assert.equal(cycleInboxFilter("failed"), "archived");
  assert.equal(cycleInboxFilter("archived"), "all");
  assert.equal(cycleInboxFilter("all"), "inbox");

  const home = "/tmp/ws-a";
  const other = "/tmp/ws-b";
  const terminals: TuiTerminal[] = [
    makeTerminal("t-tab", { name: "tab", group: "working", workspace: home }),
    makeTerminal("t-bot", { name: "bot", parent: "t-tab", group: "needs_attention", status: "blocked", workspace: home }),
    makeTerminal("t-sub", { name: "sub", parent: "t-bot", group: "working", workspace: home }),
    makeTerminal("t-other", { parent: null, group: "working", workspace: home, workspaceMatch: true }),
    makeTerminal("t-other-ws", { parent: null, group: "working", workspace: other, workspaceMatch: true }),
  ];
  const context = { ...collectTreeTerminalScope(terminals, "t-tab", home), home };
  assert.deepEqual([...context.treeAddresses].sort(), ["t-bot", "t-sub", "t-tab"]);
  const treeTerminals = filterTerminalsForScope(terminals, "tree", context);
  assert.deepEqual(treeTerminals.map(t => t.address), ["t-tab", "t-bot", "t-sub"]);
  const wsTerminals = filterTerminalsForScope(terminals, "workspace", context);
  assert.deepEqual(wsTerminals.map(t => t.address).sort(), ["t-bot", "t-other", "t-sub", "t-tab"]);
  assert.equal(wsTerminals.some(t => t.address === "t-other-ws"), false, "workspace scope must not include another registered workspace");
  assert.equal(filterTerminalsForScope(terminals, "all", context).length, 5);

  const items = [
    makeItem("q-tree", home, { replyTo: "t-bot" }),
    makeItem("q-name", home, { replyTo: "sub" }),
    makeItem("q-home", home, { replyTo: null }),
    makeItem("q-other", other, { replyTo: "t-other" }),
  ];
  assert.deepEqual(filterItemsForScope(items, "tree", context).map(i => i.id), ["q-tree", "q-name", "q-home"]);
  assert.deepEqual(filterItemsForScope(items, "workspace", context).map(i => i.id), ["q-tree", "q-name", "q-home"]);
  assert.deepEqual(filterItemsForScope(items, "all", context).map(i => i.id), ["q-tree", "q-name", "q-home", "q-other"]);
  assert.deepEqual(filterItemsForScope(items, "workspace", context).map(i => i.id), ["q-tree", "q-name", "q-home"]);
  const counts = countScopeStatus(filterItemsForScope(items, "tree", context), treeTerminals);
  assert.deepEqual(counts, { pendingCards: 3, blockedTerminals: 1 });
  assert.equal(formatBoardLinkTitle(0, 0), "bots-board");
  assert.equal(formatBoardLinkTitle(2, 1), "bots-board · 2 待决 · 1 阻塞");
  assert.equal(formatBoardLinkTitle(0, 3), "bots-board · 3 阻塞");
  assert.equal(buildBoardLinkTitle(items, terminals, context), "bots-board · 3 待决 · 1 阻塞");

  const inbox = filterItemsByInboxFilter([
    makeItem("open", home, { status: "open" }),
    makeItem("delivering", home, { status: "answered", delivery: { status: "delivering", target: null, attempts: 1 } }),
    makeItem("failed", home, { status: "answered", delivery: { status: "delivery_failed", target: null, attempts: 1, error: "blocked" } }),
    makeItem("archived", home, { status: "answered", delivery: { status: "delivered", target: null, attempts: 1 } }),
  ], "inbox");
  assert.deepEqual(inbox.map(i => i.id), ["open", "delivering"]);
  assert.deepEqual(filterItemsByInboxFilter(inbox, "all").length, 2);
});

test("workspace scope stays distinct from all on a shared board with multiple registered workspaces", () => {
  const home = "/tmp/ws-a";
  const other = "/tmp/ws-b";
  const context = { ...collectTreeTerminalScope([], null, home), home };
  const terminals: TuiTerminal[] = [
    makeTerminal("t-a", { workspace: home, workspaceMatch: true }),
    makeTerminal("t-b", { workspace: other, workspaceMatch: true }),
  ];
  const items = [
    makeItem("q-a", home, { replyTo: "t-a" }),
    makeItem("q-b", other, { replyTo: "t-b" }),
  ];
  const workspaceTerminals = filterTerminalsForScope(terminals, "workspace", context);
  assert.deepEqual(workspaceTerminals.map(t => t.address), ["t-a"]);
  const workspaceItems = filterItemsForScope(items, "workspace", context);
  assert.deepEqual(workspaceItems.map(i => i.id), ["q-a"]);
  const allTerminals = filterTerminalsForScope(terminals, "all", context);
  const allItems = filterItemsForScope(items, "all", context);
  assert.deepEqual(allTerminals.map(t => t.address), ["t-a", "t-b"]);
  assert.deepEqual(allItems.map(i => i.id), ["q-a", "q-b"]);
  assert.deepEqual(countScopeStatus(workspaceItems, workspaceTerminals), { pendingCards: 1, blockedTerminals: 0 });
  assert.deepEqual(countScopeStatus(allItems, allTerminals), { pendingCards: 2, blockedTerminals: 0 });
});

test("open URL target follows the active view and feed item reference", () => {
  const itemUrl = (id: string) => `http://board/?token=t#item=${id}`;
  const items = [{ id: "q-1", title: "One" }, { id: "q-2", title: "Two" }];
  const selectedItem = items[1];
  assert.deepEqual(resolveOpenTarget({
    view: "inbox", selectedItem, selectedFeedEntry: null, items, itemUrl, openUrl: "http://board/?token=t",
  }), { url: itemUrl("q-2"), cardId: "q-2" });
  assert.deepEqual(resolveOpenTarget({
    view: "inbox", selectedItem: null, selectedFeedEntry: null, items, itemUrl, openUrl: "http://board/?token=t",
  }), { url: "http://board/?token=t", cardId: null });
  assert.deepEqual(resolveOpenTarget({
    view: "tree", selectedItem, selectedFeedEntry: null, items, itemUrl, openUrl: "http://board/?token=t",
  }), { url: "http://board/?token=t", cardId: null });
  assert.deepEqual(resolveOpenTarget({
    view: "feed", selectedItem, selectedFeedEntry: { ref: { type: "item", id: "q-1" } }, items, itemUrl, openUrl: "http://board/?token=t",
  }), { url: itemUrl("q-1"), cardId: "q-1" });
  assert.deepEqual(resolveOpenTarget({
    view: "feed", selectedItem, selectedFeedEntry: { ref: { type: "terminal", id: "t-1" } }, items, itemUrl, openUrl: "http://board/?token=t",
  }), { url: "http://board/?token=t", cardId: null });
  assert.deepEqual(resolveOpenTarget({
    view: "feed", selectedItem, selectedFeedEntry: { ref: { type: "item", id: "q-missing" } }, items, itemUrl, openUrl: "http://board/?token=t",
  }), { url: "http://board/?token=t", cardId: null });
});

test("session summary and plain-mode TUI decision cover countdown, persistent and small terminals", () => {
  const now = Date.parse("2026-01-01T00:00:10.000Z");
  assert.match(formatSessionSummary({ activeSessions: 2, autoShutdown: false, idleGraceMs: 30000, shutdownAt: null }), /2 连接 · 常驻/);
  assert.match(formatSessionSummary({ activeSessions: 0, autoShutdown: true, idleGraceMs: 30000, shutdownAt: "2026-01-01T00:00:20.000Z" }, now), /0 连接 · 10s 后自动关停/);
  assert.match(formatSessionSummary({ activeSessions: 1, autoShutdown: true, idleGraceMs: 30000, shutdownAt: null }, now), /1 连接 · 自动关停（空闲 30s）/);
  assert.equal(shouldUsePlainTui({ stdinTTY: false, stdoutTTY: true, columns: 80, rows: 24 }), true);
  assert.equal(shouldUsePlainTui({ stdinTTY: true, stdoutTTY: false, columns: 80, rows: 24 }), true);
  assert.equal(shouldUsePlainTui({ stdinTTY: true, stdoutTTY: true, columns: 39, rows: 20 }), true);
  assert.equal(shouldUsePlainTui({ stdinTTY: true, stdoutTTY: true, columns: 80, rows: 9 }), true);
  assert.equal(shouldUsePlainTui({ stdinTTY: true, stdoutTTY: true, columns: 80, rows: 24, env: { BOTS_BOARD_LINK_PLAIN: "1" } }), true);
  assert.equal(shouldUsePlainTui({ stdinTTY: true, stdoutTTY: true, columns: 40, rows: 10, env: {} }), false);
});

test("five field types validate required answers, defaults and draft protection", () => {
  const item = {
    fields: [
      parseFieldSpec("name:text:姓名:required"),
      parseFieldSpec("notes:textarea:备注:required"),
      parseFieldSpec("channel:select:渠道:stable,beta:required"),
      parseFieldSpec("checks:multiselect:检查:lint,tests:required"),
      parseFieldSpec("approve:boolean:批准:required:default=true"),
    ],
  };
  let result = buildAnswers(item, {});
  assert.deepEqual(result.errors, {
    name: "此项为必填，请补充后再提交",
    notes: "此项为必填，请补充后再提交",
    channel: "此项为必填，请先选择",
    checks: "请至少勾选一项",
  });
  assert.equal(result.answers.approve, true);

  result = buildAnswers(item, {
    name: "  张三  ",
    notes: "第一行\n第二行 中文",
    channel: "beta",
    checks: ["lint", "invalid"],
    approve: false,
  });
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.answers, {
    name: "  张三  ",
    notes: "第一行\n第二行 中文",
    channel: "beta",
    checks: ["lint"],
    approve: false,
  });

  const whitespace = buildAnswers(item, { name: "   ", notes: "ok", channel: "stable", checks: ["tests"] });
  assert.equal(whitespace.errors.name, "此项为必填，请补充后再提交");
  assert.equal(Object.hasOwn(whitespace.answers, "name"), true); // answered values stay saved but errors block submit

  // Draft map is keyed outside the item list, so incoming SSE-like item replacements keep drafts intact.
  const drafts = new Map<string, Record<string, unknown>>();
  const key = itemKey({ home: "/tmp/ws", id: "q-1" });
  drafts.set(key, { name: "草稿" });
  const updatedItems = [makeItem("q-1", "/tmp/ws", { title: "SSE 更新后标题" })];
  assert.equal(drafts.get(itemKey(updatedItems[0]))?.name, "草稿");
});

test("activity feed keeps a 200-entry ring and derives terminal, card, delivery and radio events", () => {
  const feed = new ActivityFeed(200);
  for (let index = 0; index < 205; index += 1) feed.record("system", `event ${index}`);
  const snapshot = feed.snapshot();
  assert.equal(snapshot.length, 200);
  assert.equal(snapshot[0].text, "event 5");
  assert.equal(snapshot[199].text, "event 204");

  const scoped = new ActivityFeed(50);
  const baseTerminals = [makeTerminal("t-tab", { name: "tab", group: "working" })];
  scoped.ingestTerminals(baseTerminals);
  const created = scoped.ingestTerminals([...baseTerminals, makeTerminal("t-bot", { name: "bot", parent: "t-tab", group: "working" })]);
  assert.ok(created.some(entry => entry.text.includes("子终端创建 bot") && entry.text.includes("父 t-tab")));
  const status = scoped.ingestTerminals([
    ...baseTerminals,
    makeTerminal("t-bot", { name: "bot", parent: "t-tab", group: "needs_attention", status: "blocked" }),
  ]);
  assert.ok(status.some(entry => /状态切变 bot: working → blocked/.test(entry.text)));
  const finished = scoped.ingestTerminals([
    ...baseTerminals,
    makeTerminal("t-bot", { name: "bot", parent: "t-tab", group: "finished", state: "finished", exitCode: 2 }),
  ]);
  assert.ok(finished.some(entry => /终端结束 bot.*exit 2/.test(entry.text)));

  const item = makeItem("q-1", "/tmp/ws", { title: "问题", status: "open" });
  scoped.ingestItems([item]);
  const card = scoped.ingestItems([item, makeItem("q-2", "/tmp/ws", { title: "新问题" })]);
  assert.ok(card.some(entry => entry.text.includes("卡片创建 #q-2 新问题") && entry.ref?.type === "item"));
  const submitted = scoped.ingestItems([
    { ...item, status: "answered", delivery: { status: "delivering", target: "t-bot", attempts: 0 } },
    makeItem("q-2", "/tmp/ws"),
  ]);
  assert.ok(submitted.some(entry => entry.text.includes("已提交 #q-1")));
  assert.ok(submitted.some(entry => entry.text.includes("投递中 #q-1 → t-bot")));
  const delivered = scoped.ingestItems([
    { ...item, status: "answered", delivery: { status: "delivered", target: "t-bot", attempts: 1 } },
    makeItem("q-2", "/tmp/ws"),
  ]);
  assert.ok(delivered.some(entry => entry.text.includes("投递成功 #q-1 → t-bot")));
  const failed = scoped.ingestItems([
    { ...item, status: "answered", delivery: { status: "delivery_failed", target: "t-bot", attempts: 2, error: "blocked" } },
    makeItem("q-2", "/tmp/ws"),
  ]);
  assert.ok(failed.some(entry => entry.text.includes("投递失败 #q-1 → t-bot") && entry.text.includes("blocked")));

  scoped.recordRadioSend({ address: "t-bot", name: "bot" }, "第一行\n第二行");
  const radio = scoped.snapshot().at(-1)!;
  assert.equal(radio.kind, "radio");
  assert.match(radio.text, /对讲机发送 → bot: 第一行 第二行/);
  assert.deepEqual(radio.ref, { type: "terminal", id: "t-bot" });

  const visible = filterActivityEntries(scoped.snapshot(), new Set(["q-1"]), new Set(["t-bot"]));
  assert.equal(visible.some(entry => entry.ref?.type === "item" && entry.ref.id === "q-2"), false);
  assert.ok(visible.some(entry => entry.ref?.type === "terminal" && entry.ref.id === "t-bot"));
});

test("terminal forest flatten respects collapse, finished history and scope roots", () => {
  const terminals: TuiTerminal[] = [
    makeTerminal("t-root", { name: "root", group: "working" }),
    makeTerminal("t-child", { name: "child", parent: "t-root", group: "working", turn: 2 }),
    makeTerminal("t-grand", { name: "grand", parent: "t-child", group: "needs_attention", status: "blocked" }),
    makeTerminal("t-done", { name: "done", parent: "t-root", state: "finished", group: "finished", exitCode: 0 }),
  ];
  const expanded = flattenTerminalForest(terminals, { collapsed: new Set(), finishedExpanded: true });
  assert.deepEqual(expanded.active.map(e => [e.terminal.address, e.depth]), [
    ["t-root", 0], ["t-child", 1], ["t-grand", 2],
  ]);
  assert.equal(expanded.finishedCount, 1);
  assert.deepEqual(expanded.finished.map(e => e.terminal.address), ["t-done"]);
  const collapsed = flattenTerminalForest(terminals, { collapsed: new Set(["t-child"]), finishedExpanded: false });
  assert.deepEqual(collapsed.active.map(e => e.terminal.address), ["t-root", "t-child"]);
  assert.equal(collapsed.finished.length, 0);
  assert.equal(collapsed.finishedCount, 1);
});

test("attachment preview wraps CJK markdown and plain text within the requested width and title/OSC helpers are safe", () => {
  const markdown = markdownToPlainLines("# 标题\n\n- 第一项\n- **第二项**\n\n```\n代码\n```\n");
  assert.ok(markdown.includes("# 标题"));
  assert.ok(markdown.includes("- 第一项"));
  assert.ok(markdown.some(line => line.includes("第二项")));
  assert.ok(markdown.includes("代码"));
  const wrapped = wrapPreviewContent("说明.md", "# 标题\n\n这是一个很长的中文段落需要清晰折行显示", 12);
  assert.ok(wrapped.length > 2);
  for (const line of wrapped) {
    assert.ok(line.length <= 12 || /[\u4e00-\u9fff]/.test(line), `line should respect width: ${line}`);
  }
  const plain = wrapPreviewContent("notes.txt", "line1\r\nline2", 80);
  assert.deepEqual(plain, ["line1", "line2"]);
  assert.equal(oscTitleSequence("bots-board · 2 待决\n"), "\x1b]0;bots-board · 2 待决\x07\x1b]2;bots-board · 2 待决\x07");
  assert.equal(oscTitleSequence(""), "\x1b]0;bots-board\x07\x1b]2;bots-board\x07");
  const link = osc8Link("https://example.test/a?b=1", "链接");
  assert.ok(link.includes("\x1b]8;;https://example.test/a?b=1") && link.includes("链接"), "OSC 8 link keeps URL and label");
  assert.equal(osc52CopySequence("中文").startsWith("\x1b]52;c;"), true);
});

async function startTestServer(t: TestContext, options: { home?: string; env?: NodeJS.ProcessEnv; fake?: ReturnType<typeof installFakeHc> } = {}) {
  const { home: defaultHome, fake: defaultFake } = fixture(t);
  const home = options.home ?? defaultHome;
  const fake = options.fake ?? defaultFake;
  const env = options.env ?? fake.env(cleanupEnv());
  const controller = createBoardServer({
    home,
    host: "127.0.0.1",
    port: 0,
    hcEnabled: true,
    env,
    pollIntervalMs: 10000,
    deliveryIntervalMs: 5000,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { home, fake, env, controller, info };
}

function auth(info: { token: string }, extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json", ...extra };
}

test("POST /api/terminals/send enforces auth, CSRF, id/text validation and manageability guards", async t => {
  const { home, fake, info } = await startTestServer(t);
  fake.update(state => {
    state.terminals.push(
      { address: "t-live", name: "live-one", cwd: home, state: "live", status: "idle", labels: {} },
      { address: "t-done", name: "done-one", cwd: home, state: "finished", status: null, labels: {} },
      { address: "t-board", name: "bots-board", cwd: home, state: "live", status: null, labels: { kind: "board" } },
      { address: "t-link", name: "bots-board-tab", cwd: home, state: "live", status: null, labels: { kind: "board-link" } },
    );
  });
  const base = `http://127.0.0.1:${info.port}`;
  const post = (body: unknown, headers: Record<string, string> = auth(info)) => fetch(`${base}/api/terminals/send`, {
    method: "POST", headers, body: JSON.stringify(body),
  });
  assert.equal((await post({ id: "t-live", text: "hi" }, { "Content-Type": "application/json" })).status, 401);
  assert.equal((await post({ id: "t-live", text: "hi" }, auth(info, { Origin: "http://evil.example" }))).status, 403);
  assert.equal((await post({ id: "t-live", text: "hi" }, auth(info, { Origin: base, "Sec-Fetch-Site": "same-origin" }))).status, 200);
  assert.equal((await post({ id: "bad id!", text: "hi" })).status, 400);
  assert.equal((await post({ id: "machine/t1", text: "hi" })).status, 400);
  assert.equal((await post({ id: "t-live", text: "" })).status, 400);
  assert.equal((await post({ id: "t-live", text: "   \n" })).status, 400);
  assert.equal((await post({ id: "t-live", text: "a".repeat(8193) })).status, 400);
  assert.equal((await post({ id: "t-live", text: "a\u0000b" })).status, 400);
  assert.equal((await post({ id: "t-missing", text: "hi" })).status, 404);
  assert.equal((await post({ id: "t-board", text: "hi" })).status, 403);
  assert.equal((await post({ id: "t-link", text: "hi" })).status, 403);
  assert.equal((await post({ id: "t-done", text: "hi" })).status, 409);
  assert.equal((await post({ id: "t-tab-root", text: "unknown live" })).status, 404);

  const liveSend = await post({ id: "t-live", text: "你好 --flag" });
  assert.equal(liveSend.status, 200, await liveSend.text());
  const delivered = fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-live").at(-1);
  assert.ok(delivered, "live send must reach hc send");
  assert.equal(delivered.text, "你好 --flag");
  assert.equal(fake.readState().terminals.find((entry: any) => entry.address === "t-live").lastSent, "你好 --flag");
});

test("POST /api/terminals/send uses hc connect terminal.send in unified mode", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-tui-unified-"));
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = fake.env({ ...cleanupEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push({ address: "t-live", name: "live-one", cwd: home, state: "live", status: "idle", labels: {} });
  });
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, env,
    pollIntervalMs: 10000, deliveryIntervalMs: 5000, sessionSweepIntervalMs: 5000,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const base = `http://127.0.0.1:${info.port}`;
  const deadline = Date.now() + 5000;
  let sent = false;
  while (Date.now() < deadline && !sent) {
    const response = await fetch(`${base}/api/terminals/send`, {
      method: "POST", headers: auth(info), body: JSON.stringify({ id: "t-live", text: "unified 中文" }),
    });
    if (response.status === 200) {
      sent = true;
      break;
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 50));
  }
  assert.equal(sent, true, "unified send should succeed once connect is subscribed");
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-send" && entry.terminal === "t-live" && entry.text === "unified 中文"));
});

test("online and offline TUI sources read, submit and preview items without leaking board state", async t => {
  const { root, home, fake } = fixture(t);
  const env = fake.env(cleanupEnv());
  const ref = join(home, "ref.md");
  writeFileSync(ref, "# 参考\n\n中文内容\n", "utf8");
  fake.update(state => {
    state.terminals.push({
      address: "t-reply", name: "reply-one", cwd: home, state: "live", status: "idle", labels: {},
    }, {
      address: "t-reply2", name: "reply-two", cwd: home, state: "live", status: "idle", labels: {},
    });
  });
  const fields = [
    parseFieldSpec("note:textarea:备注:required"),
    parseFieldSpec("pick:select:选择:a,b:required"),
    parseFieldSpec("checks:multiselect:检查:lint,tests:required"),
    parseFieldSpec("approve:boolean:批准:required"),
  ];
  const offlineSource = createOfflineBoardTuiSource(home, env);
  const offlineItem = createBoardItem({
    home, title: "离线卡片", replyTo: "t-reply", fields, files: [ref], env,
  });
  const offlineFile = await offlineSource.fetchFile(offlineItem, ref);
  assert.match(offlineFile.content, /中文内容/);
  await assert.rejects(
    () => offlineSource.fetchFile(offlineItem, join(home, "not-whitelisted.txt")),
    /whitelist/,
  );
  const offlineSaved = await offlineSource.submitAnswers(offlineItem, {
    note: "离线填写", pick: "b", checks: ["tests"], approve: true,
  });
  assert.equal(offlineSaved.status, "answered");
  assert.equal(offlineSaved.delivery.status, "delivered");
  assert.equal(offlineSaved.delivery.target, "t-reply");
  const deliveredLog = fake.logs().find(entry => entry.cmd === "send-delivered" && entry.target === "t-reply");
  assert.ok(deliveredLog);
  assert.match(deliveredLog.text, /^\[BOARD_REPLY\] id=/);
  assert.match(deliveredLog.text, /note=离线填写/);
  assert.equal((await offlineSource.fetchItems()).some(item => item.id === offlineItem.id), true);
  await assert.rejects(() => offlineSource.sendTerminal("t-reply", "hi"), /看板未运行/);

  // Online source connects directly to an isolated board server on port 0.
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, env,
    pollIntervalMs: 10000, deliveryIntervalMs: 5000,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  await fetch(`http://127.0.0.1:${info.port}/api/workspaces/register`, {
    method: "POST", headers: auth(info), body: JSON.stringify({ home }),
  });
  const onlineSource = await resolveBoardTuiSource({ home, env, registerWorkspace: true });
  assert.equal(onlineSource.kind, "online");
  assert.ok(onlineSource.boardInfo);
  const onlineItems = await onlineSource.fetchItems();
  assert.ok(onlineItems.some(item => item.id === offlineItem.id));
  const onlineTerminals = await onlineSource.fetchTerminals();
  assert.ok(onlineTerminals.terminals.some(term => term.address === "t-reply2"));
  const onlineFile = await onlineSource.fetchFile(offlineItem, ref);
  assert.match(onlineFile.content, /中文内容/);
  const onlineRead = await onlineSource.readTerminal("t-reply2", 10);
  assert.equal(typeof onlineRead.output, "string");
  // Online submit returns the item; delivery proceeds asynchronously via board server events/loop.
  const onlineItem = createBoardItem({
    home, title: "在线卡片", replyTo: "t-reply2",
    fields: [parseFieldSpec("note:text:备注:required")], env,
  });
  const savedOnline = await onlineSource.submitAnswers(onlineItem, { note: "在线填写" });
  assert.equal(savedOnline.status, "answered");
  // Forward failed delivery to another live terminal.
  const failed = createBoardItem({ home, title: "转发卡片", replyTo: "t-missing", fields: [parseFieldSpec("ok:boolean:OK:required")], env });
  saveBoardAnswers(home, failed.id, { ok: true });
  const forwarded = await onlineSource.deliverItem({ ...failed, status: "answered" }, "t-reply2");
  assert.equal(forwarded.delivery.target, "t-reply2");
});

test("online TUI source keeps internal API/SSE on local host:port while publicUrl drives external links", async t => {
  const { home, fake } = fixture(t);
  const env = fake.env(cleanupEnv());
  const controller = createBoardServer({ home, host: "127.0.0.1", port: 0, hcEnabled: false, env });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const fakePublic = "http://127.0.0.1:9/public-proxy";
  const source = createOnlineBoardTuiSource({ ...info, publicUrl: fakePublic }, { home });
  assert.equal(source.boardBaseUrl, fakePublic);
  assert.ok(source.openUrl?.startsWith(`${fakePublic}/?token=`));
  assert.ok(source.itemUrl("q-1")?.includes("#item=q-1"));
  const items = await source.fetchItems();
  assert.deepEqual(items, []);
  const states: string[] = [];
  const unsubscribe = source.subscribe({
    onEvent: () => undefined,
    onState: state => states.push(state),
  });
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && !states.includes("live")) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 30));
  }
  assert.ok(states.includes("live"), "SSE subscription must reach the local board, not publicUrl");
  unsubscribe();
  source.close();
});

test("submitting an already answered card through the API is rejected with 409", async t => {
  const { home, fake } = fixture(t);
  const env = fake.env(cleanupEnv());
  const controller = createBoardServer({ home, host: "127.0.0.1", port: 0, hcEnabled: false, env });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const item = createBoardItem({
    home, title: "已作答卡片", fields: [parseFieldSpec("note:text:备注:required")], env,
  });
  const headers = auth(info);
  const submit = (note: string) => fetch(`http://127.0.0.1:${info.port}/api/items/submit`, {
    method: "POST", headers, body: JSON.stringify({ home, id: item.id, answers: { note } }),
  });
  const first = await submit("第一次");
  assert.equal(first.status, 200);
  const second = await submit("第二次覆盖");
  assert.equal(second.status, 409);
  assert.match((await second.json() as { error: string }).error, /already answered/);
  const stored = JSON.parse(readFileSync(join(home, ".herdr-bots", "runtime", "board", "items", `${item.id}.json`), "utf8"));
  assert.equal(stored.answers.note, "第一次");
});

test("root and generated Skill manifests keep the Node runtime baseline and dev-only TUI dependency", () => {
  const rootPkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"));
  assert.deepEqual(rootPkg.engines, { node: ">=22.19.0" });
  assert.deepEqual(Object.keys(rootPkg.dependencies).sort(), ["@clack/prompts", "commander", "jsonc-parser", "picocolors"]);
  assert.ok(typeof rootPkg.devDependencies["@earendil-works/pi-tui"] === "string");
  const skillPkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "package.json"), "utf8"));
  assert.deepEqual(skillPkg.engines, { node: ">=22.19.0" });
  assert.equal("dependencies" in skillPkg, false);
  assert.equal("devDependencies" in skillPkg, false);
});

test("bots inbox without a subcommand exits clearly when stdin/stdout are not TTYs and keeps ls/show/reply compatible", t => {
  const { home, fake } = fixture(t);
  const env = fake.env(cleanupEnv());
  const run = (args: string[]) => spawnSync(process.execPath, [BIN, ...args], {
    cwd: home, env, encoding: "utf8", timeout: 15000,
  });
  const interactive = run(["inbox", "--home", home]);
  assert.notEqual(interactive.status, 0);
  assert.match(interactive.stderr, /interactive mode requires a TTY/);
  assert.equal(interactive.stdout.trim(), "");

  const item = createBoardItem({
    home, title: "CLI 兼容", replyTo: "t-reply",
    fields: [parseFieldSpec("note:text:备注:required")], env,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-reply", name: "reply-one", cwd: home, state: "live", status: "idle", labels: {} });
  });
  const ls = run(["inbox", "ls", "--home", home, "--json"]);
  assert.equal(ls.status, 0, ls.stderr);
  assert.equal(JSON.parse(ls.stdout).some((entry: any) => entry.id === item.id), true);
  const show = run(["inbox", "show", item.id, "--home", home, "--json"]);
  assert.equal(show.status, 0, show.stderr);
  assert.equal(JSON.parse(show.stdout).id, item.id);
  const reply = run(["inbox", "reply", item.id, "--home", home, "--answer", "note=兼容", "--json"]);
  assert.equal(reply.status, 0, reply.stderr);
  const saved = JSON.parse(reply.stdout);
  assert.equal(saved.status, "answered");
  assert.equal(saved.delivery.status, "delivered");
});

test("BoardTuiApp keeps an edited draft across SSE item refreshes and submits the retained value", async () => {
  // Use an isolated temp workspace for the item file, then point the app at it.
  const fixtureRoot = mkdtempSync(join(tmpdir(), "hb-draft-"));
  const draftHome = join(fixtureRoot, "home");
  mkdirSync(draftHome, { recursive: true });
  setupHome({ homeDir: draftHome });
  const draftItem = createBoardItem({
    home: draftHome,
    title: "Draft 卡片",
    fields: [parseFieldSpec("note:text:备注")],
    env: cleanupEnv(),
  });
  let overlay: any = null;
  let focused: any = null;
  const fakeTui: any = {
    requestRender() {},
    showOverlay(component: any) {
      overlay = component;
      return {
        hide() { if (overlay === component) overlay = null; },
        setHidden() {}, isHidden() { return false; }, focus() {}, unfocus() {}, isFocused() { return true; }, getBounds() { return undefined; },
      };
    },
    setFocus(component: any) { focused = component; },
  };
  let submitted: Record<string, unknown> | null = null;
  const source: BoardTuiDataSource = {
    kind: "online",
    home: draftHome,
    boardInfo: null,
    openUrl: "http://board/?token=t",
    boardBaseUrl: "http://board",
    itemUrl: id => `http://board/?token=t${id ? `#item=${id}` : ""}`,
    fetchItems: async () => [],
    fetchTerminals: async () => ({ available: true, terminals: [] }),
    fetchWorkspaces: async () => ({ hostHome: draftHome, workspaces: [draftHome] }),
    fetchFile: async () => ({ content: "" }),
    submitAnswers: async (target, answers) => {
      submitted = answers;
      return {
        ...target,
        status: "answered",
        answers,
        delivery: { status: "delivering", target: target.replyTo, attempts: 0 },
      };
    },
    deliverItem: async target => target,
    sendTerminal: async () => undefined,
    interruptTerminal: async () => undefined,
    rmTerminal: async () => undefined,
    readTerminal: async () => ({ output: "" }),
    subscribe: () => () => undefined,
    close: () => undefined,
  };
  const app = new BoardTuiApp(fakeTui as any, { source, home: draftHome, treeRoot: null, initialScope: "workspace" }, () => 80, () => 24);
  app.applyItems([draftItem]);
  app.handleInput("\r"); // list -> form focus
  app.handleInput("\r"); // open text input modal for field 0
  assert.ok(overlay, "text input modal should be open after Enter");
  for (const char of "草稿") overlay.handleInput(char);
  overlay.handleInput("\r");
  assert.equal(overlay, null, "modal closes after submit");
  assert.equal(focused, app, "app focus is restored after closing the modal");
  // Simulate SSE items refresh with a new title/version; drafts must survive.
  app.applyItems([{ ...draftItem, title: "SSE 刷新后的标题", updatedAt: "2026-01-02T00:00:00.000Z" }]);
  app.handleInput("s");
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  assert.deepEqual(submitted, { note: "草稿" });
  app.markClosed();
  rmSync(fixtureRoot, { recursive: true, force: true });
});

test("TUI blocks duplicate and answered-card submissions and only retries failed delivery", async t => {
  const draftHome = mkdtempSync(join(tmpdir(), "hb-guard-"));
  setupHome({ homeDir: draftHome });
  t.after(() => rmSync(draftHome, { recursive: true, force: true }));
  const item = createBoardItem({
    home: draftHome,
    title: "Guard 卡片",
    fields: [parseFieldSpec("note:text:备注")],
    env: cleanupEnv(),
  });
  const fakeTui: any = {
    requestRender() {},
    showOverlay() {
      return { hide() {}, setHidden() {}, isHidden() { return false; }, focus() {}, unfocus() {}, isFocused() { return true; }, getBounds() { return undefined; } };
    },
    setFocus() {},
  };
  let submitCalls = 0;
  let deliverCalls = 0;
  let releaseSubmit: ((value: any) => void) | null = null;
  const source: BoardTuiDataSource = {
    kind: "online",
    home: draftHome,
    boardInfo: null,
    openUrl: "http://board/?token=t",
    boardBaseUrl: "http://board",
    itemUrl: id => `http://board/?token=t${id ? `#item=${id}` : ""}`,
    fetchItems: async () => [],
    fetchTerminals: async () => ({ available: true, terminals: [] }),
    fetchWorkspaces: async () => ({ hostHome: draftHome, workspaces: [draftHome] }),
    fetchFile: async () => ({ content: "" }),
    submitAnswers: async (target, answers) => {
      submitCalls += 1;
      return await new Promise(resolvePromise => {
        releaseSubmit = () => resolvePromise({
          ...target, status: "answered", answers,
          delivery: { status: "delivering", target: target.replyTo, attempts: 0 },
        });
      });
    },
    deliverItem: async target => { deliverCalls += 1; return target; },
    sendTerminal: async () => undefined,
    interruptTerminal: async () => undefined,
    rmTerminal: async () => undefined,
    readTerminal: async () => ({ output: "" }),
    subscribe: () => () => undefined,
    close: () => undefined,
  };
  const app = new BoardTuiApp(fakeTui as any, { source, home: draftHome, treeRoot: null, initialScope: "workspace" }, () => 80, () => 24);
  app.applyItems([item]);
  app.handleInput("s");
  app.handleInput("s");
  assert.equal(submitCalls, 1, "in-flight submit guard prevents duplicate submissions");
  assert.ok(releaseSubmit, "first submit is pending");
  releaseSubmit!(undefined);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  app.handleInput("s");
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  assert.equal(submitCalls, 1, "answered cards ignore repeated submit shortcuts");

  // Delivered cards are archived; R/T must not redeliver them.
  app.applyItems([{
    ...item,
    status: "answered",
    answers: { note: "done" },
    delivery: { status: "delivered", target: item.replyTo, attempts: 1 },
  }]);
  app.handleInput("v");
  app.handleInput("v");
  app.handleInput("R");
  app.handleInput("T");
  assert.equal(deliverCalls, 0, "R/T are blocked unless delivery_failed");
  app.handleInput("v");
  const failedItem = {
    ...item,
    status: "answered",
    answers: { note: "failed" },
    delivery: { status: "delivery_failed", target: item.replyTo, attempts: 1, error: "blocked" },
  };
  app.applyItems([failedItem]);
  app.handleInput("R");
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  assert.equal(deliverCalls, 1, "failed delivery can be retried");
  app.markClosed();
});

test("BoardTuiApp stops writing titles and opening overlays after markClosed", t => {
  const closeHome = mkdtempSync(join(tmpdir(), "hb-close-item-"));
  setupHome({ homeDir: closeHome });
  t.after(() => rmSync(closeHome, { recursive: true, force: true }));
  const writes: string[] = [];
  let overlayCalls = 0;
  const fakeTui: any = {
    requestRender() {},
    showOverlay() {
      overlayCalls += 1;
      return { hide() {}, setHidden() {}, isHidden() { return false; }, focus() {}, unfocus() {}, isFocused() { return true; }, getBounds() { return undefined; } };
    },
    setFocus() {},
  };
  const source: BoardTuiDataSource = {
    kind: "online",
    home: "/tmp/ws-close",
    boardInfo: null,
    openUrl: "http://board/?token=t",
    boardBaseUrl: "http://board",
    itemUrl: id => `http://board/?token=t${id ? `#item=${id}` : ""}`,
    fetchItems: async () => [],
    fetchTerminals: async () => ({ available: true, terminals: [] }),
    fetchWorkspaces: async () => ({ hostHome: "/tmp/ws-close", workspaces: ["/tmp/ws-close"] }),
    fetchFile: async () => ({ content: "" }),
    submitAnswers: async target => target,
    deliverItem: async target => target,
    sendTerminal: async () => undefined,
    interruptTerminal: async () => undefined,
    rmTerminal: async () => undefined,
    readTerminal: async () => ({ output: "" }),
    subscribe: () => () => undefined,
    close: () => undefined,
  };
  const stdout = { write: (chunk: string) => { writes.push(String(chunk)); return true; } } as unknown as NodeJS.WriteStream;
  const app = new BoardTuiApp(fakeTui as any, { source, home: "/tmp/ws-close", treeRoot: "t-root", stdout }, () => 80, () => 24);
  const item = createBoardItem({
    home: closeHome,
    title: "Close guard",
    replyTo: "t-root",
    fields: [parseFieldSpec("note:text:备注")],
    env: cleanupEnv(),
  });
  app.applyItems([item]);
  assert.ok(writes.some(entry => entry.includes("1 待决")), "open item updates the OSC title before closing");
  writes.length = 0;
  const overlayBefore = overlayCalls;
  app.markClosed();
  app.applyItems([{ ...item, status: "answered", delivery: { status: "delivered", target: "t-root", attempts: 1 } }]);
  app.applyTerminals([]);
  app.handleSourceEvent("items", { items: [{ ...item, status: "open" }] });
  app.setConnection("live");
  app.handleInput("o");
  app.handleInput("1");
  assert.equal(writes.length, 0, "closed app must not write titles or OSC sequences");
  assert.equal(overlayCalls, overlayBefore, "closed app must not open overlays");
});

test("board-link keeps the plain status block on a TTY with BOTS_BOARD_LINK_PLAIN=1 or a sub-40x10 terminal", {
  skip: process.platform === "win32" ? "PTY fallback covered by POSIX script" : false,
}, async t => {
  const scriptCheck = spawnSync("script", ["--version"], { encoding: "utf8", timeout: 3000 });
  const timeoutCheck = spawnSync("timeout", ["--version"], { encoding: "utf8", timeout: 3000 });
  if (scriptCheck.error || timeoutCheck.error) {
    t.skip("script/timeout utilities are unavailable");
    return;
  }
  const { home, fake } = fixture(t);
  const env = fake.env(cleanupEnv());
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const base = `http://127.0.0.1:${info.port}`;
  const health = async () => {
    const response = await fetch(`${base}/api/health`);
    return await response.json() as { activeSessions?: number };
  };
  const runPlain = async (label: string, sessionId: string, size: string, envPrefix: string): Promise<void> => {
    const [cols, rows] = size.split("x");
    const command = [
      `stty rows ${rows} cols ${cols}`,
      `${envPrefix}timeout --kill-after=1s 2s ${process.execPath} ${BIN} board --internal-link --home ${home} --internal-board-home ${home} --internal-session-id ${sessionId} --internal-parent-tab t-tab`,
    ].join(" ; ");
    const child = spawn("script", ["-q", "-c", command, "/dev/null"], {
      env: { ...env, TERM: "xterm-256color" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", chunk => { output += chunk.toString(); });
    child.stderr.on("data", chunk => { output += chunk.toString(); });
    const closed = new Promise<void>(resolvePromise => child.once("close", () => resolvePromise()));
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline && !output.includes("bots-board link active")) {
      await new Promise(resolvePromise => setTimeout(resolvePromise, 60));
    }
    await closed;
    const clean = output.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\x1b./g, "");
    assert.ok(clean.includes("bots-board link active"), `${label} should print plain status block: ${JSON.stringify(clean.slice(0, 400))}`);
    assert.ok(clean.includes("open:") && clean.includes("?token="), `${label} should include clickable token URL`);
    assert.ok(clean.includes("Ctrl+C or close this terminal"), `${label} should keep plain hint`);
    assert.equal(clean.includes("herdr-bots board"), false, `${label} must not enter the TUI`);
  };
  await runPlain("BOTS_BOARD_LINK_PLAIN=1", "plain-env", "100x30", "env BOTS_BOARD_LINK_PLAIN=1 ");
  await waitForHealthCount(health, 0, "plain env lease release");
  await runPlain("small terminal", "plain-small", "30x8", "");
  await waitForHealthCount(health, 0, "small terminal lease release");
});

async function waitForHealthCount(health: () => Promise<{ activeSessions?: number }>, expected: number, label: string): Promise<void> {
  const deadline = Date.now() + 5000;
  let last = -1;
  while (Date.now() < deadline) {
    last = (await health()).activeSessions ?? -1;
    if (last === expected) return;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 100));
  }
  assert.equal(last, expected, `${label} not reached`);
}

test("board-link launch arguments carry the parent Tab root for the Bot tree TUI", () => {
  const args = buildBoardLinkHcArgs({
    tabId: "t-tab-root",
    home: "/tmp/ws",
    hostHome: "/tmp/ws",
    boardUrl: "http://127.0.0.1:4317",
    bot: "echoer",
    sessionId: "session-1",
  });
  assert.ok(args.includes("--internal-link"));
  assert.equal(args[args.indexOf("--internal-parent-tab") + 1], "t-tab-root");
  assert.ok(args.includes("parent_tab=t-tab-root"));
  assert.ok(args.includes("kind=board-link"));
  assert.ok(args.includes("session_id=session-1"));
  assert.equal(args.some(arg => arg.includes("token")), false, "board token must not become a label or argument");
});

test("packaged session rules, coordinator template and bots manual stay aligned with the inbox TUI split", () => {
  const assets = join(PACKAGE_ROOT, "assets");
  const bundled = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets");
  const rules = readFileSync(join(assets, "session-rules.md"), "utf8");
  const coordinator = readFileSync(join(assets, "templates", "coordinator", "AGENTS.md"), "utf8");
  assert.ok(rules.includes("bots inbox ls/show/reply"), "session rules must point non-TTY agents at scriptable subcommands");
  assert.equal(rules.includes("(use `bots inbox` when no browser is available)"), false);
  assert.ok(coordinator.includes("bots inbox ls/show/reply"), "coordinator template must point non-TTY agents at scriptable subcommands");
  assert.ok(coordinator.includes("bare `bots inbox` opens the interactive TUI in a terminal"));
  assert.equal(readFileSync(join(bundled, "session-rules.md"), "utf8"), rules);
  assert.equal(readFileSync(join(bundled, "templates", "coordinator", "AGENTS.md"), "utf8"), coordinator);
  assert.match(BOTS_SKILL_MANUAL, /POST \/api\/terminals\/send[^\n]*hc send`\.$/m);
});

test("BoardTuiApp header renders tokenized OSC 8 clickable links without exposing raw token or plain http text", () => {
  const fakeTui = {
    requestRender() { /* noop */ },
    showOverlay() { return { hide() { /* noop */ } }; },
    setFocus() { /* noop */ },
  };
  const openUrl = "http://100.88.127.96:4317/?token=secret-token-123";
  const makeSource = (online: boolean): BoardTuiDataSource => ({
    kind: online ? "online" : "offline",
    home: "/tmp/ws",
    boardInfo: null,
    openUrl: online ? openUrl : null,
    boardBaseUrl: online ? "http://100.88.127.96:4317" : null,
    itemUrl: id => (online ? `${openUrl}${id ? `#item=${id}` : ""}` : null),
    fetchItems: async () => [],
    fetchTerminals: async () => ({ available: online, terminals: [] }),
    fetchWorkspaces: async () => ({ hostHome: "/tmp/ws", workspaces: ["/tmp/ws"] }),
    fetchFile: async () => ({ content: "" }),
    submitAnswers: async target => target,
    deliverItem: async target => target,
    sendTerminal: async () => undefined,
    interruptTerminal: async () => undefined,
    rmTerminal: async () => undefined,
    readTerminal: async () => ({ output: "" }),
    subscribe: () => () => undefined,
    close: () => undefined,
  });

  const onlineApp = new BoardTuiApp(fakeTui as any, { source: makeSource(true), home: "/tmp/ws", treeRoot: null }, () => 120, () => 24);
  const headerLine = onlineApp.render(120)[0];
  assert.ok(headerLine.includes(`\x1b]8;;${openUrl}\x1b\\`), `expected OSC 8 target with token, got: ${JSON.stringify(headerLine)}`);
  const visible = stripAnsiEscapes(headerLine);
  assert.ok(visible.includes("↗ 100.88.127.96:4317"), `expected host link label, got: ${visible}`);
  assert.equal(visible.includes("secret-token-123"), false, "visible header text must not print the raw token");
  assert.equal(visible.includes("http://"), false, "visible header label must avoid plain http:// so terminal regex matchers do not hijack OSC 8");

  const offlineApp = new BoardTuiApp(fakeTui as any, { source: makeSource(false), home: "/tmp/ws", treeRoot: null }, () => 120, () => 24);
  const offlineHeader = stripAnsiEscapes(offlineApp.render(120)[0]);
  assert.ok(offlineHeader.includes("未连接看板"));
});
