import assert from "node:assert/strict";
import { useTaskContext } from "@herdr-bots/collab/task-context";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { spawn, spawnSync } from "node:child_process";
import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { boardServicePaths } from "@herdr-bots/board/client/paths";
import { boardPaths, boardTaskDir, boardTaskFile, contextPath } from "@herdr-bots/collab/paths";
import { prepareTaskWorkerDispatch, resolveLaunchTask } from "@herdr-bots/collab/task-dispatch";
import { buildLaunchPlan, initBot, setupHome } from "@herdr-bots/board/runner";
import { createBoardServer } from "@herdr-bots/board/server";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-config-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home });
  const config = join(home, ".herdr-bots", "config.local.jsonc");
  const botConfig = join(home, ".herdr-bots", "bots", "helper", "bot.jsonc");
  const fake = installFakeHc(root);
  return { root, home, config, botConfig, fake };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env, path?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  if (path !== undefined) env.PATH = path;
  return env;
}

function runCliAsync(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function snapshot(dir: string): Array<[string, number, string]> {
  if (!existsSync(dir)) return [];
  const rows: Array<[string, number, string]> = [];
  function walk(current: string) {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(current, entry.name);
      const stat = statSync(full);
      rows.push([full, stat.mtimeMs, entry.isDirectory() ? "dir" : readFileSync(full, "utf8")]);
      if (entry.isDirectory()) walk(full);
    }
  }
  walk(dir);
  return rows;
}

test("board config defaults to passive discovery and layers bot, defaults, bots and roles with strict validation", async t => {
  const { root, home, botConfig, config, fake } = fixture(t);
  const env = fake.env(cleanEnv());
  const plan = () => buildLaunchPlan("helper", { homeOpts: home, cwd: home, env });
  let p = await plan();
  assert.equal(p.board.enabled, true);
  assert.equal(p.board.action, "offline");
  assert.equal(p.board.reason, "default");
  assert.equal(p.board.topLevel, true);
  assert.equal(p.board.mount, null);
  assert.equal(p.board.parent, null);
  assert.equal(p.board.attach, false);
  assert.equal(p.board.attachCommand, null);
  assert.equal(p.board.port, Number(env.BOTS_BOARD_PORT));
  assert.equal(p.childEnvVars.BOTS_BOARD_URL, undefined);
  assert.equal(p.config.board, null);
  assert.equal(p.config.sources.board, undefined);

  const noHc = cleanEnv(process.env, dirname(process.execPath));
  const noHcPlan = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env: noHc });
  assert.equal(noHcPlan.board.enabled, true);
  assert.equal(noHcPlan.board.action, "offline");
  assert.equal(noHcPlan.childEnvVars.BOTS_BOARD_URL, undefined);

  writeFileSync(botConfig, JSON.stringify({ board: true }));
  p = await plan();
  assert.equal(p.board.enabled, true);
  assert.equal(p.board.action, "offline");
  assert.equal(p.board.reason, "config");
  assert.equal(p.config.board, true);

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: false } }));
  p = await plan();
  assert.equal(p.board.enabled, false);
  assert.equal(p.board.reason, "config");
  assert.equal(p.config.board, false);
  assert.equal(p.config.sources.board.file, config);

  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: true },
    bots: { helper: { board: false } },
  }));
  p = await plan();
  assert.equal(p.board.enabled, false);
  assert.equal(p.config.board, false);

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } }, bots: { helper: { board: true } } }));
  p = await plan();
  assert.equal(p.board.enabled, true);
  assert.equal(p.board.action, "offline");

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: true }, bots: { helper: { board: false } } }));
  p = await buildLaunchPlan("", { homeOpts: home, role: "helper", cwd: home, env }).catch(() => null) as typeof p | null;
  // Role-only resolution needs a team; create one to verify role precedence.
  assert.equal(p, null);
  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "member", roles: { member: { bot: "helper", spawn: [] } },
  }));
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: true },
    bots: { helper: { board: false } },
    roles: { "crew/member": { board: true } },
  }));
  const teamPlan = await buildLaunchPlan("", { homeOpts: home, team: "crew", cwd: home, env });
  assert.equal(teamPlan.board.enabled, true);
  assert.equal(teamPlan.config.board, true);

  writeFileSync(config, JSON.stringify({ defaults: { board: "yes" } }));
  await assert.rejects(plan(), /config\.local\.jsonc\) defaults\.board/);
  writeFileSync(botConfig, JSON.stringify({ board: "yes" }));
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } } }));
  await assert.rejects(plan(), /Invalid board/);

  // CLI flags override config: --no-board disables explicit true, --board re-enables explicit false.
  writeFileSync(botConfig, JSON.stringify({}));
  const disabled = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env, board: false });
  assert.equal(disabled.board.enabled, false);
  assert.equal(disabled.board.reason, "--no-board");
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: false } }));
  const forced = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env, board: true });
  assert.equal(forced.board.enabled, true);
  assert.equal(forced.board.reason, "--board");
  writeFileSync(botConfig, JSON.stringify({}));
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } } }));
  assert.ok(root);
});

