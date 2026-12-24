import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/core/paths.js";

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
  assert.match(wrapRule, /overflow\s*:\s*hidden/, "terminal wrapper clips overflow");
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
  assert.match(cssRuleBody(css, ".inspector"), /width\s*:\s*min\(760px,\s*94vw\)/, "inspector drawer widens to 760px");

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
