import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "../../dist/board/server/index.js";
import { setupHome } from "../../dist/runner/index.js";
import { PACKAGE_ROOT } from "../../dist/workspace/paths.js";
import { installFakeHc } from "./fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

export function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: true, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function writeLocalConfig(home: string) {
  const setup = setupHome({ homeDir: home });
  writeFileSync(setup.localConfigFile, `${JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: false },
  }, null, 2)}\n`);
}

function writeRegisteredWorkspaces(home: string, workspaces: string[]) {
  const file = join(home, ".herdr-bots", "runtime", "board", "workspaces.json");
  mkdirSync(join(home, ".herdr-bots", "runtime", "board"), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ workspaces }, null, 2)}\n`);
}

export function localFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-handoff-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  writeLocalConfig(home);
  writeLocalConfig(second);
  writeRegisteredWorkspaces(home, [home, second]);
  writeBot(home, "router", {
    description: "Default router", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Resident supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(second, "worker-bot", {
    description: "Second workspace per-task handler",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  writeBot(second, "worker-twin", {
    description: "Second workspace reviewer",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  writeBot(second, "helper", { description: "Worker helper" });
  const baseEnv = fake.env({ ...cleanEnv(process.env), FAKE_HC_RUN_SKIP_EXEC: "1" });
  function cli(args: string[], extra: Record<string, string> = {}) {
    return spawnSync(process.execPath, [BIN, ...args], {
      cwd: root, env: { ...baseEnv, ...extra }, encoding: "utf8", timeout: 30000,
    });
  }
  async function cliOnline(args: string[], extra: Record<string, string>) {
    const { stdout } = await promisify(execFile)(process.execPath, [BIN, ...args], {
      cwd: root, env: { ...baseEnv, ...extra }, encoding: "utf8", timeout: 30000,
    });
    return JSON.parse(stdout);
  }
  function taskDir(taskId: string) {
    return join(home, ".herdr-bots", "runtime", "board", "tasks", taskId);
  }
  function ownerEnv(task: Record<string, any>, extra: Record<string, string> = {}) {
    const owner = task.roles.find((role: any) => role.role === "owner" && role.active);
    return {
      HC_TERMINAL_ID: String(owner.terminalId),
      BOTS_CURRENT_BOT: String(owner.name),
      BOTS_CURRENT_MODE: "rw",
      BOTS_TASK_ID: String(task.id),
      BOTS_TASK_DIR: taskDir(String(task.id)),
      HERDR_BOTS_HOME: String(owner.workspace),
      ...extra,
    };
  }
  function workerEnv(taskId: string, terminalId: string, extra: Record<string, string> = {}) {
    return {
      HC_TERMINAL_ID: terminalId,
      BOTS_CURRENT_BOT: "helper",
      BOTS_TASK_ID: taskId,
      BOTS_TASK_DIR: taskDir(taskId),
      HERDR_BOTS_HOME: second,
      ...extra,
    };
  }
  function activeOwner(task: Record<string, any>) {
    return task.roles.find((role: any) => role.role === "owner" && role.active);
  }
  return { root, fake, home, second, cli, cliOnline, taskDir, ownerEnv, workerEnv, activeOwner };
}

export interface LaunchCall {
  entry: string;
  args: readonly string[];
  home: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller: BoardServerController = createBoardServer({ host: "127.0.0.1", port: 0, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

export async function callJson(
  info: { url: string; token: string }, path: string, init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${info.url}${path}`, { method: init.method ?? "GET", headers, ...(body ? { body } : {}) });
  const text = await response.text();
  return { status: response.status, json: JSON.parse(text) as Record<string, any>, text };
}
