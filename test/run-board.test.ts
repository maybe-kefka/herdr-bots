import assert from "node:assert/strict";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { promisify } from "node:util";
import { boardTaskDir } from "@herdr-bots/collab/paths";
import { readTask } from "@herdr-bots/collab/storage";
import { buildLaunchPlan, initBot } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { cleanEnv, fixture, onBoardCleanup, startController } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

const bin = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

async function executePreview(plan: Awaited<ReturnType<typeof buildLaunchPlan>>, env: NodeJS.ProcessEnv) {
  const { home } = plan;
  const file = join(home, "plan.json");
  writeFileSync(file, JSON.stringify(plan));
  const runner = new URL(import.meta.resolve("@herdr-bots/board/runner"));
  const script = `
    import { readFileSync } from "node:fs";
    import { executeLaunchPlan } from ${JSON.stringify(runner.href)};
    process.exitCode = executeLaunchPlan(JSON.parse(readFileSync("plan.json", "utf8")), ${plan.bg}, { isTTY: true });
  `;
  const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script, bin], {
    cwd: home, env, timeout: 15000,
  });
  return stdout;
}

function workspace(t: TestContext) {
  const { root, home } = fixture(t);
  const meta = join(home, ".herdr-bots");
  initBot("helper", { homeOpts: home, callerCwd: home });
  const dir = join(meta, "teams", "crew");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "team.jsonc"), JSON.stringify({ leader: "lead", roles: { lead: { bot: "helper", spawn: [] } } }));
  const adapters = join(meta, "adapters");
  mkdirSync(adapters, { recursive: true });
  const script = `
    const url = process.env.BOTS_BOARD_URL;
    const report = sessions => console.log(JSON.stringify({ url, disabled: process.env.BOTS_NO_BOARD, sessions }));
    if (url && process.env.CHECK_LEASE) fetch(url + "/api/health").then(r => r.json()).then(r => report(r.activeSessions));
    else report();`;
  writeFileSync(join(adapters, "probe.mjs"), `export default {
    name: "probe", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0].path] }),
  };`);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_RUN_SKIP_EXEC: "1" });
  async function cli(args: string[], overrides: NodeJS.ProcessEnv = {}) {
    const { stdout } = await promisify(execFile)(process.execPath, [bin, ...args], {
      cwd: home, env: { ...env, ...overrides }, timeout: 15000,
    });
    return stdout;
  }
  return { home, meta, fake, env, cli };
}

test("bot and team quick launch previews stay detached offline", async t => {
  const { cli, fake, meta } = workspace(t);
  for (const args of [["launch", "helper", "--preview"], ["launch", "crew", "--team", "--preview"]]) {
    const plan = JSON.parse(await cli([...args, "--json"]));
    assert.equal(plan.board.action, "offline");
    assert.equal(plan.board.enabled, true);
    assert.equal(plan.board.running, false);
    assert.equal(plan.board.attach, false);
    assert.equal(plan.boardMount, false);
    for (const key of ["url", "hostHome", "mount", "parent", "attachCommand"]) assert.equal(plan.board[key], null);
    for (const key of ["link", "boardParent"]) assert.equal(Object.hasOwn(plan.board, key), false);
    assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);
    assert.equal(plan.childEnvVars.BOTS_NO_BOARD, undefined);
    assert.equal(existsSync(plan.sessionRulesPath), false);
  }
  assert.ok(fake.logs().every(call => call.cmd === "ls" || call.cmd === "--version"));
  assert.equal(existsSync(join(meta, "runtime", "board", "server.json")), false);
});

test("offline foreground launches run directly and drop inherited Board URLs", async t => {
  const { home, fake, env: base } = workspace(t);
  const env = { ...base, BOTS_BOARD_URL: "http://stale.invalid", FAKE_HC_FAIL_RUN: "1" };
  for (const team of [undefined, "crew"]) {
    const plan = await buildLaunchPlan(team ? "" : "helper", { team, homeOpts: home, cwd: home, cli: "probe", env });
    assert.deepEqual(JSON.parse(await executePreview(plan, env)), {});
  }
  assert.ok(fake.logs().every(call => !["run", "attach"].includes(call.cmd)));
});