test("Board launch previews are read-only for disabled, offline and reused services", async t => {
  const { home } = fixture(t);
  const nodeOnlyPath = dirname(process.execPath);
  const isolatedPort = cleanEnv(process.env, nodeOnlyPath).BOTS_BOARD_PORT;
  const boardDir = join(home, ".herdr-bots", "runtime", "board");
  const before = snapshot(join(home, ".herdr-bots"));

  const options = { homeOpts: home, cwd: home, env: cleanEnv(process.env, nodeOnlyPath) };
  const disabledPlan = await buildLaunchPlan("helper", { ...options, board: false });
  assert.equal(disabledPlan.board.enabled, false);
  assert.equal(disabledPlan.board.action, "disabled");
  assert.deepEqual(snapshot(join(home, ".herdr-bots")), before);

  const offline = spawnSync(process.execPath, [BIN, "launch", "helper", "--preview", "--home", home, "--cwd", home, "--json"], {
    cwd: home, env: cleanEnv(process.env, nodeOnlyPath), encoding: "utf8",
  });
  assert.equal(offline.status, 0, offline.stderr);
  const offlinePlan = JSON.parse(offline.stdout);
  assert.equal(offlinePlan.board.enabled, true);
  assert.equal(offlinePlan.board.action, "offline");
  assert.equal(offlinePlan.board.running, false);
  assert.equal(offlinePlan.board.url, null);
  assert.equal(offlinePlan.board.port, Number(isolatedPort));
  assert.equal(offlinePlan.childEnvVars.BOTS_BOARD_URL, undefined);
  assert.equal(existsSync(boardDir), false);
  assert.deepEqual(snapshot(join(home, ".herdr-bots")), before);

  const controller = createBoardServer({ home, host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv(process.env, nodeOnlyPath) });
  const info = await controller.start();
  try {
    const afterStart = snapshot(join(home, ".herdr-bots"));
    controller.processDeliveries();
    assert.deepEqual(snapshot(join(home, ".herdr-bots")), afterStart);
    const reuse = await runCliAsync(["launch", "helper", "--preview", "--home", home, "--cwd", home, "--json"], home, cleanEnv(process.env, nodeOnlyPath));
    assert.equal(reuse.status, 0, reuse.stderr);
    const reusePlan = JSON.parse(reuse.stdout);
    assert.equal(reusePlan.board.enabled, true);
    assert.equal(reusePlan.board.action, "reuse");
    assert.equal(reusePlan.board.running, true);
    assert.equal(reusePlan.board.url, info.url);
    assert.equal(reusePlan.board.hostHome, home);
    assert.equal(reusePlan.board.pid, process.pid);
    assert.equal(reusePlan.childEnvVars.BOTS_BOARD_URL, info.url);
    assert.ok(!reuse.stdout.includes(info.token), "resolve output must not expose the board token");
    assert.deepEqual(snapshot(join(home, ".herdr-bots")), afterStart);
    const foreground = await buildLaunchPlan("helper", options);
    assert.equal(foreground.board.url, info.url);
    assert.equal(foreground.board.hostHome, home);
  } finally {
    await controller.stop();
  }
});

