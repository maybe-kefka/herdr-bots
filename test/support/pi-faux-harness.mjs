import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SUPPORT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SUPPORT_DIR, "..", "..");
export const BOARD_ENTRY = join(REPO_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");
export const SKILL_ENTRY = join(REPO_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
export const FAUX_DRIVER = join(SUPPORT_DIR, "pi-faux-driver.mjs");
const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
export const hasHc = hcProbe.status === 0 && Boolean(hcProbe.stdout?.trim());

// Live hc and faux launches can take several seconds under parallel load.
export const FAUX_WAIT_MS = 30_000;

export async function waitFor(predicate, label, timeoutMs = FAUX_WAIT_MS) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 50));
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ""}`);
}

export function createFauxFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "hb-faux-"));
  const suffix = randomUUID().slice(0, 8);
  const prefix = `fx-${suffix}`;
  const home = join(root, "home");
  const workspace = join(root, "workspace");
  const target = join(root, "target");
  const logsDir = join(root, "logs");
  for (const dir of [home, workspace, target, logsDir]) mkdirSync(dir, { recursive: true });
  const hcRoot = join(root, "hc");

  const baseEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== "string") continue;
    if (/^(BOTS_|HC_|PI_CODING_AGENT_DIR)/i.test(key) || key === "HERDR_BOTS_HOME") continue;
    baseEnv[key] = value;
  }
  for (const dir of ["config", "state", "run", "cache"]) mkdirSync(join(hcRoot, dir), { recursive: true, mode: 0o700 });
  Object.assign(baseEnv, {
    HOME: home,
    USERPROFILE: home,
    HERDR_BOTS_HOME: workspace,
    PI_OFFLINE: "1",
    BOTS_BOARD_PORT: process.env.BOTS_BOARD_PORT,
    HC_SESSION: `hb-${prefix}`,
    XDG_CONFIG_HOME: join(hcRoot, "config"),
    XDG_STATE_HOME: join(hcRoot, "state"),
    XDG_RUNTIME_DIR: join(hcRoot, "run"),
    XDG_CACHE_HOME: join(hcRoot, "cache"),
  });

  const trackedIds = new Set();
  const runIds = new Set();
  let cleaned = false;

  function cli(args, options = {}) {
    const res = spawnSync(process.execPath, [options.entry ?? SKILL_ENTRY, ...args], {
      cwd: options.cwd ?? workspace,
      env: { ...baseEnv, ...(options.env ?? {}) },
      encoding: "utf8",
      input: options.input,
      timeout: options.timeout ?? 45000,
    });
    if (options.expectFail) return res;
    assert.equal(res.status, 0, `${args.join(" ")}\n${res.stdout}\n${res.stderr}`);
    return res;
  }

  cli(["setup", "--home", workspace, "--ignore-repos", "--json"]);
  writeFileSync(join(workspace, ".herdr-bots", "config.local.jsonc"), `${JSON.stringify({
    defaults: { launch: { cli: "faux" } },
  }, null, 2)}\n`, "utf8");
  const adapterPath = join(workspace, ".herdr-bots", "adapters", "faux.mjs");
  mkdirSync(dirname(adapterPath), { recursive: true });
  writeFileSync(adapterPath, `import { join } from "node:path";
