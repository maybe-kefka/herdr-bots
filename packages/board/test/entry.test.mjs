import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function offlineBoard(t) {
  const cwd = mkdtempSync(join(tmpdir(), "board-entry-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, ".herdr-bots"));
  const entry = join(import.meta.dirname, "../dist/entry.js");
  const env = { PATH: "", BOTS_NO_BOARD: "1", BOTS_BOARD_PORT: String(20000 + (process.pid % 12000)) };
  return (...args) => execFileSync(process.execPath, [entry, ...args], { cwd, env, encoding: "utf8", timeout: 10000 });
}

test("board exposes lifecycle and collaboration commands from its own entry", t => {
  const run = offlineBoard(t);
  const help = run("--help");
  assert.match(help, /Usage: board /);
  for (const name of ["start", "status", "stop", "web", "tui", "task", "ask", "inbox", "artifact"]) {
    assert.ok(help.includes(name), name);
  }
  assert.match(run("task", "--help"), /Usage: board task .*\n[\s\S]*handlers[\s\S]*create/);
});

test("offline collaboration persists across independent board invocations", t => {
  const run = offlineBoard(t);
  const json = (...args) => JSON.parse(run(...args, "--json"));
  assert.deepEqual(json("task", "ls"), []);
  const artifact = json("artifact", "add", "https://example.test/preview", "--name", "preview");
  assert.equal(artifact.url, null);
  assert.match(artifact.id, /^art-/);
  assert.equal(artifact.name, "preview");
  assert.equal(artifact.assetScope.kind, "workspace");
  const ask = json("ask", "--title", "Review", "--field", "note:text:Note:required", "--artifact", artifact.id);
  assert.equal(ask.url, null);
  assert.deepEqual(ask.artifacts, [artifact.id]);
  assert.equal(json("inbox", "ls")[0].id, ask.id);
  json("inbox", "reply", ask.id, "--answer", "note=ready", "--no-send");
  assert.deepEqual(json("inbox", "show", ask.id).answers, { note: "ready" });
  assert.throws(() => json("artifact", "rm", artifact.id), /referenced by 0 task\(s\) and 1 ask\(s\)/);
  assert.equal(json("artifact", "ls")[0].id, artifact.id);
  const removable = json("artifact", "add", "https://example.test/removable", "--name", "removable");
  assert.equal(json("artifact", "rm", removable.id).removed, true);
  assert.deepEqual(json("artifact", "ls").map(entry => entry.id), [artifact.id]);
});

test("workspace selection is preserved across nested inbox commands", t => {
  const run = offlineBoard(t);
  const home = mkdtempSync(join(tmpdir(), "board-explicit-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, ".herdr-bots"));
  const ask = JSON.parse(run("ask", "--home", home, "--title", "Review", "--field", "note:text:Note", "--json"));
  assert.equal(JSON.parse(run("inbox", "ls", "--home", home, "--json"))[0]?.id, ask.id);
  assert.equal(JSON.parse(run("--home", home, "inbox", "ls", "--json"))[0]?.id, ask.id);
  assert.deepEqual(JSON.parse(run("inbox", "ls", "--json")), []);
});

test("the Owner launcher targets a command handled by the local Board entry", async t => {
  const { buildTaskLaunchCommand } = await import("@herdr-bots/board/runner/owner-launch");
  const run = offlineBoard(t);
  const command = buildTaskLaunchCommand({
    handler: { name: "coordinator", workspace: process.cwd() }, cwd: process.cwd(),
    task: { id: "task-example", title: "Plan" }, taskDir: "example", env: {},
  });
  assert.equal(command.entry, join(import.meta.dirname, "../dist/entry.js"));
  assert.match(run(...command.args, "--help"), /Usage: board task run /);
});
