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
