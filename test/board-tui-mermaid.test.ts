import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BoardTuiApp } from "../dist/board/tui/index.js";
import type { BoardTuiDataSource } from "../dist/board/tui/data.js";
import { PreviewModal } from "../dist/board/tui/modals-text.js";
import {
  ACTIVITY_MERMAID_MAX_EVENTS,
  ACTIVITY_MERMAID_MAX_PARTICIPANTS,
  buildActivityMermaid,
  hasMermaidFence,
  renderMarkdownPreviewLines,
  renderMermaidToTerminalLines,
  splitMermaidFences,
} from "../dist/board/tui/mermaid.js";
import { stripAnsiEscapes } from "../dist/board/tui/state.js";
import { visibleWidth } from "../dist/board/tui/pi-tui.js";

function delay(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

async function waitFor<T>(fn: () => T | Promise<T>, predicate: (value: T) => boolean, timeoutMs = 4000, label = "condition"): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await delay(40);
    last = await fn();
  }
  assert.ok(predicate(last), `${label} not met; last=${JSON.stringify(last).slice(0, 600)}`);
  return last;
}

function makeTerminal(address: string, extra: Record<string, unknown> = {}) {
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
    title: String(overrides.title ?? `Item ${id}`),
    summary: "",
    scope: null,
    replyTo: (overrides.replyTo as string | null) ?? null,
    bot: null,
    team: null,
    role: null,
    runId: null,
    status: (overrides.status as "open" | "answered") ?? "open",
    fields: [],
    files: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    delivery: (overrides.delivery as Record<string, unknown>) ?? { status: "pending", target: null, attempts: 0 },
    answers: overrides.answers,
    ...overrides,
  };
}

