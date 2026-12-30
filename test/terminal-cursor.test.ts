import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { resolveTerminalCursorAppearance } from "@herdr-bots/board-ui/features/terminal-interactive/cursor-options";

const cursorModule = join(PACKAGE_ROOT, "packages", "board-ui", "src", "features", "terminal-interactive", "cursor-options.ts");
const engineModule = join(PACKAGE_ROOT, "packages", "board-ui", "src", "features", "terminal-interactive", "useTerminalEngine.ts");
const streamModule = join(PACKAGE_ROOT, "packages", "board-ui", "src", "features", "terminal-interactive", "useTerminalStream.ts");

test("interactive terminals use a blinking high-contrast bar cursor", () => {
  const appearance = resolveTerminalCursorAppearance(true);
  assert.equal(appearance.cursorBlink, true);
  assert.equal(appearance.cursorStyle, "bar");
  assert.equal(appearance.cursorColor, "#f8fafc");
  assert.notEqual(appearance.cursorColor, "#0c1017");
  assert.equal(appearance.cursorInactiveStyle, "outline");
});

test("observe and snapshot terminals hide the cursor without blinking", () => {
  const appearance = resolveTerminalCursorAppearance(false);
  assert.equal(appearance.cursorBlink, false);
  assert.equal(appearance.cursorStyle, "bar");
  assert.equal(appearance.cursorColor, "#0c1017");
  assert.equal(appearance.cursorInactiveStyle, "none");
});

test("terminal engine applies cursor appearance through the interactive layout switch", () => {
  const source = readFileSync(engineModule, "utf8");
  assert.match(source, /resolveTerminalCursorAppearance\(/);
  assert.match(source, /applyTerminalCursorAppearance\(/);
  const layoutBody = /const applyInteractiveLayout = \(active: boolean\) => \{([\s\S]*?)\n    \};/.exec(source)?.[1] ?? "";
  assert.ok(layoutBody, "engine must keep a single layout switch for input and cursor state");
  assert.match(layoutBody, /disableStdin = (?:active \? )?false/);
  assert.match(layoutBody, /disableStdin = (?:active \? )?true/);
  assert.match(layoutBody, /applyTerminalCursorAppearance\(term, active\)/);
  assert.match(source, /theme:\s*\{[\s\S]*?cursor:\s*TERMINAL_BACKGROUND/);
  assert.doesNotMatch(source, /\?25[hl]/, "cursor visibility must stay under remote DECTCEM control");
  assert.ok(readFileSync(cursorModule, "utf8").includes("resolveTerminalCursorAppearance"));
  const streamSource = readFileSync(streamModule, "utf8");
  const errorBlock = /source\.onerror = \(\) => \{([\s\S]*?)\n        \};/.exec(streamSource)?.[1] ?? "";
  assert.match(errorBlock, /resetInteractiveState\(\)/, "reconnect must drop interactive input/cursor layout");
  assert.match(errorBlock, /setPhase\("reconnecting"\)/, "reconnect keeps the honest reconnecting label");
});
