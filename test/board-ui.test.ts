import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { cursorScrollTop, resolveFollowAfterScroll } from "@herdr-bots/board-ui/shared/lib/terminal-scroll";

const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
const boardUi = join(PACKAGE_ROOT, "packages", "board-ui", "src");
const readSource = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");
const readBundledCss = () => readFileSync(join(bundledDir, "styles.css"), "utf8");
const readBundledJs = () => readFileSync(join(bundledDir, "app.js"), "utf8");
const indexCssPath = "app/styles/index.css";

function escapeUnicode(text: string): string {
  return [...text].map(ch => (ch.codePointAt(0)! > 0x7f ? `\\u${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}` : ch)).join("");
}

function cssRuleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
}

function classTokensFrom(source: string, pattern: RegExp): string[] {
  const match = pattern.exec(source);
  return match ? match[1].split(/\s+/).filter(Boolean) : [];
}

function assertIncludesTokens(actual: string[], expected: string[], where: string): void {
  for (const token of expected) {
    assert.ok(actual.includes(token), `${where} must keep Tailwind utility ${token}`);
  }
}

test("board UI builds into the packaged offline static assets without old handwritten copies", () => {
  assert.equal(existsSync(join(PACKAGE_ROOT, "assets", "board")), false, "assets/board must be removed");
  for (const file of ["index.html", "app.js", "styles.css"]) {
    assert.equal(existsSync(join(bundledDir, file)), true, `${file} must be built into ${bundledDir}`);
  }
  const html = readFileSync(join(bundledDir, "index.html"), "utf8");
  const js = readBundledJs();
  const css = readBundledCss();

  assert.match(html, /<title>herdr-bots board<\/title>/);
  for (const [attr, file] of [["href", "styles.css"], ["src", "app.js"]]) {
    const asset = Array.from(html.matchAll(new RegExp(`${attr}="([^"]+)"`, "g")), match => match[1])
      .find(url => url.endsWith(file));
    assert.equal(asset, `./${file}`);
    for (const base of ["/", "/apps/board/"]) {
      assert.equal(new URL(asset!, `https://example.org${base}`).pathname, base + file);
    }
  }
  assert.equal(/<script(?![^>]*src=)/.test(html), false, "index.html must not use inline scripts");
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, "no external HTML resources");
  assert.doesNotMatch(css, /@import\s+url\(\s*["']?https?:/i, "no remote CSS imports");
  assert.doesNotMatch(css, /url\(\s*["']?https?:/i, "no remote CSS resources");
  assert.doesNotMatch(css, /\/home\/[^/\s]+\/|\/Users\/[^/\s]+\/|\/tmp\/|file:\/\//, "built CSS must not leak local absolute paths");
  assert.doesNotMatch(js, /\/home\/[^/\s]+\/|\/Users\/[^/\s]+\/|\/tmp\/|file:\/\//, "built JS must not leak local absolute paths");
  assert.ok(js.includes("board artifact add"), "the artifact empty state points to the Board CLI");

  for (const marker of [
    "/api/events", "EventSource", "/api/terminals", "/api/terminals/read", "/api/terminals/kill",
    "/api/terminals/rm", "/api/terminals/interrupt", "/api/terminals/transcript", "/api/items/submit",
    "/api/items/file", "/api/items/deliver", "/api/workspaces",
    "hc attach ", "window.location.hash", "item=", "delivery_failed", "multiselect", "boolean",
    "submit", "xterm", "disableStdin", "proposeDimensions", ".xterm", "摘要", "交互终端", "只读终端",
    "isError", "durationMs", "compaction",
  ]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)), `app.js missing ${marker}`);
  }
  assert.ok(js.length > 200_000, "bundle should include Preact and xterm");
  for (const file of ["main.tsx", "app/App.tsx", "shared/ui/MarkdownView.tsx"]) {
    const source = readSource(file);
    assert.equal(/dangerouslySetInnerHTML/.test(source), false, `${file} must not inject unsanitized HTML`);
  }
  assert.equal(/\bimport\s+.+\s+from\s+["']/.test(js), false, "bundle must be self-contained with no ESM imports");
  assert.equal(/\brequire\(["']/.test(js), false, "browser bundle must not require third-party modules");

  assert.match(css, /\/\*! tailwindcss v4/, "styles.css must be compiled by Tailwind CSS v4");
  assert.match(css, /@layer utilities/, "Tailwind utilities layer must be emitted");
  for (const marker of [
    ".terminal-surface", ".terminal-surface-wrap", ".anchor-highlight:before",
    ".md-doc", "text-spacing-trim:space-all", "@keyframes anchorFlash", "@keyframes livePulse",
    ".grid-cols-\\[214px_minmax\\(0\\,1fr\\)\\]", ".w-\\[min\\(920px\\,92vw\\)\\]",
    ".peer-checked\\:bg-accent", ".last\\:after\\:bg-surface",
  ]) {
    assert.ok(css.includes(marker), `styles.css missing Tailwind v4 marker ${marker}`);
  }
  assert.ok(css.includes(".h-\\[52px\\]"), "Tailwind 52px header utility must be emitted");
  assert.match(cssRuleBody(css, ".h-\\[52px\\]"), /height\s*:\s*52px/);
  assert.match(cssRuleBody(css, ".items-center"), /align-items\s*:\s*center/);
  for (const legacy of [
    ".c-shell", ".c-sidebar", ".c-top-strip", ".c-triage-row", ".c-focus-inner", ".c-conn-badge",
    ".tcard", ".inspector", ".transcript-tool", ".field-group", ".multi-option", ".bool-row",
    ".select-control", ".textarea-control", ".proto-corner", ".proto-pill",
  ]) {
    assert.equal(css.includes(legacy), false, `legacy handwritten selector ${legacy} must not ship`);
  }
  for (const marker of [
    "h-[52px]", "grid-cols-[214px_minmax(0,1fr)]", "terminal-surface", "anchor-highlight", "font-mono", "tabular-nums",
  ]) {
    assert.ok(js.includes(marker), `app.js missing Tailwind utility class ${marker}`);
  }

  const check = spawnSync(process.execPath, ["--check", join(bundledDir, "app.js")], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
});

test("board UI direct-link highlight stays restrained without residual frames", () => {
  const css = readBundledCss();
  const appSource = readSource("app/App.tsx");
  const deepLinksSource = readSource("app/providers/useBoardDeepLinks.ts");
  const rowSource = readSource("entities/ask-item/ui.tsx");
  const detailSource = readSource("widgets/inbox-workspace/ItemDetail.tsx");

  assert.doesNotMatch(detailSource, /max-w-\[650px\][^"]*\b(?:border|shadow-)/, "focus reading canvas must not draw a frame around the form");

  const indexCss = readSource(indexCssPath);
  const flashKeyframes = /@keyframes\s+anchorFlash\s*\{([\s\S]*?)\n\}/.exec(indexCss)?.[1] ?? "";
  assert.ok(flashKeyframes, "anchorFlash keyframes must exist in source");
  assert.doesNotMatch(flashKeyframes, /\b(?:box-shadow|border(?:-[a-z]+)?)\s*:/, "anchorFlash must not draw borders or box-shadows");
  assert.match(flashKeyframes, /100%\s*\{[^}]*\bopacity\s*:\s*0(?:\.0+)?\s*;/, "anchorFlash must fully fade to zero at 100%");
  assert.ok(css.includes("@keyframes anchorFlash"), "compiled CSS keeps anchorFlash keyframes");

  const anchorRule = cssRuleBody(css, ".anchor-highlight:before");
  assert.ok(anchorRule, ".anchor-highlight:before rule must exist");
  assert.match(anchorRule, /animation\s*:\s*anchorFlash\b/);
  assert.match(anchorRule, /background\s*:\s*var\(--color-focus-ring\)/);
  const anchorRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes("anchor-highlight"));
  for (const [, selector, body] of anchorRules) {
    assert.doesNotMatch(body, /\b(?:box-shadow|border(?:-[a-z]+)?)\s*:/, `anchor-highlight rule must not add frame styles: ${selector.trim()}`);
    assert.doesNotMatch(body, /\b(?:forwards|both)\b/, `anchor-highlight rule must not hold a residual end state: ${selector.trim()}`);
    assert.doesNotMatch(body, /--color-accent\b/, `anchor-highlight rule must not hard-code a frame accent: ${selector.trim()}`);
  }
  // Selection is a neutral navigation state in the monochrome attention hierarchy.
  assert.match(rowSource, /ROW_ACTIVE = "bg-hover shadow-\[inset_2\.5px_0_0_var\(--color-ink-secondary\)\]/);
  assert.doesNotMatch(rowSource, /--color-accent|bg-accent|text-accent|border-accent/);
  assert.ok(css.includes(".shadow-\\[inset_2\\.5px_0_0_var\\(--color-ink-secondary\\)\\]"));
  assert.match(rowSource, /anchorHighlight \? " anchor-highlight" : ""/, "inbox row must still receive anchor-highlight");
  assert.match(deepLinksSource, /parseHashItem\(\)/, "hash item parsing must remain");
  assert.match(deepLinksSource, /setView\(nextView\)/, "direct-link view switching must remain");
  assert.match(appSource, /useBoardDeepLinks\(/, "App must wire hash deep links through its provider hook");
});

test("board UI terminal drawer and brand header keep their refined layout contracts", () => {
  const css = readBundledCss();
  const js = readBundledJs();
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const sidebarSource = readSource("widgets/sidebar/Sidebar.tsx");
  const topStripSource = readSource("app/ui/TopStrip.tsx");
  const indexCss = readSource(indexCssPath);

  const wrapTokens = classTokensFrom(viewportSource, /class="(terminal-surface-wrap[^"]*)"/);
  assertIncludesTokens(wrapTokens, ["terminal-surface-wrap", "flex", "min-h-0", "flex-1", "px-3", "pt-3", "pb-4", "pl-[14px]"], "terminal wrapper");
  assert.match(viewportSource, /class="terminal-surface"/);
  assert.match(viewportSource, /role="log"/);
  const wrapRule = cssRuleBody(css, ".terminal-surface-wrap");
  assert.match(wrapRule, /background\s*:\s*var\(--color-term-bg\)/, "terminal wrapper keeps the dark surface");
  assert.match(wrapRule, /overflow\s*:\s*auto/, "terminal wrapper scrolls overflow");
  assert.match(wrapRule, /overscroll-behavior\s*:\s*contain/);
  assert.match(wrapRule, /scrollbar-width\s*:\s*thin/);
  assert.match(wrapRule, /-webkit-overflow-scrolling\s*:\s*touch/);
  const hostRule = cssRuleBody(css, ".terminal-surface");
  assert.match(hostRule, /padding\s*:\s*0/);
  assert.match(hostRule, /margin\s*:\s*0/);
  assert.match(hostRule, /width\s*:\s*100%/);
  assert.match(hostRule, /height\s*:\s*100%/);
  assert.match(hostRule, /text-spacing-trim\s*:\s*space-all/);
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
  const fontMono = /--font-mono:\s*([^;]+);/.exec(indexCss)?.[1]?.trim() ?? "";
  assert.ok(fontMono, "--font-mono must be declared in @theme");
  assert.equal(/^ui-monospace\b/.test(fontMono), false);
  assert.doesNotMatch(fontMono, /\bui-monospace\b/);
  assert.match(fontMono, /"DejaVu Sans Mono"/);
  assert.match(fontMono, /"Noto Sans Mono CJK SC"/);
  assert.match(fontMono, /\bmonospace$/);
  assert.match(engineSource, /document\.fonts\?\.ready/);
  assert.doesNotMatch(engineSource, /setTimeout\([\s\S]{0,120}?fit\(\)[\s\S]{0,40}?\},\s*30\)/);
  assert.doesNotMatch(engineSource, /fontSize:\s*\d+\.\d+/);
  assert.match(drawerSource, /const INSPECTOR_DEFAULT = "w-\[min\(920px,92vw\)\] max-\[820px\]:w-screen"/);
  assert.match(drawerSource, /const INSPECTOR_EXPANDED = "w-screen max-w-screen"/);
  assert.match(cssRuleBody(css, ".w-\\[min\\(920px\\,92vw\\)\\]"), /width\s*:\s*min\(920px,\s*92vw\)/);
  assert.match(cssRuleBody(css, ".w-screen"), /width\s*:\s*100vw/);
  assert.match(cssRuleBody(css, ".max-w-screen"), /max-width\s*:\s*100vw/);

  // Brand header keeps the 52px shell, inline 22px SVG badge and tabular connection pill.
  const brandTokens = classTokensFrom(sidebarSource, /<div class="(flex h-\[52px\][^"]*)"/);
  assertIncludesTokens(brandTokens, ["flex", "h-[52px]", "shrink-0", "items-center", "gap-[7px]", "border-b", "border-hairline", "pr-4", "pl-5"], "brand header");
  const topTokens = classTokensFrom(topStripSource, /<header class="(flex h-\[52px\][^"]*)"/);
  assertIncludesTokens(topTokens, ["flex", "h-[52px]", "min-w-0", "shrink-0", "items-center", "border-b", "border-hairline", "bg-surface", "px-[22px]"], "top strip");
  assert.match(topStripSource, /mx-auto flex w-full min-w-0 max-w-\[1240px\]/, "top strip inner width must stay centered at 1240px");
  assert.match(sidebarSource, /<svg class="block shrink-0" width="22" height="22" viewBox="0 0 22 22"/);
  assert.match(sidebarSource, /class="[^"]*text-\[14px\][^"]*text-ink">herdr-bots<\/span>/);
  assert.doesNotMatch(sidebarSource, />\s*board\s*<\/span>/);
  assert.ok(js.includes("h-[52px]") && js.includes("terminal-surface-wrap"));
  assert.ok(js.includes("block shrink-0"));
});

test("board UI terminal drawer streams live ANSI output with true dimensions and honest status", () => {
  const css = readBundledCss();
  const js = readBundledJs();
  const indexCss = readSource(indexCssPath);
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const streamSource = readSource("features/terminal-interactive/useTerminalStream.ts");
  const helpersSource = readSource("features/terminal-interactive/xterm-helpers.ts");
  const sessionSource = readSource("features/terminal-interactive/useTerminalSession.ts");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const appSource = readSource("app/App.tsx");

  assert.match(streamSource, /boardEvents\(`\/api\/terminals\/stream/);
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
  assert.ok(appSource.includes('key={`${selectedTerminal.address}:${Boolean(currentTerminal)}`}'),
    "switching to a reclaimed terminal must remount the drawer without its live stream");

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
  assert.match(drawerSource, /data-expanded=\{expanded\}/);
  assert.match(drawerSource, /`\$\{INSPECTOR_BASE\} \$\{expanded \? INSPECTOR_EXPANDED : INSPECTOR_DEFAULT\}`/);
  assert.ok(drawerSource.includes("展开") && drawerSource.includes("收起"));
  // Terminal viewport status states stay monochrome slate instead of green/amber accents.
  assert.match(indexCss, /--color-term-title:\s*#cbd5e1;/);
  assert.match(indexCss, /--color-term-bright:\s*#e2e8f0;/);
  assert.match(indexCss, /--color-term-state:\s*#94a3b8;/);
  assert.match(indexCss, /--color-term-dim:\s*#64748b;/);
  assert.match(viewportSource, /font-semibold text-term-bright/);
  assert.match(viewportSource, /phase === "live"[\s\S]{0,40}text-term-title/);
  assert.match(viewportSource, /"connecting" \|\| phase === "reconnecting"[\s\S]{0,60}text-term-state/);
  assert.match(viewportSource, /data-state=\{interactiveActive \? "interactive" : phase\}/);
  assert.doesNotMatch(drawerSource + viewportSource + indexCss, /#34d399|#fbbf24/);

  const nerdFonts = ["JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "CaskaydiaCove Nerd Font", "MesloLGS NF", "FiraCode Nerd Font", "Symbols Nerd Font Mono"];
  const fontFamily = /fontFamily:\s*'([^']+)'/.exec(engineSource)?.[1] ?? "";
  const fontMono = /--font-mono:\s*([^;]+);/.exec(indexCss)?.[1]?.trim() ?? "";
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
    "/api/terminals/stream?id=", "history=200", "atob", "Uint8Array", "/api/terminals/resize",
    "CONNECTING", "RECONNECTING", "SNAPSHOT",
    "JetBrainsMono Nerd Font", "CaskaydiaCove Nerd Font", "terminal-surface", "font-mono",
  ]) {
    assert.ok(js.includes(marker) || css.includes(marker), `bundled board assets missing ${marker}`);
  }
  for (const marker of ["LIVE · ", "展开", "收起"]) {
    assert.ok(js.includes(marker), `bundled app.js missing ${marker}`);
  }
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
  const css = readBundledCss();
  const js = readBundledJs();
  const streamSource = readSource("app/providers/useBoardStream.ts");
  const appSource = readSource("app/App.tsx");
  const sidebarSource = readSource("widgets/sidebar/Sidebar.tsx");
  const lifecycleSource = readSource("shared/lib/lifecycle.ts");

  assert.match(streamSource, /source\.addEventListener\("lifecycle"/);
  assert.match(streamSource, /applyLifecycle/);
  assert.match(streamSource, /data\.lifecycle/);
  assert.doesNotMatch(appSource, /setClockNow/);
  assert.equal(/dangerouslySetInnerHTML/.test(appSource + sidebarSource), false);

  assert.match(sidebarSource, />herdr-bots<\/span>[\s\S]*?CONN_BADGE_BASE[\s\S]*?CONN_TONES\[badge\.tone\][\s\S]*?data-tone=\{badge\.tone\}/);
  assert.match(sidebarSource, /title=\{badge\.title\}/);
  assert.match(sidebarSource, /aria-label=\{badge\.title\}/);
  assert.match(sidebarSource, /data-active-sessions=\{lifecycle\.activeSessions\}/);
  assert.match(sidebarSource, /\{badge\.text\}/);
  assert.match(lifecycleSource, /const count = lifecycle\.activeSessions;/);

  const badgeBase = /const CONN_BADGE_BASE = "([^"]+)";/.exec(sidebarSource)?.[1] ?? "";
  assert.ok(badgeBase, "connection badge utility base must exist");
  for (const token of ["font-mono", "tabular-nums", "inline-flex", "items-center", "justify-center", "rounded-pill", "shrink-0", "ml-auto"]) {
    assert.ok(badgeBase.includes(token), `connection badge must keep ${token}`);
  }
  assert.match(cssRuleBody(css, ".rounded-pill"), /border-radius\s*:\s*var\(--radius-pill\)/);
  assert.match(readSource(indexCssPath), /--radius-pill:\s*999px;/);
  assert.match(cssRuleBody(css, ".font-mono"), /font-family\s*:\s*var\(--font-mono\)/);
  assert.match(cssRuleBody(css, ".tabular-nums"), /font-variant-numeric/);
  const tonesBlock = /const CONN_TONES:[^=]*=\s*\{([\s\S]*?)\};/.exec(sidebarSource)?.[1] ?? "";
  assert.match(tonesBlock, /active:\s*"border-line-strong bg-inset text-ink"/);
  assert.doesNotMatch(tonesBlock, /countdown/);
  assert.match(tonesBlock, /muted:\s*"border-hairline bg-inset text-muted"/);
  assert.doesNotMatch(tonesBlock, /accent|attention|warn/);

  assert.doesNotMatch(lifecycleSource + js, /autoShutdown|idleGraceMs|shutdownAt/);
  for (const marker of ["data-tone", "data-active-sessions", "lifecycle", "activeWork", "font-mono"]) {
    assert.ok(js.includes(marker) || css.includes(marker), `bundled assets missing ${marker}`);
  }
  assert.doesNotMatch(js, /https?:\/\/[^\s"']*(?:fonts|cdn|unpkg|jsdelivr)/i);
});

test("board UI ships the default hc tree view and capture-phase terminal wheel routing", () => {
  const css = readBundledCss();
  const js = readBundledJs();
  const appSource = readSource("app/App.tsx");
  const kanbanSource = readSource("widgets/terminal-kanban/TerminalKanban.tsx");
  const treeSource = readSource("widgets/terminal-kanban/TerminalTreeView.tsx");
  const engineSource = readSource("features/terminal-interactive/useTerminalEngine.ts");
  const boardTsconfig = JSON.parse(readSource("../../../tsconfig.board-ui.json"));

  assert.match(appSource, /useState<"tree" \| "columns" \| "runs">\("tree"\)/);
  for (const [mode, label] of [["columns", "看板"], ["tree", "hc 树"], ["runs", "Team / Run"]] as const) {
    assert.ok(
      kanbanSource.includes(`data-terminal-view-mode="${mode}"`) && kanbanSource.includes(label),
      `TerminalKanban must render the ${label} (${mode}) mode button`,
    );
  }
  assert.match(treeSource, /buildTerminalForest\(visibleTerminals\)/);
  assert.match(treeSource, /已结束历史终端 \(\{finishedCount\}\)/);
  assert.match(treeSource, /function TreeRows/);
  assert.match(appSource, /toggleTreeCollapsed/);
  assert.match(treeSource, /aria-label="活跃终端层级"/);
  assert.match(treeSource, /role="button"/);
  assert.match(treeSource, /rowAriaLabel = batchMode[\s\S]{0,120}选择终端 \$\{label\}[\s\S]{0,80}不可管理终端 \$\{label\}[\s\S]{0,60}查看终端 \$\{label\}/);
  assert.match(treeSource, /aria-label=\{rowAriaLabel\}/);
  assert.match(treeSource, /待决 · \{linkedAskId\}/);
  assert.equal(/class="term-tree-main"[\s\S]{0,400}onClick=\{\(\) => onOpenTerminal\(terminal\.address\)\}/.test(treeSource), false, "legacy tree class hooks must be replaced by Tailwind utilities");

  assert.match(treeSource, /m-0 ml-\[17px\] min-w-0 list-none border-l border-hairline p-0 pl-\[14px\]/);
  assert.match(treeSource, /before:-left-\[14px\] before:w-\[14px\] before:border-t before:border-hairline/);
  assert.match(treeSource, /last:after:-left-\[14px\] last:after:w-px last:after:bg-surface/);
  assert.match(treeSource, /min-w-0/);
  assert.ok(css.includes(".border-l"));
  assert.ok(css.includes(".before\\:-left-\\[14px\\]"));
  assert.ok(css.includes(".last\\:after\\:-left-\\[14px\\]"));
  assert.doesNotMatch(treeSource, /--color-accent|bg-accent|text-accent|border-accent/);

  assert.ok(boardTsconfig.include.includes("packages/board-ui/src/**/*.ts"));
  for (const name of ["terminal-tree", "terminal-scroll"]) assert.ok(readSource(`shared/lib/${name}.ts`));
  for (const marker of ["hc 树", "看板", "已结束历史终端", "查看终端", "needs_attention"]) {
    assert.ok(js.includes(marker) || js.includes(escapeUnicode(marker)) || css.includes(marker), `bundled assets missing ${marker}`);
  }

  assert.match(engineSource, /resolveWheelRoute/);
  assert.match(engineSource, /addEventListener\("wheel", handleWheel, \{ capture: true, passive: false \}\)/);
  assert.match(engineSource, /removeEventListener\("wheel", handleWheel, \{ capture: true \}\)/);
  assert.match(engineSource, /event\.preventDefault\(\)/);
  assert.match(engineSource, /event\.stopPropagation\(\)/);
  assert.match(engineSource, /term\.scrollLines\(route\.xtermScrollLines\)/);
  assert.match(engineSource, /buffer\.viewportY[\s\S]{0,120}buffer\.baseY/);
  assert.match(engineSource, /route\.stickToBottom !== null[\s\S]{0,100}stickToBottomRef\.current = route\.stickToBottom/);
  for (const marker of ["查看终端", "已结束历史终端"]) {
    assert.ok(js.includes(marker), `bundled app.js missing ${marker}`);
  }
});

test("board UI terminal drawer supports interactive mode, clipboard fallback and padded scroll targeting", () => {
  const css = readBundledCss();
  const js = readBundledJs();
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
  const streamCore = readSource("shared/lib/terminal-stream.ts");
  const boardTsconfig = JSON.parse(readSource("../../../tsconfig.board-ui.json"));
  assert.ok(boardTsconfig.include.includes("packages/board-ui/src/**/*.ts"));
  assert.match(engineSource, /from "\.\.\/\.\.\/shared\/lib\/clipboard\.js"/);
  assert.match(streamSource, /if \(!interactiveActiveRef\.current\) \{\s*const filtered = filterMouseTrackingBytes/);
  assert.match(engineSource, /term\.onBinary\(/);
  assert.match(engineSource, /term\.modes\.mouseTrackingMode !== "none"/);
  assert.match(streamSource, /filterMouseTrackingText/);
  assert.match(helpersSource, /findLastContentRow/);
  assert.match(helpersSource, /resolveScrollTargetRow/);
  assert.match(helpersSource, /paddingTop:\s*padding\.paddingTop/);
  assert.match(helpersSource, /paddingBottom:\s*padding\.paddingBottom/);
  assert.match(streamCore, /MOUSE_TRACKING_MODES: readonly number\[\] = \[9, 1000, 1002, 1003, 1006, 1015, 1016\]/);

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
  assert.ok(engineSource.includes("requestTerminalInput(streamId, payload)"));
  assert.ok(streamSource.includes("requestTerminalResize(streamId, cols, rows)"));
  assert.match(engineSource, /splitUtf8Text\(text\)/);
  assert.match(engineSource, /encodeUtf8Base64\(chunk\)/);
  assert.match(engineSource, /inputQueueRef\.current = inputQueueRef\.current\.then/);
  assert.match(engineSource, /term\.options\.disableStdin = false/);
  assert.match(engineSource, /term\.focus\(\)/);
  assert.match(engineSource, /fit\.fit\(\)/);
  assert.match(drawerSource, /const MODE_BTN_ACTIVE = "bg-surface font-semibold text-ink"/);
  assert.match(drawerSource, /const MODE_BTN_IDLE = "bg-transparent text-muted"/);
  assert.match(drawerSource, /inline-flex items-center gap-\[2px\] rounded-sm border border-hairline bg-subtle p-\[2px\]/);
  assert.match(viewportSource, /font-semibold text-term-bright/);
  assert.ok(css.includes(".peer-checked\\:bg-accent"));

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
    "execCommand", "attachCustomKeyEventHandler", "clipboard",
  ]) {
    assert.ok(js.includes(markerText), `bundled app.js missing ${markerText}`);
  }
  for (const markerText of ["摘要", "交互终端", "只读终端", "复制选区"]) {
    assert.ok(js.includes(markerText) || js.includes(escapeUnicode(markerText)), `bundled app.js missing ${markerText}`);
  }
});

test("board UI terminal drawer exposes the gentle interrupt button wired to /api/terminals/interrupt", () => {
  const jsRaw = readBundledJs();
  const js = jsRaw.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const actionsSource = readSource("features/terminal-actions/useTerminalActions.ts");
  const label = "温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）";
  assert.ok(drawerSource.includes(label));
  assert.match(drawerSource, /aria-label="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl\+C，不结束进程）"/);
  assert.match(drawerSource, /title="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl\+C，不结束进程）"/);
  assert.match(drawerSource, /disabled=\{terminal\.state !== "live" \|\| actions\.interrupting\}/);
  assert.ok(actionsSource.includes("await requestInterruptTerminal(terminal.address)"));
  assert.ok(actionsSource.includes("已发送中断: "));
  assert.match(drawerSource, />中断<\/span>/);
  assert.equal(/dangerouslySetInnerHTML/.test(drawerSource + actionsSource), false);
  assert.ok(js.includes("/api/terminals/interrupt"));
  assert.ok(js.includes("已发送中断: "));
  assert.ok(js.includes(label));
  assert.ok(js.includes("中断"));
  assert.match(drawerSource, /inline-flex flex-wrap items-center gap-1\.5/);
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
  assert.match(drawerSource, /useState<"summary" \| "terminal">\(historical \? "summary" : "terminal"\)/);
  assert.match(drawerSource, /hidden=\{pane === "summary"\}/);
  assert.match(viewportSource, /hidden \? "hidden" : "flex min-h-0 flex-1 flex-col bg-term-bg"/);
  assert.match(viewportSource, /aria-hidden=\{hidden\}/);

  // Summary meta bar, user card, assistant markdown, collapsed thinking, default-collapsed tool bar, compaction.
  assert.match(transcriptPanel, /transcriptMetaParts/);
  assert.match(transcriptPanel, /onRefresh/);
  assert.match(transcriptPanel, /已截断/);
  assert.match(transcriptEntry, /entry\.kind === "user"/);
  assert.match(transcriptEntry, /SafeMarkdown source=\{entry\.text\}/);
  assert.match(transcriptEntry, /<details class="rounded-sm border border-hairline bg-subtle px-2\.5 py-1\.5">/);
  assert.match(transcriptEntry, /思考过程/);
  assert.match(transcriptEntry, /const \[expanded, setExpanded\] = useState\(false\)/);
  assert.match(transcriptEntry, /toolArgumentsSummary\(entry\)/);
  assert.match(transcriptEntry, /isError<\/span>/);
  assert.match(transcriptEntry, /toolDurationLabel\(entry\)/);
  assert.match(transcriptEntry, /role="separator"/);
  assert.match(transcriptEntry, /compactionLabel\(entry\.tokensBefore\)/);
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

test("board UI small controls, validation error states and neutral badges keep their computed contracts", () => {
  const css = readBundledCss();
  const indexCss = readSource(indexCssPath);
  const classesSource = readSource("shared/ui/classes.ts");
  const askFormSource = readSource("features/ask-form/AskForm.tsx");
  const topStripSource = readSource("app/ui/TopStrip.tsx");
  const controlsSource = readSource("app/ui/WorkspaceControls.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const answeredSource = readSource("widgets/inbox-workspace/AnsweredDetail.tsx");
  const filePaneSource = readSource("widgets/inbox-workspace/FileSplitPane.tsx");
  const transcriptPanelSource = readSource("features/terminal-transcript/TranscriptPanel.tsx");

  // Button size utilities must never share an element with conflicting size classes.
  const btnBase = /const BTN_BASE = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  const btnSize = /const BTN_SIZE = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  const btnSm = /const BTN_SM = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  assert.ok(btnBase && btnSize && btnSm, "button utility constants must exist");
  assert.doesNotMatch(btnBase, /\b(?:px|py)-|\btext-\[/, "BTN_BASE must not contain conflicting padding or font-size utilities");
  assert.deepEqual(btnSize.split(/\s+/).sort(), ["px-3", "py-[7px]", "text-[13px]"]);
  assert.deepEqual(btnSm.split(/\s+/).sort(), ["px-2.5", "py-[5px]", "text-[12.5px]"]);
  assert.doesNotMatch(btnSize, /px-2\.5|py-\[5px\]|text-\[12\.5px\]/);
  for (const source of [controlsSource, drawerSource, answeredSource, filePaneSource, transcriptPanelSource]) {
    assert.ok(source.includes("${BTN_BASE} ${BTN_SM}"), "small buttons must compose BTN_BASE with BTN_SM explicitly");
  }
  assert.ok(askFormSource.includes("${BTN_BASE} ${BTN_SIZE} ${BTN_PRIMARY}"));
  assert.ok(askFormSource.includes("${BTN_BASE} ${BTN_SM} ${BTN_GHOST}"));
  assert.equal(/\$\{BTN_BASE\} \$\{BTN_SIZE\} \$\{BTN_SM\}/.test(classesSource), false);
  for (const marker of [".px-2\\.5", ".py-\\[5px\\]", ".text-\\[12\\.5px\\]", ".px-3", ".py-\\[7px\\]", ".text-\\[13px\\]"]) {
    assert.ok(css.includes(marker), `Tailwind CSS must emit ${marker}`);
  }

  // Validation errors keep danger borders and red focus rings in every interaction state.
  const fieldBase = /const FIELD_CONTROL_BASE = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  const fieldNormal = /const FIELD_CONTROL = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  const fieldError = /const FIELD_CONTROL_ERROR = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  assert.ok(fieldBase && fieldNormal && fieldError, "field control utility constants must exist");
  assert.match(fieldBase, /rounded-\[8px\]/);
  assert.doesNotMatch(fieldBase, /hover:border-line-strong|focus:border-focus|focus:shadow-/);
  assert.match(fieldNormal, /hover:border-line-strong/);
  assert.match(fieldNormal, /focus:border-focus/);
  assert.match(fieldNormal, /focus:shadow-\[0_0_0_3px_var\(--color-focus-ring\)\]/);
  assert.match(fieldError, /\bborder-danger\b/);
  assert.match(fieldError, /focus:border-danger/);
  assert.match(fieldError, /focus:shadow-\[0_0_0_3px_rgba\(185,28,28,0\.14\)\]/);
  assert.doesNotMatch(fieldError, /hover:border-line-strong|focus:border-focus|--color-focus-ring/);
  assert.match(askFormSource, /error \? `\$\{FIELD_CONTROL_BASE\} \$\{FIELD_CONTROL_ERROR\}` : `\$\{FIELD_CONTROL_BASE\} \$\{FIELD_CONTROL\}`/);
  assert.doesNotMatch(askFormSource, /FIELD_GROUP_ERROR_FOCUS/);
  assert.match(askFormSource, /const MULTI_OPTION_BASE = "[^"]*rounded-\[8px\]/);
  assert.match(askFormSource, /const BOOL_ROW_BASE = "[^"]*rounded-\[8px\]/);
  assert.match(askFormSource, /rounded-\[8px\] border border-danger-border/);
  assert.ok(css.includes(".focus\\:border-danger"));
  assert.ok(css.includes(".focus\\:shadow-\\[0_0_0_3px_rgba\\(185\\,28\\,28\\,0\\.14\\)\\]"));
  assert.match(indexCss, /html\s*\{[^}]*color-scheme:\s*light/);

  // Neutral badges keep the hairline border; non-neutral tones keep transparent hairline borders.
  const badgeBase = /const BADGE_BASE = "([^"]+)"/.exec(classesSource)?.[1] ?? "";
  const badgeTones = /const BADGE_TONES[^=]*=\s*\{([\s\S]*?)\};/.exec(classesSource)?.[1] ?? "";
  assert.doesNotMatch(badgeBase, /border-transparent/, "BADGE_BASE must not override neutral border color");
  assert.match(badgeBase, /\bborder\b/);
  assert.match(badgeTones, /neutral:\s*"border-hairline bg-subtle text-ink-secondary"/);
  for (const tone of ["working", "attention", "warn", "ok", "danger"]) {
    assert.match(badgeTones, new RegExp(`${tone}:\\s*"border-transparent `), `${tone} badge keeps transparent border`);
  }
});

test("board UI enforces monochrome attention discipline with accents reserved for human intervention", () => {
  const indexCss = readSource(indexCssPath);
  const dotSource = readSource("shared/ui/Dot.tsx");
  const rowSource = readSource("entities/ask-item/ui.tsx");
  const topStripSource = readSource("app/ui/TopStrip.tsx");
  const sidebarSource = readSource("widgets/sidebar/Sidebar.tsx");
  const columnsSource = readSource("widgets/terminal-kanban/TerminalColumnsView.tsx");
  const treeSource = readSource("widgets/terminal-kanban/TerminalTreeView.tsx");
  const drawerSource = readSource("widgets/terminal-drawer/TerminalDrawer.tsx");
  const viewportSource = readSource("features/terminal-interactive/TerminalViewport.tsx");
  const detailSource = readSource("widgets/inbox-workspace/ItemDetail.tsx");
  const answeredSource = readSource("widgets/inbox-workspace/AnsweredDetail.tsx");
  const transcriptSource = readSource("features/terminal-transcript/TranscriptEntryView.tsx");

  // Working / idle / finished / neutral statuses collapse into slate scale.
  assert.match(indexCss, /--color-working:\s*#475569;/);
  assert.match(indexCss, /--color-working-soft:\s*#f1f5f9;/);
  assert.match(indexCss, /--color-ok:\s*#64748b;/);
  assert.match(indexCss, /--color-ok-soft:\s*#f1f5f9;/);
  assert.match(dotSource, /working:\s*"bg-working"/);
  assert.match(dotSource, /finished:\s*"bg-ok"/);
  assert.match(dotSource, /ok:\s*"bg-ok"/);

  // Accents remain for pending open asks, delivery_failed, needs_attention/blocked and isError.
  assert.match(indexCss, /--color-attention:\s*#a65505;/);
  assert.match(indexCss, /--color-danger:\s*#b91c1c;/);
  assert.match(dotSource, /needs_attention:\s*"bg-attention"/);
  assert.match(dotSource, /warn:\s*"bg-attention"/);
  assert.match(dotSource, /danger:\s*"bg-danger"/);
  assert.match(columnsSource, /needs_attention[\s\S]{0,120}border-attention-border bg-\[color-mix\(in_srgb,var\(--color-attention-soft\)_45%/);
  assert.match(treeSource, /attention[\s\S]{0,120}--color-attention-soft/);
  assert.match(answeredSource, /st === "delivery_failed"[\s\S]{0,140}border-danger-border bg-danger-soft/);
  assert.match(answeredSource, /st === "delivering"[\s\S]{0,180}border-hairline bg-subtle/);
  assert.match(transcriptSource, /entry\.isError \? "border-danger-border bg-danger-soft"/);

  // Generic navigation/selection/status surfaces avoid the primary accent.
  assert.doesNotMatch(rowSource, /--color-accent|bg-accent|text-accent|border-accent/);
  assert.doesNotMatch(treeSource, /--color-accent|bg-accent|text-accent|border-accent/);
  assert.doesNotMatch(topStripSource, /accent/);
  assert.doesNotMatch(sidebarSource, /accent/);
  assert.doesNotMatch(viewportSource, /accent|#34d399|#fbbf24/);
  const modeActive = /const MODE_BTN_ACTIVE = "([^"]+)"/.exec(drawerSource)?.[1] ?? "";
  assert.ok(modeActive && !/accent|attention|warn/.test(modeActive), "active terminal mode toggle must stay neutral");
  const fileChipActive = /const FILE_CHIP_ACTIVE = "([^"]+)"/.exec(detailSource)?.[1] ?? "";
  assert.ok(fileChipActive && !/accent|attention|warn/.test(fileChipActive), "active file chip must stay neutral");
});