function makeSource(home: string): BoardTuiDataSource {
  return {
    kind: "online",
    home,
    boardInfo: null,
    openUrl: "http://board/?token=t",
    boardBaseUrl: "http://board",
    itemUrl: id => `http://board/?token=t${id ? `#item=${id}` : ""}`,
    fetchItems: async () => [],
    fetchTerminals: async () => ({ available: true, terminals: [] }),
    fetchWorkspaces: async () => ({ hostHome: home, workspaces: [home] }),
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
}

test("buildActivityMermaid covers dispatch, state changes, blocked, ask, reply, radio and interrupt with bounded safe output", () => {
  const home = "/tmp/ws-mermaid";
  const terminals = [
    makeTerminal("t-tab", { name: "tab", group: "working", workspace: home }),
    makeTerminal("t-bot", { name: "bot/子代理", parent: "t-tab", group: "needs_attention", status: "blocked", workspace: home }),
  ];
  const items = [
    makeItem("q-1", home, { title: "选择 <方案>", replyTo: "t-bot", status: "open" }),
    makeItem("q-2", home, { title: "已答", replyTo: "t-bot", status: "answered", delivery: { status: "delivered", target: "t-bot", attempts: 1 } }),
  ];
  const entries = [
    { id: 1, at: "2026-01-01T00:00:00Z", kind: "terminal" as const, text: "子终端创建 bot/子代理 (t-bot) · 父 t-tab", ref: { type: "terminal" as const, id: "t-bot" } },
    { id: 2, at: "2026-01-01T00:00:01Z", kind: "terminal" as const, text: "状态切变 bot/子代理: working → blocked", ref: { type: "terminal" as const, id: "t-bot" } },
    { id: 3, at: "2026-01-01T00:00:02Z", kind: "radio" as const, text: "对讲机发送 → bot/子代理: 第一行; 忽略\n第二行 \"引号\" #tag", ref: { type: "terminal" as const, id: "t-bot" } },
    { id: 4, at: "2026-01-01T00:00:03Z", kind: "radio" as const, text: "温和中断 → bot/子代理", ref: { type: "terminal" as const, id: "t-bot" } },
    { id: 5, at: "2026-01-01T00:00:04Z", kind: "card" as const, text: "卡片创建 #q-1 选择 <方案>", ref: { type: "item" as const, id: "q-1" } },
    { id: 6, at: "2026-01-01T00:00:05Z", kind: "delivery" as const, text: "[BOARD_REPLY] 已提交 #q-2", ref: { type: "item" as const, id: "q-2" } },
    { id: 7, at: "2026-01-01T00:00:06Z", kind: "delivery" as const, text: "[BOARD_REPLY] 投递成功 #q-2 → t-bot", ref: { type: "item" as const, id: "q-2" } },
  ];
  const source = buildActivityMermaid(entries, terminals, items);
  const lines = source.split("\n");
  assert.equal(lines[0], "sequenceDiagram");
  assert.match(source, /participant T1 as tab/);
  assert.match(source, /participant U as 用户/);
  assert.match(source, /participant B as 看板/);
  assert.match(source, /派发 bot\/子代理/);
  assert.match(source, /阻塞 状态 working → blocked/);
  assert.match(source, /插话 第一行； 忽略 第二行 '引号' ＃tag/);
  assert.match(source, /中断/);
  assert.match(source, /bots ask ＃q-1 选择 方案/);
  assert.match(source, /\[BOARD_REPLY\] 已提交 ＃q-2/);
  assert.match(source, /\[BOARD_REPLY\] 投递成功 ＃q-2/);
  for (const line of lines.slice(1)) {
    assert.ok(/^  (?:participant [A-Z]\d* as .+|[A-Z]\d*->>[A-Z]\d*: .+)$/.test(line), `invalid sequence line: ${JSON.stringify(line)}`);
  }
  assert.equal(lines.slice(1).some(line => line.includes(";")), false, "semicolons must be neutralized");
  assert.equal(source.includes("<方案>"), false, "angle brackets must be stripped");
  assert.equal(lines.filter(line => line.includes("->>")).length <= ACTIVITY_MERMAID_MAX_EVENTS, true);

  const empty = buildActivityMermaid([], [], []);
  assert.match(empty, /^sequenceDiagram\n/);
  assert.match(empty, /暂无动态事件/);
});

test("buildActivityMermaid bounds participants and events and keeps recent active participants", () => {
  const home = "/tmp/ws-mermaid-bounded";
  const terminals = Array.from({ length: 20 }, (_, index) =>
    makeTerminal(`t-${index}`, { name: `agent-${index}`, group: "idle", workspace: home }));
  const entries = Array.from({ length: 60 }, (_, index) => {
    const terminal = terminals[index % terminals.length];
    return {
      id: index + 1,
      at: `2026-01-01T00:00:${String(index).padStart(2, "0")}Z`,
      kind: "radio" as const,
      text: `对讲机发送 → ${terminal.name}: message ${index}`,
      ref: { type: "terminal" as const, id: terminal.address },
    };
  });
  const source = buildActivityMermaid(entries, terminals, []);
  const lines = source.split("\n");
  const participants = lines.filter(line => line.startsWith("  participant "));
  const messages = lines.filter(line => line.includes("->>"));
  assert.ok(participants.length <= ACTIVITY_MERMAID_MAX_PARTICIPANTS, `participants=${participants.length}`);
  assert.ok(messages.length <= ACTIVITY_MERMAID_MAX_EVENTS, `messages=${messages.length}`);
  assert.equal(messages.length, ACTIVITY_MERMAID_MAX_EVENTS);
  assert.match(source, /message 59/);
  assert.equal(source.includes("message 0\n"), false, "oldest events should be truncated");
  assert.match(source, /participant X as 其他/);
});

test("renderMermaidToTerminalLines renders ANSI box art and degrades safely for invalid, empty and over-wide input", async () => {
  const source = "sequenceDiagram\n  participant U as 用户\n  participant B as Bot\n  U->>B: bots ask\n  B-->>U: [BOARD_REPLY]";
  const lines = await renderMermaidToTerminalLines(source, 80);
  const joined = lines.join("\n");
  assert.ok(joined.includes("\x1b["), "rendered lines should include restrained ANSI styling");
  assert.match(joined, /[┌│└├─]/);
  assert.match(joined, /用户/);
  assert.match(joined, /bots ask/);
  assert.match(joined, /\[BOARD_REPLY\]/);

  const invalid = await renderMermaidToTerminalLines("this is definitely not mermaid\nsecond line", 60);
  const invalidPlain = stripAnsiEscapes(invalid.join("\n"));
  assert.match(invalidPlain, /Mermaid/);
  assert.match(invalidPlain, /回退原文/);
  assert.match(invalidPlain, /this is definitely not mermaid/);
  assert.match(invalidPlain, /second line/);

  const empty = await renderMermaidToTerminalLines("   \n ", 40);
  assert.match(stripAnsiEscapes(empty.join("\n")), /回退原文/);

  const wide = await renderMermaidToTerminalLines(
    "sequenceDiagram\n  participant A as 一个很长很长很长的参与者名称\n  participant B as 另一个很长很长很长的参与者名称\n  A->>B: 这是一条很长很长很长很长的消息内容",
    20,
  );
  const widePlain = stripAnsiEscapes(wide.join("\n"));
  assert.match(widePlain, /回退原文/);
  assert.match(widePlain, /图形宽度/);
  for (const line of wide) {
    assert.ok(visibleWidth(line) <= 20, `fallback line over width: ${JSON.stringify(stripAnsiEscapes(line))}`);
  }
});

test("markdown preview pipeline detects mermaid fences and renders mixed markdown blocks", async () => {
  const plain = "# 标题\n\n- 普通列表\n";
  assert.equal(hasMermaidFence(plain), false);
  assert.deepEqual(splitMermaidFences(plain), [{ kind: "markdown", text: plain }]);
  const mixed = "# 图表\n\n说明文字\n\n```mermaid\nsequenceDiagram\n  participant U as 用户\n  participant B as Bot\n  U->>B: bots ask\n```\n\n- 结尾\n";
  assert.equal(hasMermaidFence(mixed), true);
  const segments = splitMermaidFences(mixed);
  assert.deepEqual(segments.map(segment => segment.kind), ["markdown", "mermaid", "markdown"]);
  assert.match(segments[1].text, /sequenceDiagram/);
  const rendered = await renderMarkdownPreviewLines(mixed, 80);
  const plainOut = stripAnsiEscapes(rendered.join("\n"));
  assert.match(plainOut, /# 图表/);
  assert.match(plainOut, /说明文字/);
  assert.match(plainOut, /用户/);
  assert.match(plainOut, /bots ask/);
  assert.match(plainOut, /- 结尾/);

  const broken = "前文\n\n```mermaid\nnot valid mermaid at all\n```\n\n后文\n";
  const fallback = stripAnsiEscapes((await renderMarkdownPreviewLines(broken, 70)).join("\n"));
  assert.match(fallback, /前文/);
  assert.match(fallback, /回退原文/);
  assert.match(fallback, /not valid mermaid at all/);
  assert.match(fallback, /后文/);
});

test("mermaid markdown preview strips terminal ANSI/OSC sequences from body and fallback source", async () => {
  const oscTitle = "\x1b]0;EVIL-TITLE\x07";
  const oscClipboard = "\x1b]52;c;ZGluZ2Vy\x07";
  const csiColor = "\x1b[31m红字\x1b[0m";
  const mixed = `# 标题\n\n${oscTitle}${csiColor}可见正文\n\n\`\`\`mermaid\nsequenceDiagram\n  participant U as 用户\n  U->>U: ok\n\`\`\`\n`;
  const rendered = await renderMarkdownPreviewLines(mixed, 80);
  const rawRendered = rendered.join("\n");
  assert.equal(rawRendered.includes("\x1b]0;EVIL-TITLE"), false, "OSC title must be stripped from markdown body");
  assert.equal(rawRendered.includes("\x1b[31m"), false, "CSI color must be stripped from markdown body");
  assert.match(stripAnsiEscapes(rawRendered), /可见正文/);
  assert.match(stripAnsiEscapes(rawRendered), /用户/);

  const broken = `前文\n\n\`\`\`mermaid\n${oscClipboard}not valid mermaid at all\n\`\`\`\n`;
  const fallback = await renderMarkdownPreviewLines(broken, 80);
  const rawFallback = fallback.join("\n");
  assert.equal(rawFallback.includes("\x1b]52;c;"), false, "OSC clipboard must be stripped from fallback source");
  const plainFallback = stripAnsiEscapes(rawFallback);
  assert.match(plainFallback, /回退原文/);
  assert.match(plainFallback, /not valid mermaid at all/);

  const direct = await renderMermaidToTerminalLines(`${oscTitle}not valid mermaid`, 60);
  assert.equal(direct.join("\n").includes("\x1b]0;EVIL-TITLE"), false);
  assert.match(stripAnsiEscapes(direct.join("\n")), /not valid mermaid/);
});

test("BoardTuiApp toggles the activity feed to Mermaid, scrolls, refreshes on scope/SSE changes and returns to list navigation", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-mermaid-app-"));
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const fakeTui: any = {
    requestRender() {},
    showOverlay() {
      return { hide() {}, setHidden() {}, isHidden() { return false; }, focus() {}, unfocus() {}, isFocused() { return true; }, getBounds() { return undefined; } };
    },
    setFocus() {},
  };
  const app = new BoardTuiApp(fakeTui, { source: makeSource(home), home, treeRoot: null, initialScope: "workspace" }, () => 100, () => 24);
  app.setConnection("live");
  const baseTerminals = [
    makeTerminal("t-root", { name: "root", group: "working", workspace: home }),
    makeTerminal("t-bot", { name: "bot", parent: "t-root", group: "working", workspace: home }),
  ];
  app.applyTerminals(baseTerminals);
  app.applyItems([makeItem("q-first", home, { title: "首张卡片", replyTo: "t-bot" })]);
  for (let index = 0; index < 14; index += 1) {
    const next = index % 2 === 0 ? "idle" : "working";
    app.applyTerminals(baseTerminals.map(terminal => terminal.address === "t-bot" ? { ...terminal, group: next } : terminal));
  }
  app.applyTerminals([
    ...baseTerminals.map(terminal => terminal.address === "t-bot" ? { ...terminal, group: "needs_attention", status: "blocked" } : terminal),
    makeTerminal("t-new", { name: "新终端", parent: "t-root", group: "idle", workspace: home }),
  ]);

  app.handleInput("3");
  const listScreen = app.render(100).join("\n");
  assert.match(listScreen, /动态/);
  assert.match(listScreen, /g 切图\/列表/);
  assert.match(listScreen, /状态切变/);

  app.handleInput("g");
  const diagramScreen = await waitFor(
    () => app.render(100).join("\n"),
    screen => screen.includes("Mermaid 时序图") && /[┬┴├┤]/.test(screen) && screen.includes("root"),
    5000,
    "feed diagram renders",
  );
  assert.match(diagramScreen, /g 切图\/列表/);
  assert.equal(/Mermaid 渲染失败/.test(diagramScreen), false);

  const firstPage = app.render(100).join("\n");
  app.handleInput("j");
  const afterJ = app.render(100).join("\n");
  assert.notEqual(afterJ, firstPage, "j scrolls the diagram viewport");
  app.handleInput("\x1b[F");
  const lastPage = app.render(100).join("\n");
  assert.notEqual(lastPage, afterJ, "End jumps to the bottom of the diagram");
  app.handleInput("\x1b[H");
  const homePage = app.render(100).join("\n");
  assert.equal(homePage, firstPage, "Home returns to the top of the diagram");
  app.handleInput(" "); // space pages down
  assert.notEqual(app.render(100).join("\n"), homePage);

  // Scope cycling refreshes the diagram and shows the new scope label.
  app.handleInput("w");
  const allScope = await waitFor(
    () => app.render(100).join("\n"),
    screen => screen.includes("范围: 全部工作区") && screen.includes("Mermaid 时序图"),
    4000,
    "scope switched to all",
  );
  assert.match(allScope, /Mermaid 时序图/);
  app.handleInput("w");
  const treeScope = await waitFor(
    () => app.render(100).join("\n"),
    screen => screen.includes("范围: 本树") && screen.includes("暂无动态事件"),
    4000,
    "scope switched to empty tree scope",
  );
  assert.match(treeScope, /暂无动态事件/);
  app.handleInput("w");
  await waitFor(
    () => app.render(100).join("\n"),
    screen => screen.includes("范围: 本工作区") && /[┬┴├┤]/.test(screen),
    4000,
    "scope returned to workspace diagram",
  );

  // Incoming SSE-style item updates rebuild the graph automatically.
  app.applyItems([makeItem("q-new", home, { title: "SSE新增卡片", replyTo: "t-bot" }), makeItem("q-first", home, { title: "首张卡片", replyTo: "t-bot" })]);
  const refreshed = await waitFor(
    () => {
      app.handleInput("\x1b[F");
      return app.render(100).join("\n");
    },
    screen => screen.includes("SSE新增卡片"),
    5000,
    "new SSE event refreshes diagram",
  );
  assert.match(refreshed, /SSE新增卡片/);

  // Narrow terminals show a clear hint without overflowing.
  const narrow = app.render(40);
  assert.match(narrow.join("\n"), /56/);
  await waitFor(() => app.render(100).join("\n"), screen => /[┬┴├┤]/.test(screen), 4000, "wide render restores diagram");

  // Switching back keeps list navigation and Enter jump-to-item.
  app.handleInput("g");
  const backList = app.render(100).join("\n");
  assert.match(backList, /g 切图\/列表/);
  assert.match(backList, /\d\d:\d\d:\d\d/);
  assert.equal(/Mermaid 时序图/.test(backList), false);
  app.handleInput("\r");
  await waitFor(() => app.render(100).join("\n"), screen => screen.includes("收件箱"), 2000, "Enter jumps from feed list to card");
  app.markClosed();
});

test("BoardTuiApp refreshes the feed diagram after view switches, away SSE updates and scope changes without staying loading", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-mermaid-away-"));
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fakeTui: any = { requestRender() {}, showOverlay() { return { hide() {} }; }, setFocus() {} };
  const app = new BoardTuiApp(fakeTui, { source: makeSource(home), home, treeRoot: null, initialScope: "workspace" }, () => 100, () => 24);
  app.setConnection("live");
  const baseTerminals = [
    makeTerminal("t-root", { name: "root", group: "working", workspace: home }),
    makeTerminal("t-bot", { name: "bot", parent: "t-root", group: "working", workspace: home }),
  ];
  app.applyTerminals(baseTerminals);
  app.applyItems([makeItem("q-initial", home, { title: "初始卡片", replyTo: "t-bot" })]);
  app.applyTerminals([
    ...baseTerminals.map(terminal => terminal.address === "t-bot" ? { ...terminal, group: "needs_attention", status: "blocked" } : terminal),
    makeTerminal("t-child", { name: "子终端", parent: "t-bot", group: "idle", workspace: home }),
  ]);
  app.applyItems([makeItem("q-away", home, { title: "离开期间新卡", replyTo: "t-bot" }), makeItem("q-initial", home, { title: "初始卡片", replyTo: "t-bot" })]);

  app.handleInput("3");
  app.handleInput("g");
  app.handleInput("1"); // leave the diagram view while the async render is still in flight
  app.applyTerminals([
    ...baseTerminals.map(terminal => terminal.address === "t-bot" ? { ...terminal, group: "working" } : terminal),
    makeTerminal("t-child", { name: "子终端", parent: "t-bot", group: "idle", workspace: home }),
  ]);
  app.handleInput("w"); // scope switches while away from the feed view
  await delay(80);
  app.handleInput("3");
  const refreshed = await waitFor(
    () => app.render(100).join("\n"),
    screen => screen.includes("范围: 全部工作区") && screen.includes("离开期间新卡") && /[┬┴├┤]/.test(screen) && !screen.includes("正在渲染 Mermaid"),
    5000,
    "return to feed refreshes after away SSE and scope change",
  );
  assert.equal(/正在渲染 Mermaid/.test(refreshed), false);

  // Leave and return immediately while a fresh render is still pending.
  app.handleInput("2");
  app.applyItems([makeItem("q-now", home, { title: "返回后新卡", replyTo: "t-bot" }), makeItem("q-initial", home, { title: "初始卡片", replyTo: "t-bot" })]);
  app.handleInput("3");
  const returned = await waitFor(
    () => app.render(100).join("\n"),
    screen => screen.includes("返回后新卡") && /[┬┴├┤]/.test(screen) && !screen.includes("正在渲染 Mermaid"),
    5000,
    "immediate return after away update does not stick on loading",
  );
  assert.equal(/正在渲染 Mermaid/.test(returned), false);
  app.markClosed();
});

