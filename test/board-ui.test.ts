import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { cursorScrollTop, resolveFollowAfterScroll } from "../dist/core/terminal-scroll.js";

const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");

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

  // Preact + xterm bundle and real API/UI wiring markers.
  for (const marker of [
    'new EventSource("/api/events")', "/api/terminals", "/api/terminals/read", "/api/terminals/kill",
    "/api/terminals/rm", "/api/items/submit", "/api/items/file", "/api/items/deliver", "/api/workspaces",
    "hc attach ", "window.location.hash", "item=", "delivery_failed", "multiselect", "boolean",
    "submit", "xterm", "disableStdin", "proposeDimensions", ".xterm",
  ]) {
    assert.ok(js.includes(marker), `app.js missing ${marker}`);
  }
  assert.ok(js.length > 200_000, "bundle should include Preact, xterm and marked");
  for (const file of ["main.tsx", "markdown.tsx", "terminal.tsx"]) {
    const source = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", file), "utf8");
    assert.equal(/dangerouslySetInnerHTML/.test(source), false, `${file} must not inject unsanitized HTML`);
  }
  assert.equal(/\bimport\s+.+\s+from\s+["']/.test(js), false, "bundle must be self-contained with no ESM imports");
  assert.equal(/\brequire\(["']/.test(js), false, "browser bundle must not require third-party modules");

  for (const marker of [
    ".c-shell", ".c-sidebar", ".c-inbox-split", ".c-focus-pane", ".c-inline-file-pane",
    ".kanban-4col", ".tcard", ".inspector", ".md-doc", ".field-group", ":focus-visible",
    ".multi-option", ".bool-row", ".select-control", ".textarea-control", ".xterm",
  ]) {
    assert.ok(css.includes(marker), `styles.css missing ${marker}`);
  }
  assert.equal(css.includes(".proto-corner"), false, "prototype-only demo switcher must not ship");
  assert.equal(css.includes(".proto-pill"), false);

  const check = spawnSync(process.execPath, ["--check", join(bundledDir, "app.js")], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
});

function cssRuleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
}

test("board UI direct-link highlight stays restrained without residual frames", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const mainSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "main.tsx"), "utf8");

  // Focus canvas never carries anchor-highlight or a border/outer shadow.
  assert.equal(/c-focus-inner[^\n]*anchor-highlight/.test(mainSource), false, "c-focus-inner must not attach anchor-highlight");
  assert.equal(/c-focus-inner[^\n]*anchor-highlight/.test(js), false, "bundled app.js must not attach anchor-highlight to c-focus-inner");
  const focusInner = cssRuleBody(css, ".c-focus-inner");
  assert.ok(focusInner, ".c-focus-inner rule must exist");
  assert.doesNotMatch(focusInner, /\b(?:box-shadow|border)\s*:/, ".c-focus-inner must not draw a border or box-shadow");
  assert.equal(/\.c-focus-inner[^{}]*anchor-highlight|anchor-highlight[^{}]*\.c-focus-inner/.test(css), false, "no anchor rule may target .c-focus-inner");

  // Inbox rows keep a soft fade-to-zero micro hint with no residual border or box-shadow.
  const flashKeyframes = /@keyframes\s+anchorFlash\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  assert.ok(flashKeyframes, "anchorFlash keyframes must exist");
  assert.doesNotMatch(flashKeyframes, /\b(?:box-shadow|border(?:-[a-z]+)?)\s*:/, "anchorFlash must not draw borders or box-shadows");
  assert.match(flashKeyframes, /100%\s*\{[^}]*\bopacity\s*:\s*0(?:\.0+)?\s*;/, "anchorFlash must fully fade to zero at 100%");

  const anchorRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes("anchor-highlight"));
  assert.ok(anchorRules.some(([, selector, body]) => selector.includes(".c-triage-row.anchor-highlight") && /animation\s*:\s*anchorFlash\b/.test(body)),
    "inbox row must keep the soft anchor fade");
  for (const [, selector, body] of anchorRules) {
    assert.doesNotMatch(body, /\b(?:box-shadow|border(?:-[a-z]+)?)\s*:/, `anchor-highlight rule must not add frame styles: ${selector.trim()}`);
    assert.doesNotMatch(body, /\b(?:forwards|both)\b/, `anchor-highlight rule must not hold a residual end state: ${selector.trim()}`);
    assert.doesNotMatch(body, /--accent\b(?!-)/, `anchor-highlight rule must not hard-code a frame accent: ${selector.trim()}`);
  }
  const activeRule = cssRuleBody(css, ".c-triage-row.active");
  assert.match(activeRule, /box-shadow\s*:\s*inset\s+2\.5px\s+0\s+0\s+var\(--accent\)/, ".c-triage-row.active must keep its inset left bar");
  assert.match(activeRule, /background\s*:\s*var\(--accent-soft\)/, ".c-triage-row.active must keep its soft accent background");

  // Direct-link behavior stays wired: row feedback class, hash reading and view switching in source.
  assert.match(mainSource, /c-triage-row[^\n]*anchor-highlight/, "inbox row must still receive anchor-highlight");
  assert.match(mainSource, /parseHashItem\(\)/, "hash item parsing must remain");
  assert.match(mainSource, /setView\(nextView\)/, "direct-link view switching must remain");
});

