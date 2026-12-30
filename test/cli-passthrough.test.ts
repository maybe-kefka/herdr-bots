import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function findNpmCli(): string {
  const candidates: string[] = [];
  const execDir = dirname(process.execPath);
  const realDir = dirname(realpathSync(process.execPath));
  if (process.env.npm_execpath && process.env.npm_execpath.endsWith(".js") && existsSync(process.env.npm_execpath)) {
    candidates.push(process.env.npm_execpath);
  }
  for (const dir of [execDir, realDir]) {
    candidates.push(join(dir, "node_modules", "npm", "bin", "npm-cli.js"));
    candidates.push(join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"));
  }
  const found = candidates.find(candidate => existsSync(candidate));
  if (!found) throw new Error(`npm-cli.js not found; tried:\n${candidates.join("\n")}`);
  return found;
}

const npmCli = findNpmCli();

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-passthrough-"));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  initBot("worker", { homeOpts: home, callerCwd: home });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root, home };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function npmSandbox(root: string): NodeJS.ProcessEnv {
  const base = join(root, "npm-sandbox");
  const home = join(base, "home");
  const cache = join(base, "cache");
  const temp = join(base, "temp");
  for (const dir of [home, cache, temp]) mkdirSync(dir, { recursive: true });
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(npm_config_|npm_package_|npm_lifecycle_|BOTS_|HERDR_BOTS_HOME|HC_)/i.test(key)) continue;
    env[key] = value;
  }
  const nodeDir = dirname(process.execPath);
  const cleanPath = process.platform === "win32"
    ? [nodeDir, join(process.env.SystemRoot ?? "C:\\Windows", "System32"), process.env.SystemRoot ?? "C:\\Windows"].join(delimiter)
    : [nodeDir, "/usr/bin", "/bin"].join(delimiter);
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_CACHE_HOME: join(home, ".cache"),
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    npm_config_cache: cache,
    npm_config_userconfig: join(home, ".npmrc"),
    npm_config_globalconfig: join(base, "globalnpmrc"),
    npm_config_offline: "true",
    npm_config_registry: "http://127.0.0.1:9",
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
    npm_config_loglevel: "error",
    PATH: cleanPath,
  });
  return env;
}

function cliRun(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function writeConfig(home: string, launch: Record<string, unknown>): void {
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ defaults: { launch } }));
}

function writeEchoAdapter(home: string, marker: string, name = "echo"): void {
  const dir = join(home, ".herdr-bots", "adapters");
  mkdirSync(dir, { recursive: true });
  const script = `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(marker)}, JSON.stringify(process.argv.slice(1)))`;
  writeFileSync(join(dir, `${name}.mjs`), `export default {
  name: ${JSON.stringify(name)},
  binary: process.execPath,
  capabilities: [],
  build: ({ context }) => ({ args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0]?.path ?? ""] }),
};
`);
}

test("passthrough appends after adapter args and launch.args and appears in resolve and hc plans", async t => {
  const { home } = fixture(t);
  writeConfig(home, { cli: "pi", args: ["--name", "Worker"] });
  const baseline = await buildLaunchPlan("worker", { homeOpts: home, cwd: home, board: false });
  assert.ok(baseline.cliCommand.args.includes("--name"));
  assert.equal(baseline.cliCommand.args.at(-2), "--name");
  assert.equal(baseline.cliCommand.args.at(-1), "Worker");

  const plan = await buildLaunchPlan("worker", {
    homeOpts: home, cwd: home, board: false, passthrough: ["--continue", "-c"],
  });
  const baseArgs = baseline.cliCommand.args.filter(arg => arg !== "--session-id" && arg !== baseline.cliCommand.launchId);
  assert.deepEqual(plan.cliCommand.args, [...baseArgs, "--continue", "-c"]);

  const bg = await buildLaunchPlan("worker", {
    homeOpts: home, cwd: home, board: false, bg: true, passthrough: ["--resume", "abc"],
  });
  assert.ok(bg.hcCommand);
  assert.equal(bg.hcCommand.args.at(-2), "--resume");
  assert.equal(bg.hcCommand.args.at(-1), "abc");
  assert.ok(bg.hcCommand.args.includes("pi"));

  const env = cleanEnv(process.env);
  const json = await cliRun([
    "resolve", "worker", "--home", home, "--cwd", home, "--no-board", "--bg", "--json", "--", "--continue", "-c",
  ], home, env);
  assert.equal(json.status, 0, json.stderr);
  const resolved = JSON.parse(json.stdout);
  assert.equal(resolved.cliCommand.args.at(-2), "--continue");
  assert.equal(resolved.cliCommand.args.at(-1), "-c");
  assert.equal(resolved.hcCommand.args.at(-2), "--continue");
  assert.equal(resolved.hcCommand.args.at(-1), "-c");

  const text = await cliRun([
    "resolve", "worker", "--home", home, "--cwd", home, "--no-board", "--bg", "--", "--continue", "-c",
  ], home, env);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /command:\s+.*--continue -c/);
  assert.match(text.stdout, /hc:\s+.*--continue -c/);
});