test("BoardTuiApp diagram view shows an empty-state message without loading a diagram", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-mermaid-empty-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fakeTui: any = { requestRender() {}, showOverlay() { return { hide() {} }; }, setFocus() {} };
  const app = new BoardTuiApp(fakeTui, { source: makeSource(root), home: root, treeRoot: null, initialScope: "workspace" }, () => 80, () => 24);
  app.setConnection("live");
  app.handleInput("3");
  app.handleInput("g");
  const screen = app.render(80).join("\n");
  assert.match(screen, /Mermaid 时序图/);
  assert.match(screen, /暂无动态事件/);
  app.markClosed();
});

test("PreviewModal renders mermaid fences in markdown attachments, falls back on broken syntax and guards stale loads", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-preview-mermaid-"));
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let renders = 0;
  const fakeTui: any = { requestRender() { renders += 1; }, showOverlay() { return { hide() {} }; }, setFocus() {} };

  const markdown = "# 架构\n\n```mermaid\nsequenceDiagram\n  participant U as 用户\n  participant B as Bot\n  U->>B: bots ask\n```\n\n说明正文\n";
  const modal = new PreviewModal(
    fakeTui,
    () => undefined,
    { title: "附件预览 #q-md", files: ["chart.md"], loadFile: async () => ({ content: markdown }) },
    () => 24,
  );
  const screen = await waitFor(
    () => modal.render(100).join("\n"),
    output => /[┬┴├┤]/.test(output) && output.includes("用户") && output.includes("bots ask"),
    5000,
    "mermaid preview renders box art",
  );
  const plain = stripAnsiEscapes(screen);
  assert.match(plain, /# 架构/);
  assert.match(plain, /说明正文/);
  assert.equal(/正在渲染 Mermaid/.test(plain), false);
  modal.dispose();

  const broken = new PreviewModal(
    fakeTui,
    () => undefined,
    { title: "附件预览 #q-broken", files: ["broken.md"], loadFile: async () => ({ content: "# 坏图\n\n```mermaid\nnot valid mermaid at all\n```\n" }) },
    () => 24,
  );
  const brokenScreen = await waitFor(
    () => stripAnsiEscapes(broken.render(100).join("\n")),
    output => output.includes("回退原文") && output.includes("not valid mermaid at all"),
    5000,
    "broken mermaid preview falls back to source",
  );
  assert.match(brokenScreen, /# 坏图/);
  assert.match(brokenScreen, /Mermaid/);
  broken.dispose();

  // Switching files discards the slower previous async render result.
  let releaseFirst: ((value: { content: string }) => void) | null = null;
  const switched = new PreviewModal(
    fakeTui,
    () => undefined,
    {
      title: "附件预览 #q-switch",
      files: ["first.md", "second.md"],
      loadFile: path => path === "first.md"
        ? new Promise(resolvePromise => { releaseFirst = resolvePromise; })
        : Promise.resolve({ content: "# 第二个文件\n\n普通内容\n" }),
    },
    () => 24,
  );
  await waitFor(() => typeof releaseFirst, value => value === "function", 2000, "first load started");
  switched.handleInput("]");
  await waitFor(
    () => stripAnsiEscapes(switched.render(100).join("\n")),
    output => output.includes("第二个文件"),
    3000,
    "second file renders",
  );
  releaseFirst!({ content: "# 第一个文件\n\n```mermaid\nsequenceDiagram\n  participant A as 旧图\n  A->>A: 旧事件\n```\n" });
  await delay(80);
  const afterSwitch = stripAnsiEscapes(switched.render(100).join("\n"));
  assert.match(afterSwitch, /第二个文件/);
  assert.equal(afterSwitch.includes("第一个文件"), false, "stale first file content must not overwrite second file");
  switched.dispose();

  const beforeDispose = renders;
  const disposed = new PreviewModal(
    fakeTui,
    () => undefined,
    { title: "附件预览 #q-dispose", files: ["chart.md"], loadFile: async () => ({ content: markdown }) },
    () => 24,
  );
  void disposed.render(100);
  disposed.dispose();
  await delay(80);
  assert.ok(renders >= beforeDispose);
  assert.equal(disposed.render(100).length > 0, true, "disposed modal remains renderable without throwing");
});