test("board UI terminal drawer and brand header keep their refined layout contracts", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const terminalSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "terminal.tsx"), "utf8");
  const mainSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "main.tsx"), "utf8");

  // Terminal drawer: outer padded wrapper, inner zero-padding fit host, integer font and CJK fallbacks.
  const wrapRule = cssRuleBody(css, ".terminal-surface-wrap");
  assert.match(wrapRule, /padding\s*:\s*12px 12px 16px 14px/, "terminal wrapper owns the drawer padding");
  assert.match(wrapRule, /background\s*:\s*#0c1017/, "terminal wrapper keeps the dark surface");
  assert.match(wrapRule, /overflow\s*:\s*auto/, "terminal wrapper scrolls overflow");
  const hostRule = cssRuleBody(css, ".terminal-surface");
  assert.match(hostRule, /padding\s*:\s*0/, "fit host must not carry padding");
  assert.match(hostRule, /margin\s*:\s*0/, "fit host must not carry margin");
  assert.match(hostRule, /width\s*:\s*100%/, "fit host must fill the wrapper width");
  assert.match(hostRule, /height\s*:\s*100%/, "fit host must fill the wrapper height");
  assert.match(hostRule, /text-spacing-trim\s*:\s*space-all/, "fit host must preserve fullwidth punctuation advances for xterm width cache");
  assert.match(terminalSource, /class="terminal-surface-wrap"/, "drawer markup must wrap the xterm host");
  assert.match(terminalSource, /fontSize:\s*13\b/, "xterm fontSize must be an integer 13");
  assert.match(terminalSource, /lineHeight:\s*1\.4\b/, "xterm lineHeight must be 1.4");
  assert.match(terminalSource, /"Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei"/, "xterm must include CJK fallbacks");
  const fontFamily = /fontFamily:\s*'([^']+)'/.exec(terminalSource)?.[1]?.trim() ?? "";
  assert.ok(fontFamily, "xterm fontFamily must be declared");
  assert.equal(/^ui-monospace\b/.test(fontFamily), false, "xterm fontFamily must not put ui-monospace before real monospace fonts");
  assert.match(fontFamily, /"DejaVu Sans Mono"/, "xterm fontFamily must list a real Linux monospace face");
  assert.match(fontFamily, /"Liberation Mono"/, "xterm fontFamily must include Liberation Mono fallback");
  assert.match(fontFamily, /"Noto Sans Mono CJK SC"/, "xterm fontFamily must include CJK monospace fallback");
  assert.match(fontFamily, /\bmonospace$/, "xterm fontFamily must end with generic monospace");
  assert.match(terminalSource, /rescaleOverlappingGlyphs:\s*true/, "xterm must enable rescaleOverlappingGlyphs");
  const fontMono = /--font-mono:\s*([^;]+);/.exec(css)?.[1]?.trim() ?? "";
  assert.ok(fontMono, "--font-mono must be declared");
  assert.equal(/^ui-monospace\b/.test(fontMono), false, "--font-mono must not start with ui-monospace");
  assert.match(fontMono, /"DejaVu Sans Mono"/, "--font-mono must list a real Linux monospace face");
  assert.match(fontMono, /"Noto Sans Mono CJK SC"/, "--font-mono must include CJK monospace fallback");
  assert.match(fontMono, /\bmonospace$/, "--font-mono must end with generic monospace");
  assert.match(terminalSource, /document\.fonts\?\.ready/, "xterm must refit when fonts become ready");
  assert.doesNotMatch(terminalSource, /setTimeout\([\s\S]{0,120}?fit\(\)[\s\S]{0,40}?\},\s*30\)/, "output update must not rely on a delayed fit timer");
  assert.doesNotMatch(terminalSource, /fontSize:\s*\d+\.\d+/, "xterm fontSize must stay integer");
  assert.match(cssRuleBody(css, ".inspector"), /width\s*:\s*min\(920px,\s*92vw\)/, "inspector drawer widens to 920px");

  // Brand header: 52px heights on both sides, centered brand content, inline geometric SVG badge.
  assert.match(cssRuleBody(css, ".c-side-brand"), /height\s*:\s*52px/, "brand header height matches the top strip");
  assert.match(cssRuleBody(css, ".c-side-brand"), /align-items\s*:\s*center/, "brand header centers vertically");
  assert.match(cssRuleBody(css, ".c-side-brand"), /padding\s*:\s*0 16px 0 20px/, "brand badge aligns with nav icons at 20px");
  assert.match(cssRuleBody(css, ".c-top-strip"), /height\s*:\s*52px/, "top strip height matches the brand header");
  assert.match(cssRuleBody(css, ".c-brand-mark"), /display\s*:\s*block/, "brand mark styling must exist");
  assert.match(mainSource, /class="c-side-brand"[\s\S]*?<svg class="c-brand-mark"[\s\S]*?viewBox="0 0 22 22"/, "brand header must include an inline 22px SVG badge");
  assert.match(mainSource, /class="c-brand-title">herdr-bots<\/span>[\s\S]*?class="c-brand-sub">board<\/span>/, "brand typography keeps herdr-bots and board labels");
  assert.ok(js.includes("c-brand-mark") && js.includes("terminal-surface-wrap"), "bundled app.js must include the refined brand and terminal wrapper");
});