test("allowlisted session continuation flags and codex subcommands pass through per CLI", async t => {
  const { home } = fixture(t);
  const cases: Array<[string, string[]]> = [
    ["pi", ["--continue"]],
    ["pi", ["-c"]],
    ["pi", ["--resume"]],
    ["pi", ["-r"]],
    ["pi", ["--session", "sess-1"]],
    ["pi", ["--fork", "sess-1"]],
    ["agy", ["--continue"]],
    ["agy", ["-c"]],
    ["agy", ["--resume", "sess-1"]],
    ["agy", ["-r", "sess-1"]],
    ["agy", ["--conversation", "sess-1"]],
    ["codex", ["resume", "--last"]],
    ["codex", ["resume", "sess-1"]],
    ["codex", ["fork"]],
  ];
  for (const [cli, passthrough] of cases) {
    const plan = await buildLaunchPlan("worker", {
      homeOpts: home, cwd: home, board: false, cli, passthrough,
    });
    assert.deepEqual(plan.cliCommand.args.slice(-passthrough.length), passthrough, `${cli} ${passthrough.join(" ")}`);
  }
});

test("runtime passthrough rejects managed flags, per-CLI -c and NUL bytes", async t => {
  const { home } = fixture(t);
  const longFlags = [
    "--dangerously-skip-permissions", "--dangerously-bypass-approvals-and-sandbox",
    "--dangerously-bypass-hook-trust", "--yolo", "--full-auto", "--approve", "--no-approve",
    "--ask-for-approval", "--sandbox", "--mode", "--tools", "--exclude-tools", "--agent-dir",
    "--session-dir", "--no-session", "--no-daemon", "--cd", "--add-dir", "--config", "--settings",
    "--append-system-prompt", "--prompt", "--print", "--no-context-files", "--no-skills", "--skill",
    "--cli", "--provider", "--model", "--thinking", "--effort",
  ];
  for (const flag of [...longFlags, "--mode=plan", "--model=other"]) {
    await assert.rejects(
      buildLaunchPlan("worker", { homeOpts: home, cwd: home, board: false, cli: "pi", passthrough: [flag] }),
      /Managed argument/,
      flag,
    );
  }
  for (const flag of ["-na", "-a", "-s", "-C", "-p", "-m"]) {
    await assert.rejects(
      buildLaunchPlan("worker", { homeOpts: home, cwd: home, board: false, cli: "pi", passthrough: [flag] }),
      /Managed argument/,
      flag,
    );
  }
  await assert.rejects(
    buildLaunchPlan("worker", { homeOpts: home, cwd: home, board: false, cli: "codex", passthrough: ["-c"] }),
    /codex uses -c for config/,
  );
  await assert.rejects(
    buildLaunchPlan("worker", { homeOpts: home, cwd: home, board: false, cli: "pi", passthrough: ["--verbose\0bad"] }),
    /NUL bytes/,
  );
});

test("--ephemeral conflicts with session continuation passthrough but allows ordinary args", async t => {
  const { home } = fixture(t);
  const conflicts: Array<[string, string[]]> = [
    ["pi", ["--continue"]],
    ["pi", ["-c"]],
    ["agy", ["--resume", "sess-1"]],
    ["agy", ["--conversation", "sess-1"]],
    ["codex", ["resume", "--last"]],
    ["codex", ["fork"]],
  ];
  for (const [cli, passthrough] of conflicts) {
    await assert.rejects(
      buildLaunchPlan("worker", {
        homeOpts: home, cwd: home, board: false, cli, ephemeral: true, passthrough,
      }),
      /--ephemeral cannot be combined/,
      `${cli} ${passthrough.join(" ")}`,
    );
  }
  const ok = await buildLaunchPlan("worker", {
    homeOpts: home, cwd: home, board: false, cli: "pi", ephemeral: true, passthrough: ["--verbose"],
  });
  assert.equal(ok.cliCommand.args.at(-1), "--verbose");
});