const driver = ${JSON.stringify(FAUX_DRIVER)};
export default {
  name: "faux",
  binary: process.execPath,
  capabilities: [],
  build: ({ home, bot, team, context }) => {
    const key = team ? \`role-\${team.role}\` : bot.name;
    const scenario = join(home, ".herdr-bots", "faux-scenarios", \`\${key}.json\`);
    return {
      args: [driver, scenario, context.promptFiles[0].path],
      env: { FAUX_BOTS_ENTRY: ${JSON.stringify(SKILL_ENTRY)} },
    };
  }
};
`, "utf8");

  function initBot(name, options = {}) {
    const dir = join(workspace, ".herdr-bots", "bots", name);
    if (existsSync(dir)) return;
    cli(["init", name, "--home", workspace, "--mode", options.mode ?? "rw", "--spawn", options.spawn ?? "true"], { cwd: workspace });
  }

  function createTeam(teamName, roles) {
    const teamDir = join(workspace, ".herdr-bots", "teams", teamName);
    mkdirSync(join(teamDir, "roles"), { recursive: true });
    mkdirSync(join(teamDir, "skills"), { recursive: true });
    const config = {
      $schema: "../../runtime/schemas/team.schema.json",
      leader: "leader",
      roles: {},
    };
    for (const [role, spec] of Object.entries(roles)) {
      config.roles[role] = {
        bot: spec.bot ?? "worker",
        spawn: spec.spawn ?? [],
        skills: [],
        tools: [],
      };
      mkdirSync(join(teamDir, "roles", role), { recursive: true });
      writeFileSync(join(teamDir, "roles", role, "AGENTS.md"), `# ${role}\n`, "utf8");
    }
    writeFileSync(join(teamDir, "team.jsonc"), `${JSON.stringify(config, null, 2)}\n`, "utf8");
    writeFileSync(join(teamDir, "AGENTS.md"), `# ${teamName}\n`, "utf8");
    return teamDir;
  }

  function teamEnv(team, runId, role, spawn) {
    runIds.add(runId);
    return {
      HERDR_BOTS_HOME: workspace,
      BOTS_CURRENT_TEAM: team,
      BOTS_CURRENT_ROLE: role,
      BOTS_TEAM_RUN_ID: runId,
      BOTS_TEAM_SPAWN: spawn.join(","),
      BOTS_TEAM_DIR: join(workspace, ".herdr-bots", "teams", team),
      BOTS_CURRENT_BOT: "worker",
      BOTS_CURRENT_BOT_REF: "worker",
    };
  }

  function writeScenario(key, scenario) {
    const dir = join(workspace, ".herdr-bots", "faux-scenarios");
    mkdirSync(dir, { recursive: true });
    const logFile = scenario.logFile ?? join(logsDir, `${key}.jsonl`);
    const full = { ...scenario, logFile };
    const file = join(dir, `${key}.json`);
    writeFileSync(file, `${JSON.stringify(full, null, 2)}\n`, "utf8");
    return { path: file, logFile };
  }

  function scenarioForBot(botName, scenario) {
    return writeScenario(botName, scenario);
  }

  function scenarioForRole(role, scenario) {
    return writeScenario(`role-${role}`, scenario);
  }

  function readLog(logFile) {
    if (!existsSync(logFile)) return [];
    return readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean)
      .map(line => { try { return JSON.parse(line); } catch { return { event: "unparsed", line }; } });
  }

  function hcGet(address) {
    const res = spawnSync("hc", ["get", address, "--json"], { env: baseEnv, encoding: "utf8", timeout: 10000 });
    if (res.status !== 0) return null;
    try { return JSON.parse(res.stdout); } catch { return null; }
  }

  function hcListByLabel(label) {
    const res = spawnSync("hc", ["ls", "--all", "--json", "--label", label], { env: baseEnv, encoding: "utf8", timeout: 12000 });
    if (res.status !== 0) return [];
    try { return JSON.parse(res.stdout).terminals ?? []; } catch { return []; }
  }

  function hcRead(address) {
    const res = spawnSync("hc", ["read", address], { env: baseEnv, encoding: "utf8", timeout: 10000 });
    return res.stdout ?? "";
  }

  function hcListAll() {
    const res = spawnSync("hc", ["ls", "--all", "--json"], { env: baseEnv, encoding: "utf8", timeout: 12000 });
    if (res.status !== 0) return [];
    try {
      return JSON.parse(res.stdout).terminals ?? [];
    } catch {
      return [];
    }
  }

  function findByName(name) {
    return hcListAll().find(entry => entry.name === name && !String(entry.address).includes("/"))?.address ?? null;
  }

  function createIdleTerminal(options = {}) {
    const name = options.name ?? `${prefix}-${options.label ?? "idle"}`;
    const args = ["run", "--bg", "--no-notify", "--json", "--name", name, "--cwd", target];
    if (options.parent) args.push("--parent", options.parent, "--outlive-parent");
    else args.push("--no-parent");
    for (const [key, value] of Object.entries(options.labels ?? {})) args.push("--label", `${key}=${value}`);
    args.push("--", process.execPath, "-e",
      "process.stdout.write('\\x1b]7501;state=idle:app=idle\\x07');process.stdin.resume();");
    const res = spawnSync("hc", args, { cwd: target, env: baseEnv, encoding: "utf8", timeout: 15000 });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const address = JSON.parse(res.stdout).address;
    track(address);
    return { address, name };
  }

  function runRawTerminal(command, args, options = {}) {
    const name = options.name ?? `${prefix}-${options.label ?? "raw"}`;
    const hcArgs = ["run", "--bg", "--no-notify", "--json", "--name", name, "--cwd", target];
    if (options.parent) hcArgs.push("--parent", options.parent, "--outlive-parent");
    else hcArgs.push("--no-parent");
    for (const [key, value] of Object.entries(options.labels ?? {})) hcArgs.push("--label", `${key}=${value}`);
    hcArgs.push("--", command, ...args);
    const res = spawnSync("hc", hcArgs, { cwd: target, env: baseEnv, encoding: "utf8", timeout: 15000 });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const address = JSON.parse(res.stdout).address;
    track(address);
    return { address, name };
  }

  function track(address) {
    if (address) trackedIds.add(address);
    return address;
  }

  function launchAsync(options) {
    const args = ["run"];
    if (options.role) args.push("--role", options.role);
    else args.push(options.botRef);
    args.push(
      "--cwd", target,
      "--bg", "--async", "--no-repo",
      "--name", options.name,
      "--scope", options.scope,
      "--task", options.task,
      "--json",
    );
    if (options.replyTo) args.push("--reply-to", options.replyTo);
    for (const file of options.watch ?? []) args.push("--watch", file);
    const res = cli(args, {
      cwd: workspace,
      env: { ...(options.teamEnv ?? {}), HC_TERMINAL_ID: options.sender },
    });
    const receipt = JSON.parse(res.stdout);
    track(receipt.target);
    track(receipt.watcher);
    return receipt;
  }

  function command(args, options = {}) {
    return cli(args, {
      entry: options.entry,
      cwd: options.cwd ?? workspace,
      env: { ...(options.teamEnv ?? {}), ...(options.sender ? { HC_TERMINAL_ID: options.sender } : {}), ...(options.env ?? {}) },
      expectFail: options.expectFail,
    });
  }

  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    const errors = [];
    const step = fn => {
      try { fn(); } catch (error) { errors.push(error); }
    };
    try {
      const all = hcListAll();
      const matched = new Map();
      const queue = [];
      const add = address => {
        if (!address || String(address).includes("/") || matched.has(address)) return;
        const summary = all.find(entry => entry.address === address);
        if (summary && !summary.name && !trackedIds.has(address)) return;
        matched.set(address, summary ?? null);
        queue.push(address);
      };
      for (const id of trackedIds) add(id);
      for (const entry of all) {
        if (typeof entry.name === "string" && entry.name.startsWith(prefix)) add(entry.address);
      }
      const seenQueries = new Set();
      while (queue.length) {
        const address = queue.shift();
        for (const label of ["owner", "target"]) {
          const key = `${label}=${address}`;
          if (seenQueries.has(key)) continue;
          seenQueries.add(key);
          const res = spawnSync("hc", ["ls", "--all", "--json", "--label", key], { env: baseEnv, encoding: "utf8", timeout: 12000 });
          if (res.status !== 0) continue;
          try {
            for (const entry of JSON.parse(res.stdout).terminals ?? []) add(entry.address);
          } catch { /* ignore */ }
        }
      }
      for (const address of matched.keys()) {
        step(() => spawnSync("hc", ["kill", address], { env: baseEnv, encoding: "utf8", timeout: 10000 }));
      }
      for (const [address, summary] of matched) {
        step(() => {
          for (let attempt = 0; attempt < 8; attempt += 1) {
            const res = spawnSync("hc", ["rm", address], { env: baseEnv, encoding: "utf8", timeout: 10000 });
            // Already removed watchers still have tracked IDs. Retry only terminals present at cleanup.
            if (res.status === 0 || !summary) break;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
          }
        });
      }
    } catch (error) {
      errors.push(error);
    }
    step(() => {
      const server = spawnSync("hc", ["server", "stop", "--json"], { env: baseEnv, encoding: "utf8", timeout: 10000 });
      if (server.error) throw server.error;
    });
    step(() => rmSync(root, { recursive: true, force: true }));
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "faux fixture teardown failed");
  }

  t.after(cleanup);

  return {
    root, workspace, target, suffix, prefix, baseEnv, logsDir,
    cli, initBot, createTeam, teamEnv, writeScenario, scenarioForBot, scenarioForRole, readLog,
    hcGet, hcRead, hcListAll, hcListByLabel, findByName, createIdleTerminal, runRawTerminal,
    track, launchAsync, command, cleanup,
  };
}
