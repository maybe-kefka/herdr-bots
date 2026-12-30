import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import {
  buildLaunchPlan, executeLaunchPlan, initBot, setupHome,
} from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { readBoardServerInfo } from "../dist/board/store/index.js";
import { startBoardBackground, stopBoard } from "../dist/board/lifecycle/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-herdr-tab-"));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  t.after(() => {
    const server = readBoardServerInfo(home);
    if (server) {
      try { process.kill(server.pid, "SIGKILL"); } catch { /* already gone */ }
    }
    rmSync(root, { recursive: true, force: true });
  });
  return { root, home, fake };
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

async function withProcessEnv<T>(patch: Record<string, string | undefined>, fn: () => T | Promise<T>): Promise<T> {
  const saved = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(patch)) {
    saved.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function fakePatch(fakeEnv: NodeJS.ProcessEnv, extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    PATH: fakeEnv.PATH,
    FAKE_HC_STATE: fakeEnv.FAKE_HC_STATE,
    FAKE_HC_LOG: fakeEnv.FAKE_HC_LOG,
    FAKE_HC_RUN_FAKE_EXIT: undefined,
    FAKE_HC_RUN_FAKE_OUTPUT: undefined,
    FAKE_HC_ATTACH_FINISH: undefined,
    FAKE_HC_ATTACH_FINISH_EXIT: undefined,
    FAKE_HC_ATTACH_FINISH_OUTPUT: undefined,
    FAKE_HC_ATTACH_EXIT_CODE: undefined,
    ...extra,
  };
}