test("static launch.args validation stays strict while runtime passthrough allows session continuation", async t => {
  const { home } = fixture(t);
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi", args: ["--continue"] } },
  }));
  await assert.rejects(
    buildLaunchPlan("worker", { homeOpts: home, cwd: home, board: false }),
    /managed argument "--continue"/,
  );
  writeConfig(home, { cli: "pi" });
  const plan = await buildLaunchPlan("worker", {
    homeOpts: home, cwd: home, board: false, passthrough: ["--continue"],
  });
  assert.equal(plan.cliCommand.args.at(-1), "--continue");
});

test("team run and team resolve forward passthrough and npm keeps the second delimiter", async t => {
  const { root, home } = fixture(t);
  const marker = join(root, "team-args.json");
  writeEchoAdapter(home, marker);
  writeConfig(home, { cli: "echo" });
  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "leader", roles: { leader: { bot: "worker", spawn: [] } },
  }));
  const env = cleanEnv(process.env);

  const resolve = await cliRun([
    "team", "resolve", "crew", "--home", home, "--cwd", home, "--no-board", "--json", "--", "--continue", "--resume", "abc",
  ], home, env);
  assert.equal(resolve.status, 0, resolve.stderr);
  const plan = JSON.parse(resolve.stdout);
  assert.deepEqual(plan.cliCommand.args.slice(-3), ["--continue", "--resume", "abc"]);

  const run = await cliRun([
    "team", "run", "crew", "--home", home, "--cwd", home, "--no-board", "--", "--continue", "--resume", "abc",
  ], home, env);
  assert.equal(run.status, 0, run.stderr);
  const received = JSON.parse(readFileSync(marker, "utf8")) as string[];
  assert.deepEqual(received.slice(-3), ["--continue", "--resume", "abc"]);

  const unsupported = await cliRun(["config", "--home", home, "--", "--foo"], home, env);
  assert.notEqual(unsupported.status, 0);
  assert.match(unsupported.stderr, /only supported for run, resolve, exec, team run and team resolve/);

  const npmEnv = npmSandbox(root);
  const npmRes = spawnSync(process.execPath, [
    npmCli, "run", "bots", "--", "resolve", "worker", "--home", home, "--cwd", home, "--no-board",
    "--json", "--", "--continue",
  ], {
    cwd: PACKAGE_ROOT,
    env: npmEnv,
    encoding: "utf8",
    timeout: 30000,
  });
  assert.equal(npmRes.status, 0, npmRes.stderr || npmRes.stdout);
  const start = npmRes.stdout.indexOf("{");
  assert.ok(start >= 0, npmRes.stdout);
  const npmPlan = JSON.parse(npmRes.stdout.slice(start));
  assert.equal(npmPlan.cliCommand.args.at(-1), "--continue");

  const npmRun = spawnSync(process.execPath, [
    npmCli, "run", "bots", "--", "run", "worker", "--home", home, "--cwd", home, "--no-board",
    "--", "--continue",
  ], {
    cwd: PACKAGE_ROOT,
    env: npmEnv,
    encoding: "utf8",
    timeout: 30000,
  });
  assert.equal(npmRun.status, 0, npmRun.stderr || npmRun.stdout);
  const runArgs = JSON.parse(readFileSync(marker, "utf8")) as string[];
  assert.equal(runArgs.at(-1), "--continue");
});

test("--bg passthrough travels into the actual hc run command", async t => {
  const { root, home } = fixture(t);
  const marker = join(root, "bg-args.json");
  writeEchoAdapter(home, marker);
  writeConfig(home, { cli: "echo" });
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv(process.env));
  const res = await cliRun([
    "run", "worker", "--home", home, "--cwd", home, "--no-board", "--bg", "--name", "bg-passthrough",
    "--", "--continue", "--resume", "abc",
  ], home, env);
  assert.equal(res.status, 0, res.stderr);
  const runs = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].args.slice(-3), ["--continue", "--resume", "abc"]);
  assert.equal(runs[0].args[runs[0].args.indexOf("--name") + 1], "bg-passthrough");
  const deadline = Date.now() + 3000;
  while (!existsSync(marker) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
  }
  const received = JSON.parse(readFileSync(marker, "utf8")) as string[];
  assert.deepEqual(received.slice(-3), ["--continue", "--resume", "abc"]);
});