test("board UI terminal drawer streams live ANSI output with true dimensions and honest status", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const terminalSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "terminal.tsx"), "utf8");
  const mainSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "main.tsx"), "utf8");

  // Live stream client: authenticated EventSource URL, event handlers, base64 decode and cleanup.
  assert.match(terminalSource, /new EventSource\(/, "drawer must open an EventSource for live terminals");
  assert.ok(terminalSource.includes("/api/terminals/stream?id="), "drawer must connect to /api/terminals/stream?id=");
  assert.ok(terminalSource.includes("history=200"), "live stream must request history=200");
  for (const eventName of ["meta", "chunk", "size", "end"]) {
    assert.ok(terminalSource.includes(`addEventListener("${eventName}"`), `drawer must handle SSE ${eventName} events`);
  }
  assert.match(terminalSource, /atob\(data\)/, "chunk payloads must decode base64 with atob");
  assert.match(terminalSource, /new Uint8Array\(/, "base64 payloads must decode to Uint8Array");
  assert.match(terminalSource, /term\.write\(bytes/, "decoded bytes must be written directly to xterm");
  assert.match(terminalSource, /source\.close\(\)/, "previous EventSource must be closed on cleanup");
  assert.match(terminalSource, /\/api\/terminals\/read\?id=/, "finished or ended streams must fall back to /api/terminals/read");
  assert.match(terminalSource, /setReloadNonce\(/, "refresh button must restart the active stream or snapshot read");
  assert.match(terminalSource, /controller\.abort\(\)/, "in-flight snapshot fetch must abort on cleanup/switch");
  assert.match(terminalSource, /const reconnected = gotMeta;[\s\S]{0,220}term\.reset\(\)/, "reconnecting live meta must reset the terminal before replaying history");
  assert.match(terminalSource, /source\.onerror = \(\) => \{[\s\S]{0,240}setPhase\("reconnecting"\)/, "EventSource errors must show RECONNECTING while the browser retries");
  assert.equal(/terminalOutput|loadTerminalOutput/.test(mainSource), false, "drawer owns stream and snapshot loading instead of parent output state");
  assert.match(mainSource, /key=\{selectedTerminal\.address\}/, "drawer must remount cleanly on terminal switch");

  // Real cols x rows sizing, scroll container and auto-scroll unless the user scrolled up.
  assert.match(terminalSource, /term\.resize\(targetCols, targetRows\)/, "drawer must resize xterm to real cols/rows");
  assert.match(terminalSource, /mode === "snapshot"[\s\S]*Math\.max\(targetCols, proposed\.cols\)/, "finished snapshots protect wide rules with max(fitCols, cols)");
  assert.match(terminalSource, /syncHostToScreen\(\)/, "terminal host must expand to real pixel dimensions");
  assert.match(terminalSource, /function scrollTerminalToCursor\(term: Terminal, wrap: HTMLDivElement \| null, onScrollTop\?: \(top: number\) => void, interactive = false\)/, "new chunks must scroll the wrapper to follow the terminal cursor");
  assert.match(terminalSource, /buffer\.cursorY/, "auto-scroll must track the xterm cursor row");
  assert.match(terminalSource, /resolveFollowAfterScroll\(/, "wrapper scroll events must resolve follow state against the cursor target");
  assert.match(terminalSource, /observedScrollTopRef/, "programmatic and horizontal scroll events must be distinguished from user vertical scrolling");
  assert.match(terminalSource, /stickToBottomRef/, "drawer must track whether the user scrolled up");
  assert.match(terminalSource, /handleWrapScroll/, "wrapper scroll events must update sticky-bottom state");
  assert.match(terminalSource, /term\.scrollToBottom\(\)/, "auto-scroll must also move xterm scrollback to bottom");

  // Honest stream status states and full-width expand/collapse toggle.
  assert.ok(terminalSource.includes("LIVE · "), "live status must show LIVE · cols×rows");
  assert.ok(terminalSource.includes("×"), "live status must include the multiplication sign");
  for (const label of ["CONNECTING", "RECONNECTING", "SNAPSHOT"]) {
    assert.ok(terminalSource.includes(label), `drawer must render ${label} status`);
  }
  assert.match(terminalSource, /class=\{`inspector\$\{expanded \? " expanded" : ""\}`\}/, "expanded toggle must add the full-width drawer class");
  assert.ok(terminalSource.includes("展开") && terminalSource.includes("收起"), "header must offer 展开 / 收起 toggle labels");
  const inspectorRule = cssRuleBody(css, ".inspector");
  assert.match(inspectorRule, /width\s*:\s*min\(920px,\s*92vw\)/, ".inspector default desktop width widens to min(920px, 92vw)");
  const expandedRule = cssRuleBody(css, ".inspector.expanded");
  assert.match(expandedRule, /width\s*:\s*100vw/, ".inspector.expanded must span the full viewport width");
  const wrapRule = cssRuleBody(css, ".terminal-surface-wrap");
  assert.match(wrapRule, /overflow\s*:\s*auto/, ".terminal-surface-wrap must scroll overflow");
  assert.match(wrapRule, /overflow-x\s*:\s*auto/, ".terminal-surface-wrap must allow horizontal scrolling");
  assert.match(wrapRule, /overflow-y\s*:\s*auto/, ".terminal-surface-wrap must allow vertical scrolling");
  assert.match(wrapRule, /-webkit-overflow-scrolling\s*:\s*touch/, ".terminal-surface-wrap must keep smooth touch scrolling");
  assert.match(css, /\.terminal-vp-state\.live[^{]*\{[^}]*color\s*:\s*#34d399/, "LIVE status must be green");
  assert.match(css, /\.terminal-vp-state\.connecting[^{]*\{[^}]*color\s*:\s*#fbbf24/, "CONNECTING status must be amber");
  assert.match(css, /\.terminal-vp-state\.reconnecting[^{]*\{[^}]*color\s*:\s*#fbbf24/, "RECONNECTING status must be amber");
  assert.match(css, /\.terminal-vp-state\.snapshot[^{]*\{[^}]*color\s*:\s*#94a3b8/, "SNAPSHOT status must be neutral");

  // Local Nerd Font fallbacks in both xterm and CSS while keeping true monospace priority.
  const nerdFonts = ["JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "CaskaydiaCove Nerd Font", "MesloLGS NF", "FiraCode Nerd Font", "Symbols Nerd Font Mono"];
  const fontFamily = /fontFamily:\s*'([^']+)'/.exec(terminalSource)?.[1] ?? "";
  const fontMono = /--font-mono:\s*([^;]+);/.exec(css)?.[1]?.trim() ?? "";
  assert.ok(fontFamily, "xterm fontFamily must be declared");
  assert.ok(fontMono, "--font-mono must be declared");
  for (const face of nerdFonts) {
    assert.ok(fontFamily.includes(face), `xterm fontFamily must include local ${face}`);
    assert.ok(fontMono.includes(face), `--font-mono must include local ${face}`);
  }
  assert.equal(/^ui-monospace\b/.test(fontFamily), false, "xterm fontFamily must not prioritize ui-monospace");
  assert.equal(/\bui-monospace\b/.test(fontMono), false, "--font-mono must not include ui-monospace");
  assert.match(fontFamily, /monospace$/, "xterm fontFamily must end with generic monospace");
  assert.match(fontMono, /\bmonospace$/, "--font-mono must end with generic monospace");
  assert.doesNotMatch(terminalSource, /https?:\/\//, "terminal drawer must not reference external URLs");

  // Bundled offline assets carry stream, sizing, toggle and font behavior.
  for (const marker of [
    "/api/terminals/stream?id=", "history=200", "atob", "Uint8Array", "term.resize(",
    "CONNECTING", "RECONNECTING", "SNAPSHOT",
    "JetBrainsMono Nerd Font", "CaskaydiaCove Nerd Font", ".inspector.expanded", ".terminal-vp-state.reconnecting",
  ]) {
    assert.ok(js.includes(marker) || css.includes(marker), `bundled board assets missing ${marker}`);
  }
  assert.match(js, /LIVE \\xB7 /, "bundled app.js must carry the LIVE · status label");
  assert.match(js, /\\u5C55\\u5F00/i, "bundled app.js must carry the 展开 toggle label");
  assert.match(js, /\\u6536\\u8D77/i, "bundled app.js must carry the 收起 toggle label");
});

test("terminal scroll follow ignores programmatic and horizontal scroll while pausing only on upward user scrolling", () => {
  // A tall fixed host with output near the top stays at the top rather than jumping to the blank bottom rows.
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 3, scrollTop: 0, clientHeight: 695, scrollHeight: 2400 }), 0);
  // Output past the visible viewport follows the cursor row and clamps to real scroll bounds.
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 50, scrollTop: 0, clientHeight: 600, scrollHeight: 2400 }), 420);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 50, scrollTop: 420, clientHeight: 600, scrollHeight: 2400 }), 420);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 0, cursorY: 119, scrollTop: 300, clientHeight: 600, scrollHeight: 2400 }), 1800);
  // xterm cursorY is already viewport-relative; scrollback baseY must not shift the wrapper pixel target.
  assert.equal(cursorScrollTop({ screenHeight: 2520, rows: 120, baseY: 30, cursorY: 0, scrollTop: 1825, clientHeight: 695, scrollHeight: 2520 }), 0);
  assert.equal(cursorScrollTop({ screenHeight: 2520, rows: 120, baseY: 30, cursorY: 1, scrollTop: 1825, clientHeight: 695, scrollHeight: 2520 }), 0);
  assert.equal(cursorScrollTop({ screenHeight: 2400, rows: 120, baseY: 30, cursorY: 50, scrollTop: 0, clientHeight: 600, scrollHeight: 2400 }), 420);

  // Programmatic scroll application and horizontal-only scrolling keep the same scrollTop and never pause follow.
  assert.equal(resolveFollowAfterScroll({ previousTop: 420, nextTop: 420, targetTop: 420, maxScroll: 1800 }), null);
  // Genuine upward user scrolling pauses follow.
  assert.equal(resolveFollowAfterScroll({ previousTop: 420, nextTop: 300, targetTop: 420, maxScroll: 1800 }), false);
  // Scrolling down to the cursor follow target or the content bottom resumes follow.
  assert.equal(resolveFollowAfterScroll({ previousTop: 300, nextTop: 420, targetTop: 420, maxScroll: 1800 }), true);
  assert.equal(resolveFollowAfterScroll({ previousTop: 300, nextTop: 1780, targetTop: 420, maxScroll: 1800 }), true);
});

