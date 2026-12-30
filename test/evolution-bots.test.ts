import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { assertMemoryReader } from "./support/memory-reader.ts";

const workspace = join(PACKAGE_ROOT, ".herdr-bots");
const researcher = join(workspace, "bots", "researcher");
const team = join(workspace, "teams", "evolution");
const members = [
  ["architect", "matt", "ro"],
  ["developer", "implementer", "rw"],
  ["editor", "editor", "rw"],
  ["evaluator", "inspector", "ro"],
] as const;

test("research skills and evolution contracts are discoverable in their owning directories", () => {
  const skills = readdirSync(join(researcher, "skills")).filter(s => existsSync(join(researcher, "skills", s, "SKILL.md")));
  const instructions = readFileSync(join(researcher, "AGENTS.md"), "utf8");
  for (const skill of ["experiment-design", "benchmark-analysis", "methodology-evaluation"]) {
    assert.ok(skills.includes(skill));
    assert.ok(instructions.includes(`(skills/${skill}/SKILL.md)`));
  }
  for (const root of [researcher, team]) {
    for (const name of readdirSync(root, { recursive: true })) {
      if (!name.endsWith(".md") || name.includes(".local.")) continue;
      const file = join(root, name);
      const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
      if (basename(file) === "SKILL.md") {
        assert.ok(text.startsWith(`---\nname: ${basename(dirname(file))}\ndescription: `), file);
      }
      for (const [, link] of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
        const target = resolve(dirname(file), link);
        assert.ok(target.startsWith(root + sep) && existsSync(target), `${name} -> ${link}`);
      }
    }
  }
});

test("the standalone researcher gains a team procedure and four direct, non-delegating roles in evolution", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-evolution-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  const botDir = join(meta, "bots", "researcher");
  const teamDir = join(meta, "teams", "evolution");
  const bin = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");
  const stubBin = join(home, "stub-bin");
  mkdirSync(stubBin, { recursive: true });
  writeFileSync(join(stubBin, process.platform === "win32" ? "hc.cmd" : "hc"),
    process.platform === "win32" ? "@exit /b 1\r\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env = {
    ...process.env,
    PATH: `${stubBin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
    HC_TERMINAL_ID: "t123",
  };
  function invoke(parent: NodeJS.ProcessEnv, ...args: string[]) {
    return spawnSync(process.execPath, [bin, ...args, "--home", home, "--json"], {
      cwd: home, env: { ...env, ...parent }, encoding: "utf8", timeout: 10000,
    });
  }
  function plan(parent: NodeJS.ProcessEnv, ...args: string[]) {
    const result = invoke(parent, ...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  plan({}, "setup");
  const shared = { recursive: true, filter: (path: string) => !basename(path).includes(".local.") };
  cpSync(join(workspace, "bots/curator"), join(meta, "bots/curator"), shared);
  cpSync(researcher, botDir, shared);
  const solo = plan({}, "resolve", "researcher", "--cwd", home);
  assert.equal(solo.team, undefined);
  assert.equal(solo.mode, "rw");
  assert.deepEqual(solo.cliCommand.context.promptFiles.map(p => p.layer), ["session", "bot"]);
  assert.ok(solo.cliCommand.context.skillPaths.includes(join(botDir, "skills")));
  assert.equal(plan({}, "resolve", "researcher", "--mode", "ro", "--cwd", home).mode, "ro");

  // 独立入口先验证，随后才安装团队和它依赖的四个 Bot。
  for (const [, bot] of members) {
    const target = join(meta, "bots", bot);
    mkdirSync(target, { recursive: true });
    cpSync(join(workspace, "bots", bot), target, shared);
  }
  cpSync(team, teamDir, shared);
  const leader = plan({}, "team", "resolve", "evolution", "--cwd", home);
  assert.deepEqual(leader.team.tools, ["memory-search"]);
  assertMemoryReader(leader);
  assert.equal(leader.bot.name, "researcher");
  assert.deepEqual(leader.team.spawn.sort(), members.map(([role]) => role).sort());
  assert.deepEqual(leader.team.skillPaths, [join(teamDir, "skills", "evolution-study")]);
  for (const path of [join(botDir, "skills"), ...leader.team.skillPaths]) {
    assert.ok(leader.cliCommand.context.skillPaths.includes(path));
  }
  assert.deepEqual(leader.cliCommand.context.missingSkillPaths, []);
  for (const [role, bot, mode] of members) {
    const args = ["resolve", "--role", role, "--cwd", home, "--bg", "--async", "--scope", "study", "--task", "Check evidence"];
    const child = plan(leader.childEnvVars, ...args);
    assert.deepEqual([child.bot.name, child.mode, child.bot.spawn], [bot, mode, false]);
    assert.deepEqual(child.team.tools, ["memory-search"]);
    assertMemoryReader(child);
    assert.equal(child.team.runId, leader.team.runId);
    assert.equal(child.watcher.owner, "t123");
    assert.deepEqual(child.team.spawn, []);
    const ctx = child.cliCommand.context;
    assert.deepEqual(ctx.missingSkillPaths, []);
    assert.deepEqual(ctx.promptFiles.map(p => p.layer), ["session", "bot", "team", "role"]);
    assert.equal(ctx.promptFiles.at(-1).path, join(teamDir, "roles", role, "AGENTS.md"));
    if (role === "evaluator") assert.ok(ctx.skillPaths.includes(leader.team.skillPaths[0]));
    else assert.ok(!ctx.skillPaths.includes(leader.team.skillPaths[0]));
    assert.match(invoke(child.childEnvVars, "resolve", "--role", "developer").stderr, /cannot spawn/);
    if (mode === "ro") assert.match(invoke(leader.childEnvVars, ...args, "--mode", "rw").stderr, /Cannot widen/);
  }
  assert.ok(!existsSync(join(meta, "runtime", "bin")));
});
