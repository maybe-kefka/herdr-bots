import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync,
  rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { encodeRepoPath } from "../dist/core/repo-docs.js";

const skillSource = join(PACKAGE_ROOT, "skills", "herdr-bots");
const hc = spawnSync("which", ["hc"], { encoding: "utf8" }).stdout?.trim();
const version = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version;

function sandbox(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-cli-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, "user");
  const home = join(root, "project's workspace");
  const meta = join(home, ".herdr-bots");
  const local = join(meta, "bin", "bots");
  const global = join(user, ".local", "bin", "bots");
  const skill = join(home, ".agents", "skills", "herdr-bots");
  mkdirSync(user);
  cpSync(skillSource, skill, { recursive: true });
  assert.equal(existsSync(join(skill, "node_modules")), false);
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: user };
  delete env.HERDR_BOTS_HOME;
  delete env.HERDR_BOTS_BIN_DIR;
  for (const key of Object.keys(env)) if (key.startsWith("BOTS_")) delete env[key];

  // Invoke from outside the project to exercise location-based scope detection.
  function install(dir: string, ...args: string[]) {
    return execFileSync("bash", [join(dir, "scripts", "install.sh"), ...args], {
      cwd: root, env, encoding: "utf8",
    });
  }
  function checkLink(bin: string, dir: string) {
    assert.equal(realpathSync(bin), join(dir, "scripts", "bots.mjs"));
    assert.equal(execFileSync(bin, ["--version"], { env, encoding: "utf8" }).trim(), version);
  }
  return { root, user, home, meta, local, global, skill, env, install, checkLink };
}

test("project install is idempotent and preserves user and repository files", (t) => {
  const { home, meta, local, global, skill, env, install, checkLink } = sandbox(t);
  mkdirSync(meta);
  writeFileSync(join(home, ".gitignore"), "existing");
  writeFileSync(join(meta, ".gitignore"), "custom/");
  env.HERDR_BOTS_BIN_DIR = join(home, "global-override");
  assert.match(install(skill), /\.\/\.herdr-bots\/bin\/bots setup/);
  assert.match(install(skill), /--global/);
  checkLink(local, skill);
  assert.equal(readFileSync(join(meta, ".gitignore"), "utf8"), "custom/\nbin/\n");
  assert.equal(readFileSync(join(home, ".gitignore"), "utf8"), "existing");
  assert.equal(existsSync(global), false);
  assert.equal(existsSync(env.HERDR_BOTS_BIN_DIR), false);
});

test("user skills and --global install a working user link, with explicit destination overrides", (t) => {
  const { root, user, skill, global, meta, env, install, checkLink } = sandbox(t);
  for (const base of [".agents", ".claude", ".gemini", ".codex", ".pi/agent"]) {
    const userSkill = join(user, base, "skills", "herdr-bots");
    cpSync(skill, userSkill, { recursive: true });
    install(userSkill);
    checkLink(global, userSkill);
  }
  install(skill, "--global");
  checkLink(global, skill);
  env.HERDR_BOTS_BIN_DIR = join(root, "global-bin");
  install(skill, "--global");
  checkLink(join(env.HERDR_BOTS_BIN_DIR, "bots"), skill);
  install(skill, "--bin-dir", join(root, "custom"));
  checkLink(join(root, "custom", "bots"), skill);
  install(join(user, ".agents/skills/herdr-bots"), "--home", join(root, "other"));
  checkLink(join(root, "other/.herdr-bots/bin/bots"), join(user, ".agents/skills/herdr-bots"));
  assert.equal(existsSync(meta), false);
});

