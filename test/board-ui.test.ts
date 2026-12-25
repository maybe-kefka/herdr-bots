import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { cursorScrollTop, resolveFollowAfterScroll } from "../dist/core/terminal-scroll.js";

const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const boardUi = join(PACKAGE_ROOT, "src", "board-ui");
const readSource = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");

function escapeUnicode(text: string): string {
  return [...text].map(ch => (ch.codePointAt(0)! > 0x7f ? `\\u${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` : ch)).join("");
}

function cssRuleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
}

test("board UI builds into the packaged offline static assets without old handwritten copies", () => {
  assert.equal(existsSync(join(PACKAGE_ROOT, "assets", "board")), false, "assets/board must be removed");
  for (const file of ["index.html", "app.js", "styles.css"]) {
    assert.equal(existsSync(join(bundledDir, file)), true, `${file} must be built into ${bundledDir}`);
  }
  const html = readFileSync(join(bundledDir, "index.html"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");

  assert.match(html, /<title>herdr-bots board<\/title>/);
  assert.match(html, /href="\/styles\.css"/);
  assert.match(html, /src="\/app\.js"/);
  assert.equal(/<script(?![^>]*src=)/.test(html), false, "index.html must not use inline scripts");
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, "no external HTML resources");
  assert.doesNotMatch(css, /@import\s+url\(\s*["']?https?:/i, "no remote CSS imports");
  assert.doesNotMatch(css, /url\(\s*["']?https?:/i, "no remote CSS resources");
  assert.doesNotMatch(css, /\/home\/[^/\s]+\/|\/Users\/[^/\s]+\/|\/tmp\/|file:\/\//, "built CSS must not leak local absolute paths");
  assert.doesNotMatch(js, /\/home\/[^/\s]+\/|\/Users\/[^/\s]+\/|\/tmp\/|file:\/\//, "built JS must not leak local absolute paths");

  for (const marker of [
    'new EventSource("/api/events")', "/api/terminals", "/api/terminals/read", "/api/terminals/kill",
    "/api/terminals/rm", "/api/terminals/interrupt", "/api/terminals/transcript", "/api/items/submit",
    "/api/items/file", "/api/items/deliver", "/api/workspaces",
    "hc attach ", "window.location.hash", "item=", "delivery_failed", "multiselect", "boolean",
    "submit", "xterm", "disableStdin", "proposeDimensions", ".xterm", "摘要", "交互终端", "只读终端",
    "isError", "durationMs", "compaction",
  ]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)), `app.js missing ${marker}`);
  }
  assert.ok(js.length > 200_000, "bundle should include Preact, xterm and marked");
  for (const file of ["main.tsx", "app/App.tsx", "shared/ui/MarkdownView.tsx"]) {
    const source = readSource(file);
    assert.equal(/dangerouslySetInnerHTML/.test(source), false, `${file} must not inject unsanitized HTML`);
  }
  assert.equal(/\bimport\s+.+\s+from\s+["']/.test(js), false, "bundle must be self-contained with no ESM imports");
  assert.equal(/\brequire\(["']/.test(js), false, "browser bundle must not require third-party modules");

  for (const marker of [
    ".c-shell", ".c-sidebar", ".c-inbox-split", ".c-focus-pane", ".c-inline-file-pane",
    ".kanban-4col", ".tcard", ".inspector", ".md-doc", ".field-group", ":focus-visible",
    ".multi-option", ".bool-row", ".select-control", ".textarea-control", ".xterm",
    ".terminal-transcript-panel", ".transcript-tool", ".transcript-compaction",
  ]) {
    assert.ok(css.includes(marker), `styles.css missing ${marker}`);
  }
  assert.match(css, /\/\*! tailwindcss v4/, "styles.css must be compiled by Tailwind CSS v4");
  assert.match(css, /@layer utilities/, "Tailwind utilities layer must be emitted");
  assert.equal(css.includes(".proto-corner"), false, "prototype-only demo switcher must not ship");
  assert.equal(css.includes(".proto-pill"), false);

  const check = spawnSync(process.execPath, ["--check", join(bundledDir, "app.js")], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
});

test("board UI direct-link highlight stays restrained without residual frames", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const inboxCss = readSource("widgets/inbox-workspace/inbox-workspace.css");
  const appSource = readSource("app/App.tsx");
  const rowSource = readSource("entities/ask-item/ui.tsx");

  assert.equal(/c-focus-inner[^\n]*anchor-highlight/.test(rowSource + appSource), false);
  assert.equal(/c-focus-inner[^\n]*anchor-highlight/.test(js), false, "bundled app.js must not attach anchor-highlight to c-focus-inner");
  const focusInner = cssRuleBody(css, ".c-focus-inner");
  assert.ok(focusInner, ".c-focus-inner rule must exist");
  assert.doesNotMatch(focusInner, /\b(?:box-shadow|border)\s*:/, ".c-focus-inner must not draw a border or box-shadow");
  assert.equal(/\.c-focus-inner[^{}]*anchor-highlight|anchor-highlight[^{}]*\.c-focus-inner/.test(css), false);

  const flashKeyframes = /@keyframes\s+anchorFlash\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  assert.ok(flashKeyframes, "anchorFlash keyframes must exist");
  assert.doesNotMatch(flashKeyframes, /\b(?:box-shadow|border(?:-[a-z]+)?)\s*:/, "anchorFlash must not draw borders or box-shadows");
  assert.match(flashKeyframes, /100%\s*\{[^}]*\bopacity\s*:\s*0(?:\.0+)?\s*;/, "anchorFlash must fully fade to zero at 100%");

  const anchorRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes("anchor-highlight"));
  assert.ok(anchorRules.some(([, selector, body]) => selector.includes(".c-triage-row.anchor-highlight") && /animation\s*:\s*anchorFlash\b/.test(body)));
  for (const [, selector, body] of anchorRules) {
    assert.doesNotMatch(body, /\b(?:box-shadow|border(?:-[a-z]+)?)\s*:/, `anchor-highlight rule must not add frame styles: ${selector.trim()}`);
    assert.doesNotMatch(body, /\b(?:forwards|both)\b/, `anchor-highlight rule must not hold a residual end state: ${selector.trim()}`);
    assert.doesNotMatch(body, /--accent\b(?!-)/, `anchor-highlight rule must not hard-code a frame accent: ${selector.trim()}`);
  }
  // Selection is a neutral navigation state in the monochrome attention hierarchy.
  const activeRule = cssRuleBody(css, ".c-triage-row.active");
  assert.match(activeRule, /box-shadow\s*:\s*inset\s+2\.5px\s+0\s+0\s+var\(--ink-secondary\)/);
  assert.match(activeRule, /background\s*:\s*var\(--bg-hover\)/);
  assert.doesNotMatch(inboxCss, /\.c-triage-row\.active\s*\{[^}]*--accent/);

  assert.match(rowSource, /c-triage-row[^\n]*anchor-highlight/, "inbox row must still receive anchor-highlight");
  assert.match(appSource, /parseHashItem\(\)/, "hash item parsing must remain");
  assert.match(appSource, /setView\(nextView\)/, "direct-link view switching must remain");
});

test("board UI terminal drawer and brand header keep their refined layout contracts", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const drawerCss = readSource("widgets/terminal-drawer/terminal-drawer.css");
  const interactiveCss = readSource("features/terminal-interactive/terminal-interactive.css");
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const sidebarSource = readSource("widgets/sidebar/Sidebar.tsx");
  const sidebarCss = readSource("widgets/sidebar/sidebar.css");
  const tokensCss = readSource("app/styles/tokens.css");

  const wrapRule = cssRuleBody(css, ".terminal-surface-wrap");
  assert.match(wrapRule, /padding\s*:\s*12px 12px 16px 14px/, "terminal wrapper owns the drawer padding");
  assert.match(wrapRule, /background\s*:\s*#0c1017/, "terminal wrapper keeps the dark surface");
  assert.match(wrapRule, /overflow\s*:\s*auto/, "terminal wrapper scrolls overflow");
  assert.match(wrapRule, /overflow-x\s*:\s*auto/, "terminal wrapper must allow horizontal scrolling");
  assert.match(wrapRule, /overflow-y\s*:\s*auto/, "terminal wrapper must allow vertical scrolling");
  assert.match(wrapRule, /-webkit-overflow-scrolling\s*:\s*touch/);
  const hostRule = cssRuleBody(css, ".terminal-surface");
  assert.match(hostRule, /padding\s*:\s*0/);
  assert.match(hostRule, /margin\s*:\s*0/);
  assert.match(hostRule, /width\s*:\s*100%/);
  assert.match(hostRule, /height\s*:\s*100%/);
  assert.match(hostRule, /text-spacing-trim\s*:\s*space-all/);
  assert.match(viewportSource, /class="terminal-surface-wrap"/);
  assert.match(viewportSource, /class="terminal-surface"/);
  assert.match(engineSource, /fontSize:\s*13\b/);
  assert.match(engineSource, /lineHeight:\s*1\.4\b/);
  assert.match(engineSource, /"Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei"/);
  const fontFamily = /fontFamily:\s*'([^']+)'/.exec(engineSource)?.[1]?.trim() ?? "";
  assert.ok(fontFamily, "xterm fontFamily must be declared");
  assert.equal(/^ui-monospace\b/.test(fontFamily), false, "xterm fontFamily must not put ui-monospace before real monospace fonts");
  assert.match(fontFamily, /"DejaVu Sans Mono"/);
  assert.match(fontFamily, /"Liberation Mono"/);
  assert.match(fontFamily, /"Noto Sans Mono CJK SC"/);
  assert.match(fontFamily, /\bmonospace$/);
  assert.match(engineSource, /rescaleOverlappingGlyphs:\s*true/);
  const fontMono = /--font-mono:\s*([^;]+);/.exec(tokensCss)?.[1]?.trim() ?? "";
  assert.ok(fontMono, "--font-mono must be declared");
  assert.equal(/^ui-monospace\b/.test(fontMono), false);
  assert.match(fontMono, /"DejaVu Sans Mono"/);
  assert.match(fontMono, /"Noto Sans Mono CJK SC"/);
  assert.match(fontMono, /\bmonospace$/);
  assert.match(engineSource, /document\.fonts\?\.ready/);
  assert.doesNotMatch(engineSource, /setTimeout\([\s\S]{0,120}?fit\(\)[\s\S]{0,40}?\},\s*30\)/);
  assert.doesNotMatch(engineSource, /fontSize:\s*\d+\.\d+/);
  assert.match(cssRuleBody(css, ".inspector"), /width\s*:\s*min\(920px,\s*92vw\)/);
  assert.match(cssRuleBody(css, ".inspector.expanded"), /width\s*:\s*100vw/);
  assert.match(drawerCss, /\.inspector\s*\{[\s\S]*?width:\s*min\(920px,\s*92vw\)/);

  // Brand header keeps the 52px shell, inline 22px SVG badge and tabular connection pill.
  assert.match(cssRuleBody(css, ".c-side-brand"), /height\s*:\s*52px/);
  assert.match(cssRuleBody(css, ".c-side-brand"), /align-items\s*:\s*center/);
  assert.match(cssRuleBody(css, ".c-side-brand"), /padding\s*:\s*0 16px 0 20px/);
  assert.match(cssRuleBody(css, ".c-top-strip"), /height\s*:\s*52px/);
  assert.match(cssRuleBody(css, ".c-brand-mark"), /display\s*:\s*block/);
  assert.match(sidebarSource, /class="c-side-brand"[\s\S]*?<svg class="c-brand-mark"[\s\S]*?viewBox="0 0 22 22"/);
  assert.match(sidebarSource, /class="c-brand-title">herdr-bots<\/span>[\s\S]*?class="c-brand-sub">board<\/span>/);
  assert.match(sidebarCss, /\.c-side-brand\s*\{[\s\S]*?height:\s*52px/);
  assert.ok(js.includes("c-brand-mark") && js.includes("terminal-surface-wrap"));
});

test("board UI terminal drawer streams live ANSI output with true dimensions and honest status", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const streamSource = readSource("features/terminal-interactive/useTerminalStream.ts");
  const helpersSource = readSource("features/terminal-interactive/xterm-helpers.ts");
  const sessionSource = readSource("features/terminal-interactive/useTerminalSession.ts");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const appSource = readSource("app/App.tsx");

  assert.match(streamSource, /new EventSource\(/);
  assert.ok(streamSource.includes("/api/terminals/stream?id="));
  assert.ok(streamSource.includes("history=200"));
  for (const eventName of ["meta", "chunk", "size", "end"]) {
    assert.ok(streamSource.includes(`addEventListener("${eventName}"`), `drawer must handle SSE ${eventName} events`);
  }
  assert.match(helpersSource, /atob\(data\)/);
  assert.match(helpersSource, /new Uint8Array\(/);
  assert.match(streamSource, /term\.write\(bytes/);
  assert.match(streamSource, /source\.close\(\)/);
  assert.match(streamSource, /\/api\/terminals\/read\?id=/);
  assert.match(drawerSource, /setReloadNonce\(/);
  assert.match(streamSource, /controller\.abort\(\)/);
  assert.match(streamSource, /const reconnected = gotMeta;[\s\S]{0,220}term\.reset\(\)/);
  assert.match(streamSource, /source\.onerror = \(\) => \{[\s\S]{0,240}setPhase\("reconnecting"\)/);
  assert.equal(/terminalOutput|loadTerminalOutput/.test(appSource), false);
  assert.match(appSource, /key=\{selectedTerminal\.address\}/);

  assert.match(engineSource, /term\.resize\(targetCols, targetRows\)/);
  assert.match(engineSource, /mode === "snapshot"[\s\S]*Math\.max\(targetCols, proposed\.cols\)/);
  assert.match(engineSource, /syncHostToScreen\(\)/);
  assert.match(helpersSource, /function scrollTerminalToCursor\(term: Terminal, wrap: HTMLDivElement \| null, onScrollTop\?: \(top: number\) => void, interactive = false\)/);
  assert.match(helpersSource, /buffer\.cursorY/);
  assert.match(engineSource, /resolveFollowAfterScroll\(/);
  assert.match(engineSource, /observedScrollTopRef/);
  assert.match(engineSource, /stickToBottomRef/);
  assert.match(engineSource, /handleWrapScroll/);
  assert.match(streamSource, /term\.scrollToBottom\(\)/);

  assert.ok(sessionSource.includes("LIVE · "));
  assert.ok(sessionSource.includes("×"));
  for (const label of ["CONNECTING", "RECONNECTING", "SNAPSHOT"]) {
    assert.ok(sessionSource.includes(label), `drawer must render ${label} status`);
  }
  assert.match(drawerSource, /class=\{`inspector\$\{expanded \? " expanded" : ""\}`\}/);
  assert.ok(drawerSource.includes("展开") && drawerSource.includes("收起"));
  assert.match(cssRuleBody(css, ".inspector"), /width\s*:\s*min\(920px,\s*92vw\)/);
  assert.match(cssRuleBody(css, ".inspector.expanded"), /width\s*:\s*100vw/);
  // Terminal viewport status states stay monochrome slate instead of green/amber accents.
  assert.match(css, /\.terminal-vp-state\.live[^{]*\{[^}]*color\s*:\s*#cbd5e1/);
  assert.match(css, /\.terminal-vp-state\.interactive[^{]*\{[^}]*color\s*:\s*#e2e8f0/);
  assert.match(css, /\.terminal-vp-state\.connecting[^{]*\{[^}]*color\s*:\s*#94a3b8/);
  assert.match(css, /\.terminal-vp-state\.reconnecting[^{]*\{[^}]*color\s*:\s*#94a3b8/);
  assert.match(css, /\.terminal-vp-state\.snapshot[^{]*\{[^}]*color\s*:\s*#64748b/);

  const nerdFonts = ["JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "CaskaydiaCove Nerd Font", "MesloLGS NF", "FiraCode Nerd Font", "Symbols Nerd Font Mono"];
  const fontFamily = /fontFamily:\s*'([^']+)'/.exec(engineSource)?.[1] ?? "";
  const fontMono = /--font-mono:\s*([^;]+);/.exec(readSource("app/styles/tokens.css"))?.[1]?.trim() ?? "";
  for (const face of nerdFonts) {
    assert.ok(fontFamily.includes(face), `xterm fontFamily must include local ${face}`);
    assert.ok(fontMono.includes(face), `--font-mono must include local ${face}`);
  }
  assert.equal(/^ui-monospace\b/.test(fontFamily), false);
  assert.equal(/\bui-monospace\b/.test(fontMono), false);
  assert.match(fontFamily, /monospace$/);
  assert.match(fontMono, /\bmonospace$/);
  assert.doesNotMatch(streamSource + engineSource + viewportSource + drawerSource, /https?:\/\//);

  for (const marker of [
    "/api/terminals/stream?id=", "history=200", "atob", "Uint8Array", "term.resize(",
    "CONNECTING", "RECONNECTING", "SNAPSHOT",
    "JetBrainsMono Nerd Font", "CaskaydiaCove Nerd Font", ".inspector.expanded", ".terminal-vp-state.reconnecting",
  ]) {
    assert.ok(js.includes(marker) || css.includes(marker), `bundled board assets missing ${marker}`);
  }
  assert.match(js, /LIVE \\xB7 /);
  assert.match(js, /\\u5C55\\u5F00/i);
  assert.match(js, /\\u6536\\u8D77/i);
});

test("terminal scroll follow ignores programmatic and horizontal scroll while pausing only on upward user scrolling", () => {
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 3, scrollTop: 0, clientHeight: 695, scrollHeight: 2400 }), 0);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 50, scrollTop: 0, clientHeight: 600, scrollHeight: 2400 }), 420);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 50, scrollTop: 420, clientHeight: 600, scrollHeight: 2400 }), 420);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 119, scrollTop: 300, clientHeight: 600, scrollHeight: 2400 }), 1800);
  assert.equal(cursorScrollTop({ screenHeight: 2520, rows: 120, baseY: 30, cursorY: 0, scrollTop: 1825, clientHeight: 695, scrollHeight: 2520 }), 0);
  assert.equal(cursorScrollTop({ screenHeight: 2520, rows: 120, baseY: 30, cursorY: 1, scrollTop: 1825, clientHeight: 695, scrollHeight: 2520 }), 0);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 30, cursorY: 50, scrollTop: 0, clientHeight: 600, scrollHeight: 2400 }), 420);
  assert.equal(resolveFollowAfterScroll({ previousTop: 420, nextTop: 420, targetTop: 420, maxScroll: 1800 }), null);
  assert.equal(resolveFollowAfterScroll({ previousTop: 420, nextTop: 300, targetTop: 420, maxScroll: 1800 }), false);
  assert.equal(resolveFollowAfterScroll({ previousTop: 300, nextTop: 420, targetTop: 420, maxScroll: 1800 }), true);
  assert.equal(resolveFollowAfterScroll({ previousTop: 300, nextTop: 1780, targetTop: 420, maxScroll: 1800 }), true);
});

test("board UI brand header renders a live connection count pill with accessible lifecycle semantics", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const streamSource = readSource("app/providers/useBoardStream.ts");
  const appSource = readSource("app/App.tsx");
  const sidebarSource = readSource("widgets/sidebar/Sidebar.tsx");
  const lifecycleSource = readSource("shared/lib/lifecycle.ts");

  assert.match(streamSource, /source\.addEventListener\("lifecycle"/);
  assert.match(streamSource, /applyLifecycle/);
  assert.match(streamSource, /data\.lifecycle/);
  assert.match(appSource, /setClockNow\(Date\.now\(\)\)/);
  assert.equal(/dangerouslySetInnerHTML/.test(appSource + sidebarSource), false);

  const brandRule = cssRuleBody(css, ".c-side-brand");
  assert.match(brandRule, /height\s*:\s*52px/);
  assert.match(brandRule, /align-items\s*:\s*center/);
  assert.match(brandRule, /padding\s*:\s*0 16px 0 20px/);
  assert.match(cssRuleBody(css, ".c-top-strip"), /height\s*:\s*52px/);
  assert.match(sidebarSource, /class="c-brand-sub">board<\/span>[\s\S]*?c-conn-badge/);
  assert.match(sidebarSource, /class=\{`c-conn-badge is-\$\{badge\.tone\}`\}/);
  assert.match(sidebarSource, /title=\{badge\.title\}/);
  assert.match(sidebarSource, /aria-label=\{badge\.title\}/);
  assert.match(sidebarSource, /data-active-sessions=\{lifecycle\.activeSessions\}/);
  assert.match(sidebarSource, /\{badge\.text\}/);
  assert.match(lifecycleSource, /const count = lifecycle\.activeSessions;/);

  const badgeRule = cssRuleBody(css, ".c-conn-badge");
  assert.match(badgeRule, /font-variant-numeric\s*:\s*tabular-nums/);
  assert.match(badgeRule, /font-family\s*:\s*var\(--font-mono\)/);
  assert.match(badgeRule, /display\s*:\s*inline-flex/);
  assert.match(badgeRule, /border-radius\s*:\s*var\(--radius-pill\)/);
  assert.match(badgeRule, /flex-shrink\s*:\s*0/);
  assert.match(badgeRule, /margin-left\s*:\s*auto/);
  const activeBadge = cssRuleBody(css, ".c-conn-badge.is-active");
  assert.match(activeBadge, /var\(--ink-primary\)/);
  assert.doesNotMatch(activeBadge, /--accent|--warn/);
  const countdownBadge = cssRuleBody(css, ".c-conn-badge.is-countdown");
  assert.match(countdownBadge, /var\(--ink-secondary\)/);
  assert.doesNotMatch(countdownBadge, /--accent|--warn/);
  assert.match(cssRuleBody(css, ".c-conn-badge.is-muted"), /var\(--ink-muted\)/);

  assert.match(lifecycleSource, /`\$\{count\} 个活跃连接维持看板运行（归零后 \$\{graceSec\}s 自动关闭）`/);
  assert.match(lifecycleSource, /`0 个活跃连接（看板将在 \$\{remainingSec\}s 内自动关闭）`/);
  assert.match(lifecycleSource, /"0 个活跃连接（自动托管模式）"/);
  assert.match(lifecycleSource, /`\$\{count\} 个活跃连接（常驻模式，不会自动关闭）`/);
  assert.match(lifecycleSource, /lifecycle\.autoShutdown && count === 0 && Number\.isFinite\(shutdownAtMs\)/);
  assert.match(lifecycleSource, /if \(count > 0\) tone = "active";/);
  assert.match(lifecycleSource, /else if \(countingDown\) tone = "countdown";/);

  for (const marker of ["c-conn-badge", "is-countdown", "is-muted", "lifecycle", "shutdownAt", "autoShutdown"]) {
    assert.ok(js.includes(marker) || css.includes(marker), `bundled assets missing ${marker}`);
  }
  assert.doesNotMatch(js, /https?:\/\/[^\s"']*(?:fonts|cdn|unpkg|jsdelivr)/i);
});

test("board UI ships the default hc tree view and capture-phase terminal wheel routing", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const appSource = readSource("app/App.tsx");
  const kanbanSource = readSource("widgets/terminal-kanban/TerminalKanban.tsx");
  const treeSource = readSource("widgets/terminal-kanban/TerminalTreeView.tsx");
  const kanbanCss = readSource("widgets/terminal-kanban/terminal-kanban.css");
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const boardTsconfig = readSource("../../tsconfig.board-ui.json");

  assert.match(appSource, /useState<"tree" \| "columns" \| "runs">\("tree"\)/);
  for (const label of ["hc tree", "状态列", "Team / Run"]) {
    assert.ok(kanbanSource.includes(`>${label}</button>`), `TerminalKanban must render the ${label} mode button`);
  }
  assert.match(treeSource, /buildTerminalForest\(visibleTerminals\)/);
  assert.match(treeSource, /已结束历史终端 \(\{finishedCount\}\)/);
  assert.match(treeSource, /function TreeRows/);
  assert.match(appSource, /toggleTreeCollapsed/);
  assert.match(treeSource, /term-tree-row/);
  assert.match(treeSource, /class="term-tree-main"[\s\S]{0,400}onClick=\{\(\) => onOpenTerminal\(terminal\.address\)\}/);
  assert.match(treeSource, /term-tree-ask/);

  for (const selector of [
    ".term-tree-view", ".term-tree-panel", ".term-tree-children", ".term-tree-row",
    ".term-tree-chevron", ".term-tree-chevron-spacer", ".term-tree-title", ".term-tree-addr",
    ".term-tree-meta", ".term-tree-ask", ".term-tree-history", ".term-tree-history-toggle",
  ]) {
    assert.ok(css.includes(selector), `styles.css missing ${selector}`);
  }
  assert.match(css, /\.term-tree-children\s*\{[^}]*border-left\s*:\s*1px solid/);
  assert.match(css, /\.term-tree-children > \.term-tree-item > \.term-tree-row::before\s*\{[^}]*border-top\s*:\s*1px solid/);
  assert.match(cssRuleBody(css, ".term-tree-view"), /min-width\s*:\s*0/);
  assert.match(cssRuleBody(css, ".term-tree-main"), /min-width\s*:\s*0/);
  assert.doesNotMatch(kanbanCss, /\.term-tree-row\.selected\s*\{[^}]*--accent/);

  assert.match(boardTsconfig, /"src\/core\/terminal-tree\.ts"/);
  assert.match(boardTsconfig, /"src\/core\/terminal-scroll\.ts"/);
  for (const marker of ["hc tree", "已结束历史终端", "term-tree-children", "term-tree-history-toggle"]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)), `bundled app.js missing ${marker}`);
  }

  assert.match(engineSource, /resolveWheelRoute/);
  assert.match(engineSource, /addEventListener\("wheel", handleWheel, \{ capture: true, passive: false \}\)/);
  assert.match(engineSource, /removeEventListener\("wheel", handleWheel, \{ capture: true \}\)/);
  assert.match(engineSource, /event\.preventDefault\(\)/);
  assert.match(engineSource, /event\.stopPropagation\(\)/);
  assert.match(engineSource, /term\.scrollLines\(route\.xtermScrollLines\)/);
  assert.match(engineSource, /buffer\.viewportY[\s\S]{0,120}buffer\.baseY/);
  assert.match(engineSource, /route\.stickToBottom !== null[\s\S]{0,100}stickToBottomRef\.current = route\.stickToBottom/);
  for (const marker of ['addEventListener("wheel", handleWheel, { capture: true, passive: false })', "resolveWheelRoute", "term.scrollLines(route.xtermScrollLines)", "term-tree-chevron", "已结束历史终端"]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)), `bundled app.js missing ${marker}`);
  }
});

test("board UI terminal drawer supports interactive mode, clipboard fallback and padded scroll targeting", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const streamSource = readSource("features/terminal-interactive/useTerminalStream.ts");
  const helpersSource = readSource("features/terminal-interactive/xterm-helpers.ts");
  const sessionSource = readSource("features/terminal-interactive/useTerminalSession.ts");
  const modeSource = readSource("features/terminal-interactive/terminal-mode.ts");
  const typesSource = readSource("features/terminal-interactive/stream-types.ts");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const actionsSource = readSource("features/terminal-actions/useTerminalActions.ts");
  const clipboardSource = readSource("shared/lib/clipboard.ts");
  const streamCore = readFileSync(join(PACKAGE_ROOT, "src", "core", "terminal-stream.ts"), "utf8");
  const boardTsconfig = readSource("../../tsconfig.board-ui.json");

  assert.match(boardTsconfig, /"src\/core\/terminal-stream\.ts"/);
  assert.match(engineSource, /from "\.\.\/\.\.\/shared\/lib\/clipboard\.js"/);
  assert.match(streamSource, /filterMouseTrackingBytes/);
  assert.match(streamSource, /filterMouseTrackingText/);
  assert.match(helpersSource, /findLastContentRow/);
  assert.match(helpersSource, /resolveScrollTargetRow/);
  assert.match(helpersSource, /paddingTop:\s*padding\.paddingTop/);
  assert.match(helpersSource, /paddingBottom:\s*padding\.paddingBottom/);
  assert.match(streamCore, /MOUSE_TRACKING_MODES: readonly number\[\] = \[1000, 1002, 1003, 1006, 1015, 1016\]/);

  assert.match(streamSource, /modeQuery = modePref === "interactive" \? "interactive" : "observe"/);
  assert.match(streamSource, /const sizeQuery = modeQuery === "interactive" \? `&cols=\$\{initialCols\}&rows=\$\{initialRows\}` : ""/);
  assert.match(streamSource, /&history=200&mode=\$\{modeQuery\}\$\{sizeQuery\}/);
  assert.match(typesSource, /type TerminalMode = "interactive" \| "observe"/);
  assert.ok(drawerSource.includes(">交互终端</button>"));
  assert.ok(drawerSource.includes(">只读终端</button>"));
  assert.ok(drawerSource.includes(">摘要</button>"));
  assert.ok(sessionSource.includes("INTERACTIVE · "));
  assert.match(sessionSource, /resolveTerminalModeView\(/);
  assert.match(streamSource, /setFallbackReason\(null\)/);
  assert.match(streamSource, /loadSnapshot = async \(\) => \{[\s\S]{0,120}setFallbackReason\(null\)/);
  assert.match(engineSource, /"\/api\/terminals\/input"/);
  assert.match(streamSource, /"\/api\/terminals\/resize"/);
  assert.match(engineSource, /splitUtf8Text\(text\)/);
  assert.match(engineSource, /encodeUtf8Base64\(chunk\)/);
  assert.match(engineSource, /inputQueueRef\.current = inputQueueRef\.current\.then/);
  assert.match(engineSource, /term\.options\.disableStdin = false/);
  assert.match(engineSource, /term\.focus\(\)/);
  assert.match(engineSource, /fit\.fit\(\)/);
  assert.match(css, /\.terminal-mode-toggle\s*\{/);
  assert.match(css, /\.terminal-vp-state\.interactive\s*\{[^}]*color\s*:\s*#e2e8f0/);

  assert.match(clipboardSource, /clipboard\??\.writeText/);
  assert.match(clipboardSource, /window\.isSecureContext/);
  assert.match(clipboardSource, /document\.execCommand\("copy"\)/);
  assert.match(clipboardSource, /createElement\("textarea"\)/);
  assert.match(clipboardSource, /textarea\.select\(\)/);
  assert.match(engineSource, /attachCustomKeyEventHandler/);
  assert.match(engineSource, /已复制选中内容/);
  assert.match(engineSource, /key === "v"/);
  assert.match(engineSource, /return interactiveActiveRef\.current/);
  assert.ok(drawerSource.includes(">复制选区</span>"));
  assert.match(engineSource, /onToastRef\.current\(copied \? "已复制选中内容"/);
  assert.match(actionsSource, /copyTextToClipboard\(command\)/);
  assert.match(modeSource, /export function resolveTerminalModeView/);

  assert.match(viewportSource, /event\.key === "Escape" && refs\.interactiveActiveRef\.current/);
  assert.match(viewportSource, /event\.stopPropagation\(\)/);

  for (const markerText of [
    "/api/terminals/input", "/api/terminals/resize", "INTERACTIVE", "已复制选中内容",
    "execCommand", "attachCustomKeyEventHandler", "clipboard", "filterMouseTracking",
  ]) {
    assert.ok(js.includes(markerText) || js.includes(escapeUnicode(markerText)), `bundled app.js missing ${markerText}`);
  }
  for (const markerText of ["摘要", "交互终端", "只读终端", "复制选区"]) {
    assert.ok(js.includes(markerText) || js.includes(escapeUnicode(markerText)), `bundled app.js missing ${markerText}`);
  }
});

test("board UI terminal drawer exposes the gentle interrupt button wired to /api/terminals/interrupt", () => {
  const jsRaw = readFileSync(join(bundledDir, "app.js"), "utf8");
  const js = jsRaw.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const actionsSource = readSource("features/terminal-actions/useTerminalActions.ts");
  const label = "温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）";
  assert.ok(drawerSource.includes(label));
  assert.match(drawerSource, /aria-label="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl\+C，不结束进程）"/);
  assert.match(drawerSource, /title="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl\+C，不结束进程）"/);
  assert.match(drawerSource, /disabled=\{terminal\.state !== "live" \|\| actions\.interrupting\}/);
  assert.match(actionsSource, /fetch\("\/api\/terminals\/interrupt",\s*\{[\s\S]{0,260}method:\s*"POST"[\s\S]{0,260}body:\s*JSON\.stringify\(\{ id: terminal\.address \}\)/);
  assert.ok(actionsSource.includes("已发送中断: "));
  assert.match(drawerSource, />中断<\/span>/);
  assert.equal(/dangerouslySetInnerHTML/.test(drawerSource + actionsSource), false);
  assert.ok(js.includes("/api/terminals/interrupt"));
  assert.ok(js.includes("已发送中断: "));
  assert.ok(js.includes(label));
  assert.ok(js.includes("中断"));
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  assert.match(cssRuleBody(css, ".inspector-actions-group"), /flex-wrap\s*:\s*wrap/);
});

test("TerminalDrawer offers three-state transcript switching and renders Pi summaries safely", () => {
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const transcriptPanel = readSource("features/terminal-transcript/TranscriptPanel.tsx");
  const transcriptEntry = readSource("features/terminal-transcript/TranscriptEntryView.tsx");
  const transcriptHook = readSource("features/terminal-transcript/useTranscript.ts");
  const transcriptModel = readSource("features/terminal-transcript/model.ts");
  const markdownSource = readSource("shared/ui/MarkdownView.tsx");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");

  // Summary tab only appears when the transcript endpoint reports available: true.
  assert.match(drawerSource, /transcriptState\.available \? \(/);
  assert.match(drawerSource, /useTranscript\(\{ terminal, active: pane === "summary" \}\)/);
  assert.match(drawerSource, /useState<"summary" \| "terminal">\("terminal"\)/);
  assert.match(drawerSource, /hidden=\{pane === "summary"\}/);
  assert.match(viewportSource, /is-hidden/);

  // Summary meta bar, user card, assistant markdown, collapsed thinking, default-collapsed tool bar, compaction.
  assert.match(transcriptPanel, /transcript-meta-bar/);
  assert.match(transcriptPanel, /transcriptMetaParts/);
  assert.match(transcriptPanel, /onRefresh/);
  assert.match(transcriptEntry, /transcript-user-card/);
  assert.match(transcriptEntry, /SafeMarkdown source=\{entry\.text\}/);
  assert.match(transcriptEntry, /transcript-thinking/);
  assert.match(transcriptEntry, /<details class="transcript-thinking">/);
  assert.match(transcriptEntry, /const \[expanded, setExpanded\] = useState\(false\)/);
  assert.match(transcriptEntry, /transcript-tool-summary/);
  assert.match(transcriptEntry, /transcript-tool-error/);
  assert.match(transcriptEntry, /toolDurationLabel\(entry\)/);
  assert.match(transcriptEntry, /transcript-compaction/);
  assert.match(transcriptModel, /formatCostUsd/);
  assert.match(transcriptModel, /formatTokenCount/);
  assert.equal(/dangerouslySetInnerHTML/.test(transcriptPanel + transcriptEntry + markdownSource), false);
  assert.match(markdownSource, /renderSafeMarkdown\(source\)/);

  // On-demand refresh on terminal turn/status/state changes and manual refresh, without polling loops.
  assert.match(transcriptHook, /terminal\.turn, terminal\.status, terminal\.state/);
  assert.match(transcriptHook, /fetchTerminalTranscript<TerminalTranscript>\(terminal\.address, 60/);
  assert.match(transcriptHook, /window\.setTimeout/);
  assert.equal(/setInterval/.test(transcriptHook), false, "transcript must not poll on a timer");
  assert.match(transcriptHook, /requestedAt < appliedRequestedAtRef\.current/);
});

test("board UI enforces monochrome attention discipline with accents reserved for human intervention", () => {
  const tokens = readSource("app/styles/tokens.css");
  const uiCss = readSource("shared/ui/ui.css");
  const inboxCss = readSource("widgets/inbox-workspace/inbox-workspace.css");
  const kanbanCss = readSource("widgets/terminal-kanban/terminal-kanban.css");
  const drawerCss = readSource("widgets/terminal-drawer/terminal-drawer.css");
  const askCss = readSource("features/ask-form/ask-form.css");
  const appShell = readSource("app/styles/app-shell.css");
  const sidebarCss = readSource("widgets/sidebar/sidebar.css");

  // Working / idle / finished / neutral statuses collapse into slate scale.
  assert.match(tokens, /--working:\s*#475569;/);
  assert.match(tokens, /--working-soft:\s*#f1f5f9;/);
  assert.match(tokens, /--ok:\s*#64748b;/);
  assert.match(tokens, /--ok-soft:\s*#f1f5f9;/);
  assert.match(uiCss, /\.dot\.working\s*\{\s*background:\s*var\(--working\);\s*\}/);
  assert.match(uiCss, /\.dot\.finished,\s*\.dot\.ok\s*\{\s*background:\s*var\(--ok\);\s*\}/);

  // Accents remain for pending open asks, delivery_failed, needs_attention/blocked and isError.
  assert.match(uiCss, /\.dot\.needs_attention,\s*\.dot\.warn\s*\{\s*background:\s*var\(--warn\);\s*\}/);
  assert.match(uiCss, /\.dot\.danger\s*\{\s*background:\s*var\(--danger\);\s*\}/);
  assert.match(kanbanCss, /\.kanban-col\.attention\s*\{[\s\S]*?--warn-border/);
  assert.match(kanbanCss, /\.term-tree-row\.attention\s*\{[\s\S]*?--warn-soft/);
  assert.match(askCss, /\.delivery-box\.failed\s*\{[\s\S]*?--danger-border/);
  assert.match(askCss, /\.delivery-box\.delivering\s*\{[\s\S]*?--border-subtle/);
  assert.match(readSource("features/terminal-transcript/terminal-transcript.css"), /\.transcript-tool\.is-error\s*\{[\s\S]*?--danger-border/);

  // Generic navigation/selection/status surfaces avoid the primary accent.
  assert.doesNotMatch(inboxCss, /\.c-triage-row\.active\s*\{[^}]*--accent/);
  assert.doesNotMatch(kanbanCss, /\.term-tree-row\.selected\s*\{[^}]*--accent/);
  assert.doesNotMatch(appShell, /\.c-top-scope input:checked \+ \.c-top-scope-track\s*\{[^}]*--accent/);
  assert.doesNotMatch(sidebarCss, /\.c-nav-btn\.active \.ico\s*\{[^}]*--accent/);
  assert.doesNotMatch(drawerCss, /\.terminal-vp-state[^{]*\{[^}]*(?:#34d399|#fbbf24)/);
  assert.doesNotMatch(drawerCss, /\.terminal-mode-toggle \.btn\.is-active\s*\{[^}]*--accent/);
  assert.doesNotMatch(askCss, /\.file-chip-btn\.active\s*\{[^}]*--accent/);
  assert.doesNotMatch(sidebarCss, /\.c-conn-badge\.is-(?:active|countdown)\s*\{[^}]*(?:--accent|--warn)/);
});