test("board UI brand header renders a live connection count pill with accessible lifecycle semantics", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const mainSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "main.tsx"), "utf8");

  // Live state wiring: initial payload + SSE lifecycle updates without reload, no unsanitized HTML.
  assert.match(mainSource, /source\.addEventListener\("lifecycle"/, "board UI must listen to SSE lifecycle events");
  assert.match(mainSource, /applyLifecycle/, "board UI must apply lifecycle snapshots from initial state and SSE");
  assert.match(mainSource, /data\.lifecycle/, "items/ready payload lifecycle must feed the badge");
  assert.match(mainSource, /setClockNow\(Date\.now\(\)\)/, "countdown tooltip refreshes from shutdownAt");
  assert.equal(/dangerouslySetInnerHTML/.test(mainSource), false);

  // Brand header markup keeps the 52px shell and adds the numeric badge beside herdr-bots / board.
  const brandRule = cssRuleBody(css, ".c-side-brand");
  assert.match(brandRule, /height\s*:\s*52px/, ".c-side-brand stays exactly 52px");
  assert.match(brandRule, /align-items\s*:\s*center/);
  assert.match(brandRule, /padding\s*:\s*0 16px 0 20px/);
  assert.match(cssRuleBody(css, ".c-top-strip"), /height\s*:\s*52px/, ".c-top-strip stays exactly 52px");
  assert.match(mainSource, /class="c-brand-sub">board<\/span>[\s\S]*?c-conn-badge/, "badge sits beside the board label in .c-side-brand");
  assert.match(mainSource, /class=\{`c-conn-badge is-\$\{badge\.tone\}`\}/);
  assert.match(mainSource, /title=\{badge\.title\}/);
  assert.match(mainSource, /aria-label=\{badge\.title\}/);
  assert.match(mainSource, /data-active-sessions=\{lifecycle\.activeSessions\}/);
  assert.match(mainSource, /\{badge\.text\}/, "badge renders the numeric activeSessions text");
  assert.match(mainSource, /const count = lifecycle\.activeSessions;/);

  // Tabular numeric pill states: active cobalt/slate, countdown amber, persistent zero neutral muted.
  const badgeRule = cssRuleBody(css, ".c-conn-badge");
  assert.match(badgeRule, /font-variant-numeric\s*:\s*tabular-nums/);
  assert.match(badgeRule, /font-family\s*:\s*var\(--font-mono\)/);
  assert.match(badgeRule, /display\s*:\s*inline-flex/);
  assert.match(badgeRule, /border-radius\s*:\s*var\(--radius-pill\)/);
  assert.match(badgeRule, /flex-shrink\s*:\s*0/);
  assert.match(badgeRule, /margin-left\s*:\s*auto/);
  assert.match(cssRuleBody(css, ".c-conn-badge.is-active"), /var\(--accent\)/);
  assert.match(cssRuleBody(css, ".c-conn-badge.is-countdown"), /var\(--warn\)/);
  assert.match(cssRuleBody(css, ".c-conn-badge.is-muted"), /var\(--ink-muted\)/);

  // Accessible title/aria semantics match the brief for every lifecycle state.
  assert.match(mainSource, /`\$\{count\} 个活跃连接维持看板运行（归零后 \$\{graceSec\}s 自动关闭）`/);
  assert.match(mainSource, /`0 个活跃连接（看板将在 \$\{remainingSec\}s 内自动关闭）`/);
  assert.match(mainSource, /"0 个活跃连接（自动托管模式）"/);
  assert.match(mainSource, /`\$\{count\} 个活跃连接（常驻模式，不会自动关闭）`/);
  assert.match(mainSource, /lifecycle\.autoShutdown && count === 0 && Number\.isFinite\(shutdownAtMs\)/, "countdown tone requires autoShutdown, zero sessions and shutdownAt");
  assert.match(mainSource, /if \(count > 0\) tone = "active";/);
  assert.match(mainSource, /else if \(countingDown\) tone = "countdown";/);

  // Bundled offline assets carry the badge and lifecycle listener.
  for (const marker of ["c-conn-badge", "is-countdown", "is-muted", "lifecycle", "shutdownAt", "autoShutdown"]) {
    assert.ok(js.includes(marker) || css.includes(marker), `bundled assets missing ${marker}`);
  }
  assert.doesNotMatch(js, /https?:\/\/[^\s"']*(?:fonts|cdn|unpkg|jsdelivr)/i, "badge must not add external resources");
});

test("board UI ships the default hc tree view and capture-phase terminal wheel routing", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const terminalSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "terminal.tsx"), "utf8");
  const mainSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "main.tsx"), "utf8");
  const boardTsconfig = readFileSync(join(PACKAGE_ROOT, "tsconfig.board-ui.json"), "utf8");

  // Three-mode Kanban switcher with hc tree as the default view.
  assert.match(mainSource, /useState<"tree" \| "columns" \| "runs">\("tree"\)/, "kanbanMode must default to tree");
  for (const label of ["hc tree", "状态列", "Team / Run"]) {
    assert.ok(mainSource.includes(`>${label}</button>`), `main.tsx must render the ${label} mode button`);
  }
  assert.match(mainSource, /buildTerminalForest\(visibleTerminals\)/, "tree mode must build the forest from visible terminals");
  assert.match(mainSource, /已结束历史终端 \(\{finishedCount\}\)/, "finished-only subtrees must collapse into a labeled history section");
  assert.match(mainSource, /function renderTreeRows|const renderTreeRows/, "tree rows must render recursively");
  assert.match(mainSource, /toggleTreeCollapsed/, "chevron must toggle tree collapse");
  assert.match(mainSource, /term-tree-row/, "tree rows must carry connector/layout classes");
  assert.match(mainSource, /class="term-tree-main"[\s\S]{0,400}onClick=\{\(\) => openTerminal\(terminal\.address\)\}/, "row body click must open the terminal drawer");
  assert.match(mainSource, /term-tree-ask/, "linked open asks must render an inline ask badge on tree rows");

  // Tree styles: connectors, chevrons, finished history, zero-overflow containment.
  for (const selector of [
    ".term-tree-view", ".term-tree-panel", ".term-tree-children", ".term-tree-row",
    ".term-tree-chevron", ".term-tree-chevron-spacer", ".term-tree-title", ".term-tree-addr",
    ".term-tree-meta", ".term-tree-ask", ".term-tree-history", ".term-tree-history-toggle",
  ]) {
    assert.ok(css.includes(selector), `styles.css missing ${selector}`);
  }
  assert.match(css, /\.term-tree-children\s*\{[^}]*border-left\s*:\s*1px solid/, "children container must draw a vertical tree connector");
  assert.match(css, /\.term-tree-children > \.term-tree-item > \.term-tree-row::before\s*\{[^}]*border-top\s*:\s*1px solid/, "child rows must draw a horizontal connector");
  assert.match(cssRuleBody(css, ".term-tree-view"), /min-width\s*:\s*0/, "tree view must not force horizontal overflow");
  assert.match(cssRuleBody(css, ".term-tree-main"), /min-width\s*:\s*0/, "tree rows must shrink within the viewport");

  // Shared pure modules are part of both TypeScript projects and the offline bundle.
  assert.match(boardTsconfig, /"src\/core\/terminal-tree\.ts"/, "terminal-tree.ts must be included in tsconfig.board-ui.json");
  assert.match(boardTsconfig, /"src\/core\/terminal-scroll\.ts"/, "terminal-scroll.ts must be included in tsconfig.board-ui.json");
  for (const marker of ["hc tree", "已结束历史终端", "term-tree-children", "term-tree-history-toggle"]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)), `bundled app.js missing ${marker}`);
  }

  // Terminal wheel listener runs in capture phase with passive disabled and delegates to the pure router.
  assert.match(terminalSource, /resolveWheelRoute/, "terminal.tsx must use resolveWheelRoute");
  assert.match(terminalSource, /addEventListener\("wheel", handleWheel, \{ capture: true, passive: false \}\)/, "wheel listener must capture with passive false");
  assert.match(terminalSource, /removeEventListener\("wheel", handleWheel, \{ capture: true \}\)/, "wheel listener must be removed on cleanup");
  assert.match(terminalSource, /event\.preventDefault\(\)/, "handled wheel events must prevent default xterm scrolling");
  assert.match(terminalSource, /event\.stopPropagation\(\)/, "handled wheel events must stop propagation to xterm");
  assert.match(terminalSource, /term\.scrollLines\(route\.xtermScrollLines\)/, "route must drive xterm scrollback");
  assert.match(terminalSource, /buffer\.viewportY[\s\S]{0,120}buffer\.baseY/, "wheel routing must read xterm scrollback position");
  assert.match(terminalSource, /route\.stickToBottom !== null[\s\S]{0,100}stickToBottomRef\.current = route\.stickToBottom/, "wheel route must update sticky-bottom follow");
  for (const marker of ['addEventListener("wheel", handleWheel, { capture: true, passive: false })', "resolveWheelRoute", "term.scrollLines(route.xtermScrollLines)", "term-tree-chevron", "已结束历史终端"]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)), `bundled app.js missing ${marker}`);
  }
});

