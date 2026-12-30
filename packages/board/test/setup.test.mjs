import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "board-setup-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const entry = join(import.meta.dirname, "../dist/entry.js");
  const env = { PATH: "", BOTS_BOARD_PORT: String(20000 + (process.pid % 12000)) };
  const run = (...args) => execFileSync(process.execPath, [entry, ...args], {
    cwd, env, encoding: "utf8", timeout: 10000, stdio: "pipe",
  });
  return { cwd, run, json: (...args) => JSON.parse(run(...args, "--json")) };
}

test("board setup mixes handlers and assignment bots and keeps customized workspaces", t => {
  const { cwd, run, json } = workspace(t);
  const home = join(cwd, "project");
  const flags = ["setup", "--home", home, "--with-router", "--with-supervisor", "--with-coordinator",
    "--with-implementer", "--with-inspector", "--ignore-repos"];
  const first = json(...flags);
  assert.deepEqual(readdirSync(first.botsDir).sort(), ["coordinator", "implementer", "inspector", "router", "supervisor"]);
  assert.match(readFileSync(first.gitignoreFile, "utf8"), /repos\//);
  assert.deepEqual(json("task", "handlers", "--home", home, "--no-board").workspaces[0].ownHandlers
    .map(handler => [handler.name, handler.session]), [["router", "per-task"], ["supervisor", "resident"]]);
  const rules = join(first.botsDir, "supervisor", "AGENTS.md");
  writeFileSync(rules, "Custom review");
  writeFileSync(first.localConfigFile, JSON.stringify({ defaults: { board: false } }));
  const second = json(...flags);
  for (const field of ["createdSupervisor", "createdRouter", "createdCoordinator", "createdImplementer", "createdInspector"]) {
    assert.equal(first[field], true, field);
    assert.equal(second[field], false, field);
  }
  assert.equal(readFileSync(rules, "utf8"), "Custom review");
  assert.equal(JSON.parse(readFileSync(first.localConfigFile, "utf8")).defaults.board, false);
  assert.doesNotMatch(run(...flags), /Created (router|supervisor|coordinator)/);
  const other = json("setup", "--with-implementer");
  assert.equal("createdSupervisor" in other || "createdRouter" in other, false);
});

test("board init uses the trusted template list for shared and local handlers", t => {
  const { json, run } = workspace(t);
  const { botsDir, metaDir } = json("setup");
  run("init", "lead", "--template", "supervisor");
  run("init", "triage", "--template", "router", "--local");
  const read = dir => JSON.parse(readFileSync(join(dir, "bot.jsonc"), "utf8"));
  assert.equal(read(join(botsDir, "lead")).taskHandler.session, "resident");
  assert.equal(read(join(metaDir, "bots.local", "triage")).taskHandler.session, "per-task");
  assert.throws(() => run("init", "bad", "--template", "../templates/router"), /Unknown bot template/);
  assert.throws(() => run("init", "lead", "--template", "router"), /Bot directory already exists/);
});

test("explicit and configured opt-outs keep Ask offline", t => {
  const { json } = workspace(t);
  const { localConfigFile } = json("setup");
  const ask = (...flags) => json("ask", "--title", "Review", ...flags);
  const disabled = ask("--no-board");
  assert.equal(disabled.url, null);
  assert.doesNotMatch(disabled.guidance, /Web UI/);
  writeFileSync(localConfigFile, JSON.stringify({ defaults: { board: false } }));
  const configured = ask();
  assert.equal(configured.url, null);
  assert.doesNotMatch(configured.guidance, /Web UI/);
});