function residentTask(home: string) {
  return createTaskRecord({
    home, workspace: home, cwd: home, title: "Preview", source: "cli",
    owner: { name: "helper", workspace: home, session: "resident", terminalId: "t15" },
  });
}

test("Worker previews resolve a legacy Owner in the caller workspace without migrating a running Board", async t => {
  const { home } = fixture(t);
  const callerCwd = fixture(t).home;
  const task = residentTask(fixture(t).home);
  const { database } = boardPaths(callerCwd);
  const { serverFile } = boardServicePaths(callerCwd);
  mkdirSync(boardTaskDir(callerCwd, task.id), { recursive: true });
  writeFileSync(boardTaskFile(callerCwd, task.id), JSON.stringify(task));
  writeFileSync(serverFile, JSON.stringify({ home: callerCwd, pid: process.pid }));
  const selection = contextPath(callerCwd, "t15");
  mkdirSync(dirname(selection), { recursive: true });
  writeFileSync(selection, JSON.stringify({ selection: { state: "active", taskId: task.id, ownerEpoch: task.ownerEpoch }, read: {} }));
  const before = snapshot(callerCwd);
  const env = { ...cleanEnv(), HC_TERMINAL_ID: "t15" };
  const owner = { ...env, BOTS_TASK_ID: task.id, BOTS_TASK_DIR: boardTaskDir(callerCwd, task.id) };
  assert.equal(resolveLaunchTask(home, { callerCwd, hostHome: null }, owner)?.taskId, task.id);
  const plan = await buildLaunchPlan("helper", { homeOpts: home, callerCwd, cwd: home, env, bg: true, board: false, taskId: task.id });
  assert.equal(plan.workerTaskHome, callerCwd);
  assert.equal(plan.taskDir, boardTaskDir(callerCwd, task.id));
  assert.equal(resolveLaunchTask(home, { callerCwd, taskId: task.id, hostHome: null }, { HC_TERMINAL_ID: "other" })?.workerTaskHome, home);
  assert.equal(existsSync(boardPaths(home).dir), false);
  assert.throws(() => prepareTaskWorkerDispatch(plan, env), /Stop the running Board/);
  assert.equal(existsSync(database), false);
  assert.deepEqual(snapshot(callerCwd), before);
});

test("a damaged candidate cannot override a verified host task with leftover JSON", t => {
  const { home } = fixture(t);
  const hostHome = fixture(t).home;
  const task = residentTask(hostHome);
  mkdirSync(boardTaskDir(home, task.id), { recursive: true });
  writeFileSync(boardTaskFile(home, task.id), JSON.stringify(task));
  writeFileSync(boardPaths(home).database, "damaged");
  const before = snapshot(home);
  const options = { callerCwd: home, taskId: task.id, hostHome };
  assert.equal(resolveLaunchTask(home, options, {})?.workerTaskHome, hostHome);
  assert.equal(resolveLaunchTask(home, { ...options, hostHome: null }, {})?.workerTaskHome, home);
  assert.deepEqual(snapshot(home), before);
});

test("implicit Worker previews read committed selections from closed and live WAL stores without touching either", async t => {
  const { home } = fixture(t);
  const first = residentTask(home);
  const env = { HC_TERMINAL_ID: "t15", BOTS_TASK_ID: first.id, BOTS_TASK_DIR: boardTaskDir(home, first.id) };
  const preview = (expected: string) => {
    const before = snapshot(home);
    const plan = resolveLaunchTask(home, { callerCwd: home, hostHome: null }, env);
    assert.equal(plan?.taskDir, boardTaskDir(home, expected));
    assert.deepEqual(snapshot(home), before);
  };
  await useTaskContext(home, "t15", first.id);
  preview(first.id);
  const { database } = boardPaths(home);
  const writer = new DatabaseSync(database);
  try {
    writer.exec("PRAGMA user_version");
    const second = residentTask(home);
    await useTaskContext(home, "t15", second.id);
    assert.ok(statSync(`${database}-wal`).size > 0);
    preview(second.id);
  } finally { writer.close(); }
});

