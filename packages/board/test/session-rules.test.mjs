import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runtimeEntries, withRuntimeEntries } from "@herdr-bots/board";
import { planSessionRules } from "@herdr-bots/board/runner";

const base = ["Responsiveness", "Native tool boundaries", "Delegation", "Other delegated work",
  "Reporting to the starter", "Read-only mode"];
const board = ["User decisions", "Direct Board interaction", "Task Owner", "Binding Workers",
  "Resident Owner", "Per-task Owner", "Task Worker"];

function rules(headings) {
  return headings.map(heading => `## ${heading}\nRule for ${heading}`).join("\n\n");
}

test("task workers receive only Board reporting instructions and both files affect the rules path", t => {
  const assetsRoot = mkdtempSync(join(tmpdir(), "board-rules-"));
  t.after(() => rmSync(assetsRoot, { recursive: true, force: true }));
  const basePath = join(assetsRoot, "session-rules.md");
  const boardPath = join(assetsRoot, "board-session-rules.md");
  writeFileSync(basePath, rules(base) + "\n");
  writeFileSync(boardPath, rules(board) + "\nUse board reply\n");
  withRuntimeEntries({ ...runtimeEntries(), assetsRoot }, () => {
    const profile = { audience: "delegated", mode: "ro", canSpawn: false, spawnSummary: "false", team: null,
      cli: "pi", taskRole: "worker", taskId: "task-1", boardEnabled: true };
    const worker = planSessionRules(profile, assetsRoot);
    assert.match(worker.rendered, /Rule for Responsiveness/);
    assert.match(worker.rendered, /Rule for User decisions/);
    assert.match(worker.rendered, /Use board reply/);
    assert.doesNotMatch(worker.rendered, /Reporting to the starter|Other delegated work|Task Owner/);
    const delegated = planSessionRules({ ...profile, taskId: null, taskRole: "none" }, assetsRoot);
    assert.match(delegated.rendered, /Reporting to the starter/);
    assert.doesNotMatch(delegated.rendered, /Use board reply/);
    writeFileSync(boardPath, rules(board) + "\nNew Board instructions\n");
    assert.notEqual(planSessionRules(profile, assetsRoot).path, worker.path);
    writeFileSync(boardPath, rules(board) + "\nUse board reply\n");
    writeFileSync(basePath, rules(base) + "\nNew base instructions\n");
    assert.notEqual(planSessionRules(profile, assetsRoot).path, worker.path);
  });
});
