import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: true, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function writeTeam(metaDir: string, name: string) {
  const dir = join(metaDir, "teams", name);
  mkdirSync(dir, { recursive: true });
  const config = {
    leader: "leader",
    roles: {
      leader: { bot: "helper", spawn: ["member"], skills: [], tools: [] },
      member: { bot: "helper", spawn: [], skills: [], tools: [] },
    },
  };
  writeFileSync(join(dir, "team.jsonc"), `${JSON.stringify(config, null, 2)}\n`);
  for (const role of ["leader", "member"]) {
    mkdirSync(join(dir, "roles", role), { recursive: true });
    writeFileSync(join(dir, "roles", role, "AGENTS.md"), `# ${role}\n`);
  }
  mkdirSync(join(dir, "skills"), { recursive: true });
}

export function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-workers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(work, { recursive: true });
  const setup = setupHome({ homeDir: home });
  writeFileSync(setup.localConfigFile, `${JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: false },
  }, null, 2)}\n`);
  writeBot(home, "router", {
    description: "Router",
    mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(home, "helper", { description: "Worker helper" });
  writeTeam(setup.metaDir, "crew");
  const baseEnv = cleanEnv(process.env);
  const env = (extra: Record<string, string> = {}) => fake.env({
    ...baseEnv, FAKE_HC_RUN_SKIP_EXEC: "1", ...extra,
  });
  const command = (entry: string) => (args: string[], extra: Record<string, string> = {}) => {
    return spawnSync(process.execPath, [entry, ...args], {
      cwd: work, env: env(extra), encoding: "utf8", timeout: 30000,
    });
  };
  const cli = command(BIN);
  const bots = command(join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs"));
  function taskDir(id: string) {
    return join(home, ".herdr-bots", "runtime", "board", "tasks", id);
  }
  function createTask(handler = "router") {
    const result = cli([
      "task", "create", "--home", home, "--title", "Ship feature", "--handler", handler, "--prompt", "Do it", "--json",
    ]);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as Record<string, any>;
  }
  function ownerEnv(task: Record<string, any>, extra: Record<string, string> = {}) {
    const owner = task.roles.find((role: any) => role.role === "owner" && role.active);
    return {
      HC_TERMINAL_ID: String(owner.terminalId),
      BOTS_CURRENT_BOT: String(owner.name),
      BOTS_CURRENT_MODE: "rw",
      BOTS_TASK_ID: String(task.id),
      BOTS_TASK_DIR: taskDir(String(task.id)),
      HERDR_BOTS_HOME: home,
      ...extra,
    };
  }
  function workerEnv(taskId: string, terminalId: string, extra: Record<string, string> = {}) {
    return {
      HC_TERMINAL_ID: terminalId,
      BOTS_CURRENT_BOT: "helper",
      BOTS_TASK_ID: taskId,
      BOTS_TASK_DIR: taskDir(taskId),
      HERDR_BOTS_HOME: home,
      ...extra,
    };
  }
  function ownerOf(task: Record<string, any>) {
    return task.roles.find((role: any) => role.role === "owner" && role.active);
  }
  function workersOf(task: Record<string, any>) {
    return task.roles.filter((role: any) => role.role === "worker");
  }
  return {
    root, home, work, fake, setup, cli, bots, taskDir, createTask, env,
    ownerEnv, workerEnv, ownerOf, workersOf,
  };
}
