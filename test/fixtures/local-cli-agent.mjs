// Copied beside the workspace adapter, outside the package and its node_modules.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";

const [home, bot, cwd, version, rules] = process.argv.slice(2);
assert.equal(dirname(rules), join(home, ".herdr-bots", "runtime", "composed"));
assert.match(basename(rules), /^session-rules-[a-f0-9]+\.md$/);
assert.equal(JSON.parse(process.env.BOTS_SESSION_PROFILE).cli, "smoke");
assert.match(readFileSync(rules, "utf8"), /bots exec -- <cmd>/);
const runtimeBin = join(home, ".herdr-bots", "runtime", "bin-core");
const standard = join(home, ".herdr-bots", "runtime", "bin");
const tools = join(home, "tools");
const path = process.env.PATH.split(delimiter);
assert.equal(process.cwd(), cwd);
assert.equal(process.env.HERDR_BOTS_HOME, home);
assert.equal(process.env.BOTS_CURRENT_BOT, bot);
assert.equal(path[0], runtimeBin);
assert.equal(path.includes(standard), false);
assert.equal(readFileSync(join(standard, "bots"), "utf8"), readFileSync(join(runtimeBin, "bots"), "utf8"));
assert.equal(path.filter((p) => p === runtimeBin).length, 1);
assert.ok(path.includes(tools));

// A shell or daemon might not have the caller's Node version manager on PATH.
process.env.PATH = [runtimeBin, tools].join(delimiter);
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();
assert.equal(run("which", "bots"), join(runtimeBin, "bots"));
assert.equal(spawnSync("node", ["--version"]).error?.code, "ENOENT");
assert.equal(run("bots", "--version"), version);
assert.ok(JSON.parse(run("bots", "ls", "--json")).some((row) => row.name === bot));

if (process.env.BOTS_CURRENT_TEAM) {
  const { BOTS_CURRENT_TEAM, BOTS_CURRENT_ROLE, BOTS_TEAM_RUN_ID } = process.env;
  writeFileSync(join(home, "team.done"), [BOTS_CURRENT_TEAM, BOTS_CURRENT_ROLE, BOTS_TEAM_RUN_ID].join(":"));
}
if (bot === "coordinator") {
  run("bots", "memory", "write", bot, "--content", "coordinator memory");
  const denied = spawnSync("bots", ["doc", "write", bot, "--content", "blocked"], { encoding: "utf8" });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /Permission denied/);
  run("bots", "run", "helper", "--cwd", cwd);
}
run("bots", "repo", "write", "--content", `repo memory from ${bot}`);
writeFileSync(join(home, `${bot}.done`), process.env.BOTS_CURRENT_REPO);
