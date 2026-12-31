import { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT, encodeRepoPath } from "@herdr-bots/bots/workspace";

const skillSource = join(PACKAGE_ROOT, "skills", "herdr-bots");
const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hc = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";
const version = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version;

export { hc as hcBinary, skillSource, version };

export function sandbox(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-cli-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, "user");
  const home = join(root, "project's workspace");
  const meta = join(home, ".herdr-bots");
  const skill = join(home, ".agents", "skills", "herdr-bots");
  mkdirSync(user);
  mkdirSync(home, { recursive: true });
  cpSync(skillSource, skill, { recursive: true });
  assert.equal(existsSync(join(skill, "node_modules")), false);
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: user, USERPROFILE: user };
  delete env.HERDR_BOTS_HOME;
  for (const key of Object.keys(env)) if (key.startsWith("BOTS_")) delete env[key];
  const entry = join(skill, "scripts", "bots.mjs");
  function runSkill(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(process.execPath, [entry, ...args], {
      cwd: options.cwd ?? home, env: options.env ?? env, encoding: "utf8", timeout: 45000,
    });
  }
  function bots(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return runSkill(args, options);
  }
  function json(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    const result = runSkill([...args, "--json"], options);
    assert.equal(result.status, 0, `${args.join(" ")}\n${result.stderr}\n${result.stdout}`);
    return JSON.parse(result.stdout);
  }
  return { root, user, home, meta, skill, entry, env, runSkill, bots, json };
}


export function launchHomeFixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb launch-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const skill = join(home, "isolated skill");
  cpSync(join(PACKAGE_ROOT, "skills/herdr-bots"), skill, { recursive: true });
  const entry = join(skill, "scripts/bots.mjs");
  const realHc = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" }).stdout?.trim().split(/\r?\n/)[0] ?? "";
  const stubBin = join(home, "hc-mask-bin");
  const env: NodeJS.ProcessEnv = { ...process.env, HERDR_BOTS_HOME: home };
  if (realHc) {
    mkdirSync(stubBin, { recursive: true });
    const wrapper = join(stubBin, "hc");
    writeFileSync(wrapper, `#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const args = process.argv.slice(2);
if (args[0] === "--version" || (args[0] === "ls" && args.includes("--label") && args.includes("kind=board"))) process.exit(1);
const res = spawnSync(${JSON.stringify(realHc)}, args, { stdio: "inherit" });
if (res.error) { console.error(res.error.message); process.exit(1); }
process.exit(res.status ?? 1);
`, { mode: 0o755 });
    if (process.platform === "win32") writeFileSync(join(stubBin, "hc.cmd"), `@echo off\r\nnode "%~dp0hc" %*\r\n`);
    env.PATH = `${stubBin}${process.platform === "win32" ? ";" : ":"}${env.PATH ?? ""}`;
  }
  const opts = { cwd: home, env, encoding: "utf8" as const, timeout: 30000 };
  const call = (...args: string[]) => execFileSync(process.execPath, [entry, ...args], opts);
  const json = (...args: string[]) => JSON.parse(call(...args, "--json"));
  const { metaDir: meta, localConfigFile: file } = json("setup", "--with-coordinator");
  call("init", "reader", "--mode", "ro");
  const write = (value: Record<string, unknown>) => writeFileSync(file, JSON.stringify(value));
  return { home, meta, file, entry, write, call, json, opts };
}

export function smokeWorkspace(t: TestContext) {
  const { root, home, meta, skill, entry, env, runSkill } = sandbox(t);
  const tools = join(home, "tools");
  mkdirSync(tools);
  for (const tool of ["which", "git"]) {
    symlinkSync(execFileSync("which", [tool], { encoding: "utf8" }).trim(), join(tools, tool));
  }
  if (hc) symlinkSync(hc, join(tools, "hc"));
  env.PATH = tools;
  const options = { cwd: home, env, encoding: "utf8" as const, timeout: 45000 };
  function bots(...args: string[]) {
    return execFileSync(process.execPath, [entry, ...args], options);
  }
  bots("setup", "--with-coordinator", "--ignore-repos");
  bots("init", "helper");
  const adapters = join(meta, "adapters");
  mkdirSync(adapters);
  const fixture = join(home, "agent.mjs");
  copyFileSync(join(PACKAGE_ROOT, "test/fixtures/local-cli-agent.mjs"), fixture);
  writeFileSync(join(adapters, "smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ bot, cwd, context }) => ({ args: [${JSON.stringify(fixture)}, bot.home, bot.name, cwd, "${version}", context.promptFiles[0].path] })
  }`);
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    bots: { implementer: { launch: { cli: "smoke" } }, coordinator: { launch: { cli: "smoke" } }, helper: { launch: { cli: "smoke" } } },
  }));
  const target = join(root, "target");
  const git = (...args: string[]) => execFileSync("git", ["-C", target, ...args], options);
  mkdirSync(target);
  git("init", "-q");
  const repoMemory = join(meta, "repos", encodeRepoPath(target), "AGENTS.md");
  return { root, home, meta, skill, entry, bots, target, git, repoMemory, options, runSkill };
}