test("a checkpoint between preview copies cannot restore a previous resident selection", async t => {
  const { home } = fixture(t);
  const first = residentTask(home);
  const second = residentTask(home);
  await useTaskContext(home, "t15", first.id);
  const { database } = boardPaths(home);
  const writer = new DatabaseSync(database);
  const copy = fs.copyFileSync;
  let resets = 0;
  let continuous = false;
  try {
    writer.exec("PRAGMA user_version");
    await useTaskContext(home, "t15", second.id);
    const env = { HC_TERMINAL_ID: "t15", BOTS_TASK_ID: first.id, BOTS_TASK_DIR: boardTaskDir(home, first.id) };
    const preview = () => resolveLaunchTask(home, { callerCwd: home, hostHome: null }, env);
    t.mock.method(fs, "copyFileSync", (...args: Parameters<typeof copy>) => {
      copy(...args);
      if (args[0] !== database || (resets && !continuous)) return;
      // Move the selection into the main file, then reuse the WAL for an unrelated page.
      assert.equal(writer.prepare("PRAGMA wal_checkpoint(RESTART)").get()?.busy, 0);
      writer.exec("PRAGMA user_version = 2");
      resets++;
    });
    syncBuiltinESMExports();
    assert.equal(preview()?.taskId, second.id);
    assert.equal(resets, 1);
    continuous = true;
    const options = { callerCwd: home, hostHome: null, taskId: second.id };
    assert.throws(() => resolveLaunchTask(home, options, env), /storage changed.*Retry/);
    assert.equal(resets, 4, "stop after three unstable snapshots instead of trying another store");
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    writer.close();
  }
});

test("board flag schemas document the option and bundled schemas match sources", () => {
  const botSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "bot.schema.json"), "utf8"));
  const configSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "config.schema.json"), "utf8"));
  const bundledBot = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "schemas", "bot.schema.json"), "utf8"));
  const bundledConfig = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "schemas", "config.schema.json"), "utf8"));
  assert.equal(botSchema.properties.board.type, "boolean");
  assert.ok(botSchema.properties.board.description.includes("BOTS_NO_BOARD=1"));
  assert.equal(configSchema.definitions.settings.properties.board.type, "boolean");
  assert.equal(configSchema.properties.roles.additionalProperties.properties.board.type, "boolean");
  assert.deepEqual(bundledBot, botSchema);
  assert.deepEqual(bundledConfig, configSchema);
});

test("team previews resolve Board settings separately for every role", async t => {
  const { home } = fixture(t);
  writeFileSync(join(home, ".herdr-bots", "bots", "helper", "bot.jsonc"), JSON.stringify({
    mode: "rw", spawn: true, inheritCwdContext: true, skills: [],
  }));
  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "leader", roles: { leader: { bot: "helper", spawn: ["member"] }, member: { bot: "helper", spawn: [] } },
  }));
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: false },
    roles: { "crew/member": { board: true } },
  }));
  const nodeOnlyPath = dirname(process.execPath);
  const options = { homeOpts: home, cwd: home, env: cleanEnv(process.env, nodeOnlyPath), team: "crew" };
  for (const role of ["leader", "member"]) {
    const plan = await buildLaunchPlan("", { ...options, role });
    assert.equal(plan.board.enabled, role === "member");
    assert.equal(plan.board.action, role === "member" ? "offline" : "disabled");
    const flagged = await buildLaunchPlan("", { ...options, role, board: true });
    assert.equal(flagged.board.enabled, true);
    assert.equal(flagged.board.action, "offline");
    assert.equal(flagged.board.url, null);
  }
});