test("board UI terminal drawer supports interactive mode, clipboard fallback and padded scroll targeting", () => {
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const terminalSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "terminal.tsx"), "utf8");
  const clipboardSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "clipboard.ts"), "utf8");
  const mainSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "main.tsx"), "utf8");
  const streamSource = readFileSync(join(PACKAGE_ROOT, "src", "core", "terminal-stream.ts"), "utf8");
  const boardTsconfig = readFileSync(join(PACKAGE_ROOT, "tsconfig.board-ui.json"), "utf8");

  // Shared pure modules and offline bundle wiring.
  assert.match(boardTsconfig, /"src\/core\/terminal-stream\.ts"/, "terminal-stream.ts must be included in tsconfig.board-ui.json");
  assert.match(terminalSource, /from "\.\/clipboard\.js"/, "terminal drawer must share the clipboard helper");
  assert.match(terminalSource, /filterMouseTrackingBytes/, "chunk handler must filter mouse-tracking bytes");
  assert.match(terminalSource, /filterMouseTrackingText/, "snapshot handler must filter mouse-tracking text");
  assert.match(terminalSource, /findLastContentRow/, "scroll targeting must scan the last content row");
  assert.match(terminalSource, /resolveScrollTargetRow/, "scroll targeting must take max(cursorY, lastContentRow)");
  assert.match(terminalSource, /paddingTop:\s*padding\.paddingTop/, "cursor scroll must account for wrapper top padding");
  assert.match(terminalSource, /paddingBottom:\s*padding\.paddingBottom/, "cursor scroll must account for wrapper bottom padding");
  assert.match(streamSource, /MOUSE_TRACKING_MODES: readonly number\[\] = \[1000, 1002, 1003, 1006, 1015, 1016\]/, "all tracked mouse modes must be listed");

  // Interactive mode request, toggle, input queue, resize debounce and honest status.
  assert.match(terminalSource, /modeQuery = modePref === "interactive" \? "interactive" : "observe"/, "drawer must request interactive mode by default");
  assert.match(terminalSource, /const sizeQuery = modeQuery === "interactive" \? `&cols=\$\{initialCols\}&rows=\$\{initialRows\}` : ""/, "only interactive streams carry fit cols/rows");
  assert.match(terminalSource, /&history=200&mode=\$\{modeQuery\}\$\{sizeQuery\}/, "stream query must carry mode and interactive-only size");
  assert.match(terminalSource, /type TerminalMode = "interactive" \| "observe"/, "drawer must type the two modes");
  assert.match(terminalSource, />交互<\/button>/, "toolbar must offer 交互 mode");
  assert.match(terminalSource, />只读<\/button>/, "toolbar must offer 只读 mode");
  assert.match(terminalSource, /INTERACTIVE · /, "interactive status must render INTERACTIVE · cols×rows");
  assert.match(terminalSource, /resolveTerminalModeView\(/, "drawer mode state must be computed by the shared pure helper");
  assert.match(terminalSource, /setFallbackReason\(null\)/, "new connections must clear stale fallback reasons");
  assert.match(terminalSource, /loadSnapshot = async \(\) => \{[\s\S]{0,120}setFallbackReason\(null\)/, "snapshot mode must not keep a stale interactive preference");
  assert.match(terminalSource, /"\/api\/terminals\/input"/, "interactive onData must post to /api/terminals/input");
  assert.match(terminalSource, /"\/api\/terminals\/resize"/, "debounced fit must post to /api/terminals/resize");
  assert.match(terminalSource, /splitUtf8Text\(text\)/, "large input batches must be split at the 64 KiB UTF-8 boundary");
  assert.match(terminalSource, /encodeUtf8Base64\(chunk\)/, "keyboard input must encode UTF-8 to base64");
  assert.match(terminalSource, /inputQueueRef\.current = inputQueueRef\.current\.then/, "input delivery must preserve order through a sequential queue");
  assert.match(terminalSource, /term\.options\.disableStdin = false/, "interactive meta must enable xterm stdin");
  assert.match(terminalSource, /term\.focus\(\)/, "interactive terminal must receive focus");
  assert.match(terminalSource, /fit\.fit\(\)/, "interactive mode must fit 1:1 into the container");
  assert.match(css, /\.terminal-mode-toggle\s*\{/, "toolbar mode toggle styles must exist");
  assert.match(css, /\.terminal-vp-state\.interactive\s*\{[^}]*color\s*:\s*#34d399/, "INTERACTIVE status must be green");

  // Clipboard fallback and keyboard shortcuts.
  assert.match(clipboardSource, /clipboard\??\.writeText/, "clipboard helper must use the async clipboard API in secure contexts");
  assert.match(clipboardSource, /window\.isSecureContext/, "clipboard helper must probe secure context");
  assert.match(clipboardSource, /document\.execCommand\("copy"\)/, "clipboard helper must fall back to execCommand copy");
  assert.match(clipboardSource, /createElement\("textarea"\)/, "clipboard fallback must use a hidden textarea");
  assert.match(clipboardSource, /textarea\.select\(\)/, "clipboard fallback must select the textarea");
  assert.match(terminalSource, /attachCustomKeyEventHandler/, "drawer must wire custom terminal key handling");
  assert.match(terminalSource, /已复制选中内容/, "copy action must toast 已复制选中内容");
  assert.match(terminalSource, /key === "v"/, "paste shortcut must pass through");
  assert.match(terminalSource, /return interactiveActiveRef\.current/, "Ctrl+C without selection must send x03 only in interactive mode");
  assert.match(terminalSource, />复制选区<\/span>/, "toolbar must include a 复制选区 button");
  assert.match(terminalSource, /onToastRef\.current\(copied \? "已复制选中内容"/, "selection copy must report clipboard success honestly");
  assert.match(mainSource, /copyTextToClipboard\(command\)/, "attach command copy must reuse the shared clipboard helper");

  // Esc handling: interactive focused terminal stops propagation; observe/snapshot closes.
  assert.match(terminalSource, /event\.key === "Escape" && interactiveActiveRef\.current/, "Esc must be intercepted only in interactive mode");
  assert.match(terminalSource, /event\.stopPropagation\(\)/, "focused interactive Esc must not reach the drawer close listener");

  // Bundled offline assets carry the new behavior.
  for (const markerText of [
    "/api/terminals/input", "/api/terminals/resize", "INTERACTIVE", "已复制选中内容",
    "execCommand", "attachCustomKeyEventHandler", "clipboard", "filterMouseTracking",
  ]) {
    assert.ok(js.includes(markerText) || js.includes(escapeUnicode(markerText)), `bundled app.js missing ${markerText}`);
  }
  for (const markerText of ["交互", "只读", "复制选区"]) {
    assert.ok(js.includes(markerText) || js.includes(escapeUnicode(markerText)), `bundled app.js missing ${markerText}`);
  }
});

function escapeUnicode(text: string): string {
  return [...text].map(ch => (ch.codePointAt(0)! > 0x7f ? `\\u${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` : ch)).join("");
}

test("board UI terminal drawer exposes the gentle interrupt button wired to /api/terminals/interrupt", () => {
  const jsRaw = readFileSync(join(bundledDir, "app.js"), "utf8");
  const js = jsRaw.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  const terminalSource = readFileSync(join(PACKAGE_ROOT, "src", "board-ui", "terminal.tsx"), "utf8");
  const label = "温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）";
  assert.ok(terminalSource.includes(label), "drawer interrupt label must match the contract");
  assert.match(terminalSource, /aria-label="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl\+C，不结束进程）"/);
  assert.match(terminalSource, /title="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl\+C，不结束进程）"/);
  assert.match(terminalSource, /disabled=\{terminal\.state !== "live" \|\| interrupting\}/, "interrupt button must disable on non-live terminals and in-flight requests");
  assert.match(terminalSource, /fetch\("\/api\/terminals\/interrupt",\s*\{[\s\S]{0,260}method:\s*"POST"[\s\S]{0,260}body:\s*JSON\.stringify\(\{ id: terminal\.address \}\)/,
    "interrupt click must POST the terminal address to the interrupt API");
  assert.ok(terminalSource.includes("已发送中断: "), "successful interrupt must show a concise toast");
  assert.match(terminalSource, />中断<\/span>/, "toolbar must render the 中断 label");
  assert.equal(/dangerouslySetInnerHTML/.test(terminalSource), false);
  assert.ok(js.includes("/api/terminals/interrupt"), "bundle must contain the interrupt endpoint");
  assert.ok(js.includes("已发送中断: "), "bundle must contain the interrupt toast");
  assert.ok(js.includes(label), "bundle must contain the interrupt tooltip label");
  assert.ok(js.includes("中断"), "bundle must render the 中断 button");
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  assert.match(cssRuleBody(css, ".inspector-actions-group"), /flex-wrap\s*:\s*wrap/, "toolbar actions must wrap instead of overflowing horizontally");
});
