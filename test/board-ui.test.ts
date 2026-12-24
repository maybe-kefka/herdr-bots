import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/core/paths.js";

const sourceDir = join(PACKAGE_ROOT, "assets", "board");
const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");

test("board web UI is a zero-dependency native page mirrored into the packaged assets", () => {
  for (const file of ["index.html", "app.js", "styles.css"]) {
    const source = readFileSync(join(sourceDir, file), "utf8");
    const bundled = readFileSync(join(bundledDir, file), "utf8");
    assert.equal(bundled, source, `${file} must match between assets/board and the bundled Skill`);
    assert.ok(!/https?:\/\//.test(source), `${file} must not depend on external URLs`);
    assert.ok(!/\bimport\s+.*from\s+["']/.test(source), `${file} must not import third-party modules`);
  }
  const html = readFileSync(join(sourceDir, "index.html"), "utf8");
  const js = readFileSync(join(sourceDir, "app.js"), "utf8");
  const css = readFileSync(join(sourceDir, "styles.css"), "utf8");

  for (const marker of [
    'id="host-home"', 'id="workspaces"', 'id="sse-status"', 'id="pending-badge"', 'id="scope-all"',
    'data-group="working"', 'data-group="needs_attention"', 'data-group="idle"', 'data-group="finished"',
    'id="ask-pending"', 'id="ask-archived"', 'id="terminal-drawer"', 'id="drawer-output"',
    'src="/app.js"', 'href="/styles.css"',
  ]) {
    assert.ok(html.includes(marker), `index.html missing ${marker}`);
  }
  assert.ok(!/<script(?![^>]*src=)/.test(html), "index.html must not use inline scripts");

  for (const marker of [
    "new EventSource(\"/api/events\")", "addEventListener(\"items\"", "addEventListener(\"terminals\"",
    "/api/terminals", "/api/terminals/read", "/api/terminals/kill", "/api/terminals/rm",
    "/api/items/submit", "/api/items/file", "/api/items/deliver",
    "hc attach ", "window.location.hash", "item=", "delivery_failed", "retry-delivery", "forward-delivery",
    "multiselect", "boolean", "required", "file-preview", "workspaceMatch", "state.drafts", "captureFormDraft", "form.addEventListener(\"input\"",
  ]) {
    assert.ok(js.includes(marker), `app.js missing ${marker}`);
  }

  for (const marker of [".kanban", ".tcard", ".icard", ".drawer", ".file-preview", ".status-pill"]) {
    assert.ok(css.includes(marker), `styles.css missing ${marker}`);
  }

  const check = spawnSync(process.execPath, ["--check", join(sourceDir, "app.js")], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
});