async function trackBoardRequests(t: TestContext) {
  let requests = 0;
  const server = createServer((_, res) => {
    requests++;
    res.writeHead(503).end();
  });
  server.listen(0, "127.0.0.1");
  onBoardCleanup(t, () => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const env = { BOTS_BOARD_PORT: String(address.port), BOTS_BOARD_URL: "http://stale.invalid" };
  return { env, requests: () => requests };
}

test("explicit, configured and inherited disconnects skip discovery even for task bindings", async t => {
  const { home, meta, fake, env: base } = workspace(t);
  const { env, requests } = await trackBoardRequests(t);
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "probe" } }, roles: { "crew/lead": { board: false } },
  }));
  for (const team of [undefined, "crew"]) {
    const options = { homeOpts: home, cwd: home, team, board: team ? undefined : false, env: { ...base, ...env } };
    const target = team ? "" : "helper";
    const plan = await buildLaunchPlan(target, { ...options, taskId: "missing", bg: true });
    assert.equal(plan.board.action, "disabled");
    assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);
    assert.equal(plan.childEnvVars.BOTS_NO_BOARD, "1");
    assert.ok(plan.hcCommand.args.includes("BOTS_NO_BOARD=1"));
    const foreground = await buildLaunchPlan(target, options);
    assert.deepEqual(JSON.parse(await executePreview(foreground, options.env)), { disabled: "1" });
  }
  const isolated = { ...base, ...env, BOTS_NO_BOARD: "1" };
  const inherited = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env: isolated, board: true });
  assert.deepEqual(JSON.parse(await executePreview(inherited, isolated)), { disabled: "1" });
  assert.deepEqual(fake.logs(), []);
  assert.equal(requests(), 0);
});

test("a disconnected owner dispatches from the caller's task store into another workspace", async t => {
  const { home, cli, fake } = workspace(t);
  const target = workspace(t).home;
  const { env, requests } = await trackBoardRequests(t);
  const owner = { name: "supervisor", workspace: home, session: "resident", terminalId: "t123" } as const;
  const task = createTaskRecord({ home, workspace: home, cwd: home, title: "Dispatch", owner, source: "cli" });
  const args = ["helper", "--home", target, "--cwd", target, "--cli", "probe", "--no-board",
    "--bg", "--task-id", task.id, "--json"];
  const caller = { ...env, HC_TERMINAL_ID: owner.terminalId };
  await assert.rejects(cli(["task", "run", ...args], { ...env, HC_TERMINAL_ID: "t456" }), /Task not found/);
  const plan = JSON.parse(await cli(["task", "run", "--preview", ...args], caller));
  assert.equal(plan.childEnvVars.BOTS_TASK_DIR, boardTaskDir(home, task.id));
  assert.equal(plan.childEnvVars.HERDR_BOTS_HOME, target);
  assert.deepEqual(readTask(home, task.id), task);
  const receipt = JSON.parse(await cli(["task", "run", ...args], caller));
  const worker = readTask(home, task.id).roles.find(role => role.role === "worker");
  assert.equal(worker?.terminalId, receipt.target);
  assert.equal(worker?.workspace, target);
  assert.equal(worker?.reportToTerminalId, owner.terminalId);
  assert.equal(worker?.ownerEpoch, task.ownerEpoch);
  assert.ok(fake.logs().every(call => call.cmd === "get" || (call.cmd === "run" && call.args.includes("kind=agent"))));
  assert.equal(requests(), 0);
});

test("a running Board is discoverable without hc and foreground leases last until the agent exits", async t => {
  const host = fixture(t);
  const { home, env: base, fake } = workspace(t);
  const { info, controller } = await startController(t, { home: host.home, hcEnabled: false });
  const env = { ...base, PATH: home, BOTS_BOARD_PORT: String(info.port), CHECK_LEASE: "1" };
  const options = { homeOpts: home, cwd: home, cli: "probe", env };
  const preview = await buildLaunchPlan("helper", options);
  assert.equal(preview.board.action, "reuse");
  assert.equal(preview.board.attach, false);
  assert.equal(preview.board.url, info.url);
  assert.equal(JSON.stringify(preview).includes(info.token), false);
  assert.deepEqual(controller.workspaceSnapshot().workspaces, [host.home]);
  for (const team of ["crew", undefined]) {
    const plan = await buildLaunchPlan(team ? "" : "helper", { ...options, team });
    const output = JSON.parse(await executePreview(plan, env));
    assert.deepEqual(output, { url: info.url, sessions: 1 });
    assert.ok(controller.workspaceSnapshot().workspaces.includes(home));
    assert.equal((await (await fetch(info.url + "/api/health")).json()).activeSessions, 0);
  }
  assert.deepEqual(fake.logs(), []);
});