function smokeWorkspace(t: TestContext, installed = true) {
  const { root, home, meta, local, global, skill, env, install } = sandbox(t);
  if (installed) install(skill);
  const tools = join(home, "tools");
  const nodeBin = join(home, "node-bin");
  mkdirSync(tools);
  mkdirSync(nodeBin);
  for (const tool of ["which", "git"]) {
    symlinkSync(execFileSync("which", [tool], { encoding: "utf8" }).trim(), join(tools, tool));
  }
  if (hc) symlinkSync(hc, join(tools, "hc"));
  symlinkSync(process.execPath, join(nodeBin, "node"));
  env.PATH = [nodeBin, tools].join(delimiter);
  assert.equal(spawnSync("bots", ["--version"], { env }).error?.code, "ENOENT");
  assert.equal(existsSync(global), false);
  const options = { cwd: home, env, encoding: "utf8" as const, timeout: 30000 };
  const entry = join(skill, "scripts", "bots.mjs");
  function bots(...args: string[]) {
    return installed ? execFileSync(local, args, options) : execFileSync(process.execPath, [entry, ...args], options);
  }
  bots("setup", "--with-coordinator", "--ignore-repos");
  bots("init", "helper");
  const adapters = join(meta, "adapters");
  mkdirSync(adapters);
  const fixture = join(home, "agent.mjs");
  copyFileSync(join(PACKAGE_ROOT, "test/fixtures/local-cli-agent.mjs"), fixture);
  writeFileSync(join(adapters, "smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ bot, cwd }) => ({ args: [${JSON.stringify(fixture)}, bot.home, bot.name, cwd, "${version}"] })
  }`);
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    bots: { coordinator: { route: { cli: "smoke" } }, helper: { route: { cli: "smoke" } } },
  }));
  const target = join(root, "target");
  const git = (...args: string[]) => execFileSync("git", ["-C", target, ...args], options);
  mkdirSync(target);
  git("init", "-q");
  const repoMemory = join(meta, "repos", encodeRepoPath(target), "AGENTS.md");
  return { root, home, meta, local, bots, target, git, repoMemory, options };
}

test("local coord and its child use the caller's CLI and canonical memory in an external worktree", (t) => {
  const { root, home, meta, bots, target, git, repoMemory } = smokeWorkspace(t);
  git("-c", "user.name=Smoke", "-c", "user.email=smoke@example.invalid", "commit", "--allow-empty", "-qm", "init");
  const worktree = join(root, "linked worktree");
  git("worktree", "add", "-q", "--detach", worktree);
  const runtime = join(meta, "runtime", "bin");
  const tracked = join(meta, "bots", "coordinator", "AGENTS.md");
  const original = readFileSync(tracked, "utf8");
  for (const args of [["coord", "--resolve"], ["resolve", "helper", "--bg"]]) {
    const plan = JSON.parse(bots(...args, "--cwd", worktree, "--json"));
    assert.equal(plan.childEnvVars.PATH.split(delimiter)[0], runtime);
    assert.equal(existsSync(runtime), false);
  }
  bots("coord", "--cwd", worktree);
  for (const name of ["coordinator", "helper"]) {
    assert.equal(readFileSync(join(home, `${name}.done`), "utf8"), target);
  }
  assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from coordinator");
  assert.equal(existsSync(join(meta, "repos", encodeRepoPath(worktree))), false);
  assert.equal(readFileSync(join(meta, "bots/coordinator/AGENTS.local.md"), "utf8"), "coordinator memory");
  assert.equal(readFileSync(tracked, "utf8"), original);
});

test("direct Node entrypoint provides bots to an agent without install.sh", (t) => {
  const { bots, local, target, repoMemory } = smokeWorkspace(t, false);
  bots("run", "helper", "--cwd", target);
  assert.equal(existsSync(local), false);
  assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from helper");
});

for (const scenario of ["handoff", "blocked", "early exit", "silent success", "dispatch failure"]) {
  test(`async delivery returns before readiness and handles ${scenario}`, {
    skip: hc ? false : "hc is absent from PATH",
  }, (t) => {
    const { meta, bots, target, options } = smokeWorkspace(t);
    const name = `hb-async-${randomUUID().slice(0, 12)}`;
    const ready = join(target, "ready");
    const result = join(target, "result.md");
    const blocked = join(target, "blocked.md");
    const fixture = join(target, "agent.cjs");
    writeFileSync(fixture, `
      const fs = require("node:fs");
      const status = state => process.stdout.write("\\x1b]7501;state=" + state + ":app=fixture\\x07");
      const watcher = fs.watch(".", check);
      function check() {
        if (!fs.existsSync("ready")) return;
        watcher.close();
        if (["early exit", "dispatch failure"].includes("${scenario}")) process.exit(1);
        process.stdin.on("data", data => {
          if (!data.toString().includes("[TASK]")) return;
          status("working");
          if ("${scenario}" === "blocked") {
            status("blocked");
            return;
          }
          fs.writeFileSync("result.md", data);
          status("done");
        });
        status("idle");
      }
      check();
    `);
    writeFileSync(join(meta, "adapters/smoke.mjs"), `export default {
      name: "smoke", binary: process.execPath, capabilities: [],
      build: () => ({ args: [${JSON.stringify(fixture)}] })
    }`);
    const direct = scenario === "silent success" || scenario === "dispatch failure";
    const args = ["helper", "--cwd", target, "--bg", "--async", "--name", name, "--task", "check delivery",
      "--scope", "async-smoke"];
    const ids = [name];
    try {
      if (direct) {
        // 隔离接收回报的终端，避免测试消息打进使用者的会话。
        const parent = JSON.parse(execFileSync("hc", ["run", "--bg", "--no-notify", "--json", "--",
          process.execPath, "-e", "process.stdin.resume()"], options)).address;
        ids.push(parent);
        options.env.HC_TERMINAL_ID = parent;
      } else args.push("--watch", result, "--watch", blocked);
      const preview = JSON.parse(bots("resolve", ...args, "--json"));
      assert.deepEqual(preview.watcher.files, direct ? [] : [result, blocked]);
      assert.equal(preview.watcher.notifyOnFailure, direct ? options.env.HC_TERMINAL_ID : undefined);
      assert.equal(existsSync(join(meta, "runtime", "bin")), false);
      const launch = JSON.parse(bots("run", ...args));
      ids.unshift(launch.watcher);
      assert.equal(launch.delivery, "pending");
      assert.equal(existsSync(result), false);
      const get = id => JSON.parse(execFileSync("hc", ["get", id, "--json"], options));
      assert.equal(get(launch.watcher).labels.target, launch.target);
      assert.equal(get(launch.watcher).labels.kind, "watcher");
      assert.equal(get(launch.watcher).notify, !direct);
      writeFileSync(ready, "go");
      const completion = JSON.parse(execFileSync("hc", ["wait", launch.watcher, "--timeout", "15", "--json"], options));
      if (direct) {
        const failure = scenario === "dispatch failure";
        assert.equal(completion.exit_code, failure ? 1 : 0, JSON.stringify(completion));
        const screen = execFileSync("hc", ["read", ids.at(-1)!], options);
        assert.equal(screen.includes("[DISPATCH]"), failure, screen);
        if (!failure) assert.equal(get(launch.target).labels.delivery, "sent");
        return;
      }
      if (scenario !== "handoff") {
        assert.equal(completion.exit_code, 1, JSON.stringify(completion));
        assert.equal(existsSync(result), false);
        if (scenario === "blocked") assert.equal(get(launch.target).labels.delivery, "sent");
        return;
      }
      assert.equal(completion.exit_code, 0, JSON.stringify(completion));
      assert.match(readFileSync(result, "utf8"), /check delivery/);
      assert.equal(get(launch.target).labels.delivery, "sent");
      assert.throws(() => bots("resolve", ...args), /already exists/);
    } catch (error) {
      for (const id of ids) t.diagnostic(spawnSync("hc", ["read", id], options).stdout || "No terminal output");
      throw error;
    } finally {
      for (const id of ids) {
        spawnSync("hc", ["kill", id], options);
        spawnSync("hc", ["rm", id], options);
      }
    }
  });
}

for (const team of [false, true]) {
  test(`hc run --bg propagates the project CLI and ${team ? "team role" : "workspace"} to an external repo`, {
    skip: hc ? false : "hc is absent from PATH",
  }, (t) => {
    const { home, bots, target, repoMemory, options } = smokeWorkspace(t);
    const name = `hb-smoke-${randomUUID().slice(0, 16)}`;
    let launched = false;
    try {
      if (team) bots("team", "init", "smoke", "--bot", "helper");
      const command = team ? ["team", "run", "smoke"] : ["run", "helper"];
      bots(...command, "--bg", "--cwd", target, "--name", name, "--scope", "smoke-bg");
      launched = true;
      const result = JSON.parse(execFileSync("hc", ["wait", name, "--timeout", "20", "--json"], options));
      assert.equal(result.exit_code, 0, JSON.stringify(result));
      assert.equal(readFileSync(join(home, "helper.done"), "utf8"), target);
      if (team) assert.match(readFileSync(join(home, "team.done"), "utf8"), /^smoke:leader:[0-9a-f-]{36}$/);
      assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from helper");
    } catch (err) {
      t.diagnostic(spawnSync("hc", ["read", name], options).stdout || "No terminal output");
      throw err;
    } finally {
      spawnSync("hc", ["kill", name], options);
      const removed = spawnSync("hc", ["rm", name], options);
      if (launched) assert.equal(removed.status, 0, removed.stderr || removed.stdout);
    }
  });
}