function writeAdapter(home: string, name: string, script: string): void {
  const dir = join(home, ".herdr-bots", "adapters");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.mjs`), `export default {
  name: ${JSON.stringify(name)},
  binary: process.execPath,
  capabilities: [],
  build: ({ context }) => ({ args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0]?.path ?? ""] }),
};
`);
}

function addHerdrTab(fake: ReturnType<typeof installFakeHc>, home: string, address = "t-tab1") {
  fake.update(state => {
    state.terminals.push({
      address, name: "herdr-tab", cwd: home, state: "live", status: null,
      labels: { "herdr.tab": "tab-herdr-1", kind: "user" },
    });
  });
  return address;
}

function assertMountPreview(board: object): void {
  for (const key of ["mount", "parent", "attach"]) assert.ok(Object.hasOwn(board, key), key);
  for (const key of ["boardParent", "link"]) assert.equal(Object.hasOwn(board, key), false, key);
}

test("offline herdr-app Tab runs directly without starting any hc terminal", async t => {
  const { root, home, fake } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  const marker = join(root, "marker.txt");
  writeAdapter(home, "echo", `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(marker)}, process.env.BOTS_BOARD_URL || "missing")`);
  const tabId = addHerdrTab(fake, home);
  const fakeEnv = fake.env(cleanEnv());
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };

  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: tabEnv });
  assert.equal(plan.topLevel, true);
  assert.equal(plan.board.enabled, true);
  assert.equal(plan.board.action, "offline");
  assert.equal(plan.board.mount, null);
  assert.equal(plan.board.parent, null);
  assert.equal(plan.board.attach, false);
  assert.equal(plan.board.attachCommand, null);
  assertMountPreview(plan.board);
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);

  await withProcessEnv(fakePatch(fakeEnv, { HC_TERMINAL_ID: tabId }), async () => {
    assert.equal(executeLaunchPlan(plan, false, { isTTY: true }), 0);
  });
  assert.equal(readFileSync(marker, "utf8"), "missing");
  assert.equal(readBoardServerInfo(home), null);
  assert.ok(fake.logs().every(entry => entry.cmd !== "run" && entry.cmd !== "attach"));
});

test("herdr-app Tab reuses a healthy board without starting a second instance", async t => {
  const { root, home, fake } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  const marker = join(root, "marker.txt");
  writeAdapter(home, "echo", `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(marker)}, process.env.BOTS_BOARD_URL || "missing")`);
  const tabId = addHerdrTab(fake, home);
  const fakeEnv = fake.env(cleanEnv());
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };

  const started = await startBoardBackground({ home, env: fakeEnv });
  assert.equal(started.running, true);
  const info = readBoardServerInfo(home)!;
  fake.clearLogs();
  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: tabEnv });
  assert.equal(plan.board.action, "reuse");
  assert.equal(plan.board.running, true);
  assert.equal(plan.board.mount, "agent");
  assert.equal(plan.board.parent, tabId);
  assert.equal(plan.board.attach, false);
  assertMountPreview(plan.board);
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, info.url);

  await withProcessEnv(fakePatch(fakeEnv, { HC_TERMINAL_ID: tabId }), async () => {
    assert.equal(executeLaunchPlan(plan, false, { isTTY: true }), 0);
  });
  assert.equal(readFileSync(marker, "utf8"), info.url);
  assert.equal(readBoardServerInfo(home)?.pid, info.pid);
  assert.ok(fake.logs().every(entry => entry.cmd !== "run" && entry.cmd !== "attach"));
  await stopBoard({ home, env: fakeEnv });
});

test("herdr-app Tab runs offline if the Board stops between preview and execution", async t => {
  const { root, home, fake } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  const marker = join(root, "race-marker.txt");
  writeAdapter(home, "echo", `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(marker)}, process.env.BOTS_BOARD_URL || "missing")`);
  const tabId = addHerdrTab(fake, home);
  const fakeEnv = fake.env(cleanEnv());
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };

  const started = await startBoardBackground({ home, env: fakeEnv });
  assert.equal(started.running, true);
  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: tabEnv });
  assert.equal(plan.board.action, "reuse");
  assert.equal(plan.board.mount, "agent");
  assert.equal(plan.board.parent, tabId);
  assertMountPreview(plan.board);

  await stopBoard({ home, env: fakeEnv });
  fake.clearLogs();
  await withProcessEnv(fakePatch(fakeEnv, { HC_TERMINAL_ID: tabId }), async () => {
    assert.equal(executeLaunchPlan(plan, false, { isTTY: true }), 0);
  });
  assert.equal(plan.board.action, "offline");
  assert.equal(plan.board.parent, null);
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);
  assert.equal(readFileSync(marker, "utf8"), "missing");
  assert.equal(readBoardServerInfo(home), null);
  assert.ok(fake.logs().every(entry => entry.cmd !== "run" && entry.cmd !== "attach"));
});

test("herdr-app Tab explicit --bg keeps the caller Tab as parent", async t => {
  const { root, home, fake } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const tabId = addHerdrTab(fake, home);
  const fakeEnv = fake.env(cleanEnv());
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };

  await startBoardBackground({ home, env: fakeEnv });
  fake.clearLogs();
  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: true, name: "herdr-bg-agent", env: tabEnv });
  assert.equal(plan.board.mount, "agent");
  assert.equal(plan.board.parent, tabId);
  assert.equal(plan.board.attach, false);
  assertMountPreview(plan.board);
  assert.ok(plan.hcCommand);
  assert.equal(plan.hcCommand.args[plan.hcCommand.args.indexOf("--parent") + 1], tabId);

  await withProcessEnv(fakePatch(fakeEnv, { HC_TERMINAL_ID: tabId }), async () => {
    assert.equal(executeLaunchPlan(plan), 0);
  });
  const runs = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(runs.length, 1);
  const [agentRun] = runs;
  assert.ok(agentRun.args.includes("kind=agent"));
  assert.equal(agentRun.args[agentRun.args.indexOf("--parent") + 1], tabId);
  const boardAddress = fake.readState().terminals.find((entry: { name?: string }) => entry.name === "bots-board")?.address;
  assert.notEqual(boardAddress, tabId);
  const boardUrl = readBoardServerInfo(home)!.url;
  assert.ok(agentRun.args.some((arg: string) => arg === `BOTS_BOARD_URL=${boardUrl}`));
  await stopBoard({ home, env: fakeEnv });
});

test("plain terminals without herdr.tab keep the board mount and resolve reports herdr plans read-only", async t => {
  const { home, fake } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());

  const started = await startBoardBackground({ home, env: fakeEnv });
  assert.ok(started.hcTerminal);
  const plainNoTerminal = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: fakeEnv });
  assert.equal(plainNoTerminal.board.mount, "board");
  assert.equal(plainNoTerminal.board.parent, started.hcTerminal);
  assert.equal(plainNoTerminal.board.attach, true);
  assertMountPreview(plainNoTerminal.board);

  fake.update(state => {
    state.terminals.push({
      address: "t-plain1", name: "plain", cwd: home, state: "live", status: null, labels: { kind: "user" },
    });
  });
  const plainTerm = await buildLaunchPlan("echoer", {
    homeOpts: home, cwd: home, bg: false, env: { ...fakeEnv, HC_TERMINAL_ID: "t-plain1" },
  });
  assert.equal(plainTerm.board.mount, "board");
  assert.equal(plainTerm.board.parent, started.hcTerminal);
  assert.equal(plainTerm.board.attach, true);
  assertMountPreview(plainTerm.board);

  const tabId = addHerdrTab(fake, home);
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };
  const before = fake.readState().terminals;
  fake.clearLogs();
  const res = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home, "--json"], home, tabEnv);
  assert.equal(res.status, 0, res.stderr);
  const plan = JSON.parse(res.stdout);
  assert.equal(plan.board.enabled, true);
  assert.equal(plan.board.action, "reuse");
  assert.equal(plan.board.mount, "agent");
  assert.equal(plan.board.parent, tabId);
  assert.equal(plan.board.attach, false);
  assert.equal(plan.board.attachCommand, null);
  assertMountPreview(plan.board);
  assert.equal(plan.hcCommand, null);
  assert.deepEqual(fake.readState().terminals, before);
  assert.equal(fake.logs().some(entry => entry.cmd === "run"), false);
  assert.equal(readBoardServerInfo(home)?.pid, started.pid);

  const text = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home], home, tabEnv);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /parent=t-tab1 \(preserved\)/);
  assert.match(text.stdout, /attach=off/);
  assert.match(text.stdout, /mount=agent/);
  assert.doesNotMatch(text.stdout, /board-parent=|link=/);

  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "leader", roles: { leader: { bot: "echoer", spawn: [] } },
  }));
  const teamRes = await cliRun(["team", "resolve", "crew", "--home", home, "--cwd", home, "--json"], home, tabEnv);
  assert.equal(teamRes.status, 0, teamRes.stderr);
  const teamPlan = JSON.parse(teamRes.stdout);
  assert.equal(teamPlan.board.mount, "agent");
  assert.equal(teamPlan.board.parent, tabId);
  assert.equal(teamPlan.board.attach, false);
  assertMountPreview(teamPlan.board);

  const teamText = await cliRun(["team", "resolve", "crew", "--all", "--home", home, "--cwd", home, "--board"], home, fakeEnv);
  assert.equal(teamText.status, 0, teamText.stderr);
  assert.match(teamText.stdout, /attach=hc attach --history 200 <id>/);
  assert.match(teamText.stdout, /mount=board/);
  assert.doesNotMatch(teamText.stdout, /board-parent=|link=/);
  await stopBoard({ home, env: fakeEnv });
});

test("foreground bots board reports hcTerminal and SIGHUP cleans up and restores labels", async t => {
  const { home, fake } = fixture(t);
  fake.update(state => {
    state.terminals.push({
      address: "t-fgterm", name: "foreground-terminal", cwd: home, state: "live", status: null,
      labels: { kind: "user", owner: "t-user", keep: "yes" },
    });
  });
  const env = { ...fake.env(cleanEnv(process.env)), HC_TERMINAL_ID: "t-fgterm" };
  const child = spawn(process.execPath, [BIN, "board", "start", "--home", home, "--port", "0", "--json"], {
    cwd: home, env, stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk; });
  child.stderr.on("data", chunk => { stderr += chunk; });
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null) {
      try { child.kill("SIGKILL"); } catch { /* already gone */ }
    }
  });
  const report = await new Promise<{ running: boolean; hcTerminal: string | null; pid: number }>((resolvePromise, reject) => {
    const deadline = setTimeout(() => reject(new Error(`board did not start: ${stdout}${stderr}`)), 15000);
    const check = () => {
      const trimmed = stdout.trim();
      if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return;
      try {
        const parsed = JSON.parse(trimmed);
        clearTimeout(deadline);
        resolvePromise(parsed);
      } catch { /* wait for complete JSON */ }
    };
    child.stdout.on("data", check);
    child.on("close", status => {
      clearTimeout(deadline);
      reject(new Error(`board exited early (${status}): ${stdout}${stderr}`));
    });
  });
  assert.equal(report.running, true);
  assert.equal(report.hcTerminal, "t-fgterm", stdout);
  assert.equal(report.pid, child.pid);

  const labeled = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-fgterm");
  assert.equal(labeled.labels.kind, "user", "foreground board must keep the interactive terminal non-board");
  assert.equal(labeled.labels.owner, "t-user");
  assert.equal(labeled.labels.keep, "yes");
  assert.equal(labeled.labels.board_home, home);
  assert.equal(labeled.labels.board_mode, "foreground");
  const serverFile = join(home, ".herdr-bots", "runtime", "board", "server.json");
  const lockFile = join(home, ".herdr-bots", "runtime", "board", "start.lock");
  assert.equal(existsSync(serverFile), true);

  child.kill("SIGHUP");
  const closed = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolvePromise, reject) => {
    const deadline = setTimeout(() => reject(new Error(`board did not exit on SIGHUP: ${stdout}${stderr}`)), 10000);
    child.on("close", (code, signal) => { clearTimeout(deadline); resolvePromise({ code, signal }); });
  });
  assert.equal(closed.code, 0, `expected graceful exit, got ${JSON.stringify(closed)} ${stderr}`);
  assert.equal(existsSync(serverFile), false, "server.json must be removed");
  assert.equal(existsSync(lockFile), false, "start.lock must be removed");
  const restored = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-fgterm");
  assert.equal(restored.labels.kind, "user");
  assert.equal(restored.labels.owner, "t-user");
  assert.equal(restored.labels.keep, "yes");
  assert.equal(restored.labels.board_home, undefined);
  assert.equal(restored.labels.board_port, undefined);
  assert.equal(restored.labels.board_host, undefined);
  assert.equal(restored.labels.board_mode, undefined);
});