test("a stopped Board leaves no parent, attach or URL in the executed background plan", async t => {
  const { home, env, fake } = workspace(t);
  const { controller, info } = await startController(t, { home, hcEnabled: false });
  fake.update(state => state.terminals.push({ address: "t123", state: "live", labels: { kind: "board", board_home: home } }));
  const plan = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, bg: true, cli: "probe", env });
  assert.equal(plan.board.parent, "t123");
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, info.url);
  await controller.stop();
  const receipt = JSON.parse(await executePreview(plan, env));
  assert.equal(receipt.board.action, "offline");
  assert.equal(receipt.board.parent, null);
  assert.equal(receipt.board.url, null);
  assert.equal(receipt.board.attach, false);
  const launches = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(launches.length, 1);
  assert.ok(launches[0].args.includes("kind=agent"));
  assert.ok(!launches[0].args.includes("--parent"));
  assert.ok(!launches[0].args.some(arg => arg.includes(info.url)));
});

test("team background launches only mount under a running Board when connected", async t => {
  const host = fixture(t);
  const { home, meta, cli, fake } = workspace(t);
  const { info, controller } = await startController(t, { home: host.home, hcEnabled: false });
  fake.update(state => state.terminals.push({
    address: "t123", state: "live", labels: { kind: "board", board_home: host.home },
  }));
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "probe" }, board: true },
    roles: { "crew/lead": { board: false } },
  }));
  const env = { BOTS_BOARD_PORT: String(info.port), BOTS_BOARD_URL: info.url };
  const args = ["launch", "crew", "--team", "--bg", "--json"];
  const disabled = JSON.parse(await cli([...args, "--name", "isolated"], env));
  assert.equal(disabled.board.action, "disabled");
  assert.equal(disabled.board.reason, "config");
  assert.equal(disabled.board.url, null);
  assert.deepEqual(fake.logs().map(entry => entry.cmd), ["run"]);
  const launch = fake.logs()[0].args;
  assert.ok(launch.includes("BOTS_NO_BOARD=1"));
  assert.ok(!launch.includes("--parent"));
  assert.ok(!launch.some(arg => arg.includes(info.url)));
  assert.deepEqual(controller.workspaceSnapshot().workspaces, [host.home]);

  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({ defaults: { launch: { cli: "probe" }, board: true } }));
  const connected = JSON.parse(await cli([...args, "--name", "connected"], env));
  assert.equal(connected.board.action, "reuse");
  assert.equal(connected.board.parent, "t123");
  assert.equal(connected.board.url, info.url);
  assert.ok(controller.workspaceSnapshot().workspaces.includes(home));
  const launches = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(launches.length, 2);
  assert.ok(launches.every(entry => entry.args.includes("kind=agent")));
  assert.equal(launches[1].args[launches[1].args.indexOf("--parent") + 1], "t123");
  assert.equal((await (await fetch(info.url + "/api/health")).json()).activeSessions, 1);
});

test("online interactive launches keep a herdr-app Tab and attach from a plain terminal", async t => {
  const { home, fake, env } = workspace(t);
  const { info } = await startController(t, { home, hcEnabled: false });
  fake.update(state => state.terminals.push(
    { address: "t123", state: "live", labels: { kind: "board", board_home: home } },
    { address: "t222", state: "live", labels: { "herdr.tab": "tab1" } },
  ));
  const tabEnv = { ...env, HC_TERMINAL_ID: "t222", CHECK_LEASE: "1" };
  const options = { homeOpts: home, cwd: home, cli: "probe" };
  const tab = await buildLaunchPlan("helper", { ...options, env: tabEnv });
  assert.equal(tab.board.parent, "t222");
  assert.equal(tab.board.attach, false);
  assert.equal(Object.hasOwn(tab.board, "link"), false);
  assert.equal(Object.hasOwn(tab.board, "boardParent"), false);
  assert.deepEqual(JSON.parse(await executePreview(tab, tabEnv)), { url: info.url, sessions: 1 });
  assert.ok(fake.logs().every(call => !["run", "attach"].includes(call.cmd)));

  const plain = await buildLaunchPlan("helper", { ...options, env });
  assert.equal(plain.board.attach, true);
  assert.match(await executePreview(plain, env), /Detached from helper/);
  const calls = fake.logs().filter(call => ["run", "attach"].includes(call.cmd));
  assert.deepEqual(calls.map(call => call.cmd), ["run", "attach"]);
  assert.ok(calls[0].args.includes("kind=agent"));
  assert.equal(calls[0].args[calls[0].args.indexOf("--parent") + 1], "t123");
});
