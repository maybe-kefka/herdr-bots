import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import test, { type TestContext } from "node:test";
import {
  buildLaunchPlan, executeLaunchPlan, initBot, isTopLevelLaunch, setupHome,
} from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { readBoardServerInfo } from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { startBoardBackground, stopBoard } from "../dist/board/lifecycle/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function fixture(t: TestContext, names: string[] = ["home"]) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-default-"));
  const homes = names.map(name => join(root, name));
  for (const home of homes) setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  t.after(() => {
    for (const home of homes) {
      const server = readBoardServerInfo(home);
      if (server) {
        try { process.kill(server.pid, "SIGKILL"); } catch { /* already gone */ }
      }
    }
    rmSync(root, { recursive: true, force: true });
  });
  return { root, homes, fake };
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

function fakePatch(fakeEnv: NodeJS.ProcessEnv): Record<string, string | undefined> {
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

function captureStdout<T>(fn: () => T): { result: T; output: string } {
  const original = process.stdout.write.bind(process.stdout);
  let output = "";
  process.stdout.write = ((chunk: unknown, ...rest: unknown[]) => {
    output += String(chunk);
    if (rest.length && typeof rest.at(-1) === "function") (rest.at(-1) as () => void)();
    return true;
  }) as typeof process.stdout.write;
  try {
    return { result: fn(), output };
  } finally {
    process.stdout.write = original;
  }
}

test("top-level launch mounts under an explicitly started bots-board and --no-board disables it", async t => {
  const { root, homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  const started = await startBoardBackground({ home, env: fakeEnv });
  assert.ok(started.hcTerminal);
  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: true, env: fakeEnv });
  assert.equal(plan.topLevel, true);
  assert.equal(plan.board.enabled, true);
  assert.equal(plan.board.reason, "default");
  assert.equal(plan.board.mount, "board");
  assert.equal(plan.board.parent, started.hcTerminal);
  assert.equal(plan.boardMount, true);
  const isolatedPort = Number(fakeEnv.BOTS_BOARD_PORT);
  assert.notEqual(isolatedPort, 4317);
  assert.equal(plan.board.port, isolatedPort);
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, `http://127.0.0.1:${isolatedPort}`);

  await withProcessEnv(fakePatch(fakeEnv), async () => {
    const code = executeLaunchPlan(plan);
    assert.equal(code, 0);
  });
  const state = fake.readState();
  const boardTerminal = state.terminals.find((entry: { name?: string }) => entry.name === "bots-board");
  assert.ok(boardTerminal, "explicit board remains live");
  const agentTerminal = state.terminals.find((entry: { name?: string }) => entry.name === "bot-echoer" || entry.labels?.bot === "echoer" || entry.labels?.kind === "agent");
  assert.ok(agentTerminal, "agent launch should create an hc terminal");
  assert.equal(plan.board.action, "reuse");
  assert.equal(plan.board.hcTerminal, boardTerminal.address);
  assert.equal(plan.board.mount, "board");
  assert.equal(plan.board.parent, boardTerminal.address);
  const runLogs = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(runLogs.length, 2, "one explicit Board and one agent");
  const boardRun = runLogs.find(entry => entry.args.includes("bots-board"));
  assert.ok(boardRun);
  assert.ok(boardRun.args.includes("--no-parent"));
  assert.ok(boardRun.args.includes("--outlive-parent"));
  assert.ok(boardRun.args.includes("--no-notify"));
  const agentRun = runLogs.find(entry => entry !== boardRun && entry.args.includes("kind=agent"));
  assert.ok(agentRun, JSON.stringify(runLogs));
  assert.ok(agentRun.args.includes("--parent"));
  assert.equal(agentRun.args[agentRun.args.indexOf("--parent") + 1], boardTerminal.address);
  assert.ok(agentRun.args.includes("--outlive-parent"));
  assert.ok(agentRun.args.includes("--no-notify"));
  const boardUrl = readBoardServerInfo(home)!.url;
  assert.ok(agentRun.args.some((arg: string) => arg === `BOTS_BOARD_URL=${boardUrl}`));

  // Stopping the board leaves the live agent terminal intact.
  const stopped = await stopBoard({ home, env: fakeEnv });
  assert.equal(stopped.stopped, true);
  const afterStop = fake.readState();
  const agentAfterStop = afterStop.terminals.find((entry: { address: string }) => entry.address === agentTerminal.address);
  assert.equal(agentAfterStop.state, "live");
  assert.equal(fake.logs().filter(entry => entry.cmd === "kill" && entry.id === agentTerminal.address).length, 0);

  // Restarting the board keeps showing the existing live bot (old parent link is not used as a filter).
  fake.update(next => {
    const entry = next.terminals.find((terminal: { address: string }) => terminal.address === agentTerminal.address);
    entry.parent = boardTerminal.address;
  });
  mkdirSync(join(home, ".herdr-bots", "runtime", "board", "items"), { recursive: true });
  const restarted = await startBoardBackground({ home, env: fakeEnv });
  assert.equal(restarted.running, true);
  const newInfo = readBoardServerInfo(home)!;
  const response = await fetch(`${newInfo.url}/api/terminals?scope=all`, {
    headers: { Authorization: `Bearer ${newInfo.token}` },
  });
  assert.equal(response.status, 200);
  const snapshot = await response.json() as { terminals: Array<{ address: string; parent: string | null; workspace: string | null; workspaceMatch: boolean; kind: string | null }> };
  const oldBot = snapshot.terminals.find(terminal => terminal.address === agentTerminal.address);
  assert.ok(oldBot, "restarted board must still list the old live bot");
  assert.equal(oldBot.parent, boardTerminal.address);
  assert.equal(oldBot.workspace, home);
  assert.equal(oldBot.workspaceMatch, true);
  await stopBoard({ home, env: fakeEnv });

  // --no-board disables the default even with hc available and starts no board terminal.
  fake.clearLogs();
  const disabled = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: true, board: false, name: "noboard-agent", env: fakeEnv });
  assert.equal(disabled.board.enabled, false);
  assert.equal(disabled.board.action, "disabled");
  assert.equal(disabled.board.reason, "--no-board");
  assert.equal(disabled.board.mount, null);
  assert.equal(disabled.childEnvVars.BOTS_BOARD_URL, undefined);
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    assert.equal(executeLaunchPlan(disabled), 0);
  });
  const disabledRuns = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(disabledRuns.length, 1);
  assert.equal(disabledRuns.some(entry => entry.args.includes("bots-board")), false);
  assert.equal(disabledRuns[0].args.includes("--parent"), false);
  assert.equal(disabledRuns[0].args.includes("--outlive-parent"), false);
  assert.equal(disabledRuns[0].args.includes("--no-notify"), false);
  assert.equal(existsSync(join(root, "unused")), false);
});

test("config board=false disables defaults, board=true enables discovery, and CLI flags take precedence", async t => {
  const { homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  const config = join(home, ".herdr-bots", "config.local.jsonc");
  const env = fake.env(cleanEnv());
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "echo" }, board: false } }));
  writeAdapter(home, "echo", "process.exit(0)");
  let plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, env });
  assert.equal(plan.board.enabled, false);
  assert.equal(plan.board.reason, "config");
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);
  plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, env, board: true });
  assert.equal(plan.board.enabled, true);
  assert.equal(plan.board.reason, "--board");

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "echo" }, board: true } }));
  plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, env, board: false });
  assert.equal(plan.board.enabled, false);
  assert.equal(plan.board.reason, "--no-board");

  // Port discovery remains available even without hc.
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "echo" } } }));
  const noHc = cleanEnv(process.env, dirname(process.execPath));
  plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, env: noHc });
  assert.equal(plan.board.enabled, true);
  assert.equal(plan.board.action, "offline");
  assert.equal(plan.board.mount, null);
  assert.equal(plan.board.attach, false);
  const res = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home, "--json"], home, noHc);
  assert.equal(res.status, 0, res.stderr);
  const resolved = JSON.parse(res.stdout);
  assert.equal(resolved.board.enabled, true);
  assert.equal(resolved.board.action, "offline");
});

test("child agent derivation never steals parent or notifications and keeps owner", async t => {
  const { root, homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home, spawn: true });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");

  // Detected via BOTS_CURRENT_* without any hc terminal.
  assert.equal(isTopLevelLaunch(cleanEnv()), true);
  assert.equal(isTopLevelLaunch({ ...cleanEnv(), BOTS_CURRENT_BOT: "console" }), false);
  assert.equal(isTopLevelLaunch({ ...cleanEnv(), BOTS_CURRENT_TEAM: "iteration" }), false);
  assert.equal(isTopLevelLaunch({ ...cleanEnv(), BOTS_CURRENT_ROLE: "developer" }), false);

  // Detected via an hc terminal labeled kind=agent even without BOTS_CURRENT_*.
  fake.update(state => {
    state.terminals.push({
      address: "t-agent", name: "agent-parent", cwd: home, state: "live", status: null,
      labels: { kind: "agent", owner: "t-user" },
    });
  });
  const fakeEnv = fake.env(cleanEnv());
  assert.equal(isTopLevelLaunch({ ...fakeEnv, HC_TERMINAL_ID: "t-agent" }), false);
  assert.equal(isTopLevelLaunch({ ...fakeEnv, HC_TERMINAL_ID: "t-unknown" }), true);

  const childEnv = { ...fakeEnv, HC_TERMINAL_ID: "t-agent" };
  await startBoardBackground({ home, env: fakeEnv });
  const childPlan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: true, env: childEnv });
  assert.equal(childPlan.topLevel, false);
  assert.equal(childPlan.board.enabled, true);
  assert.equal(childPlan.board.mount, "agent");
  assert.equal(childPlan.board.parent, "t-agent");
  assert.equal(childPlan.boardMount, false);
  assert.equal(childPlan.owner, "t-agent");
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    assert.equal(executeLaunchPlan(childPlan), 0);
  });
  const runLogs = fake.logs().filter(entry => entry.cmd === "run");
  const boardRun = runLogs.find(entry => entry.args.includes("bots-board"));
  assert.ok(boardRun);
  const childRun = runLogs.find(entry => entry !== boardRun && entry.args.includes("kind=agent"));
  assert.ok(childRun, JSON.stringify(runLogs));
  assert.equal(childRun.args.includes("--parent"), false, "child must keep its original parent");
  assert.equal(childRun.args.includes("--outlive-parent"), false);
  assert.equal(childRun.args.includes("--no-notify"), false);
  assert.ok(childRun.args.includes("owner=t-agent"));
  assert.equal(childRun.args.filter((arg: string) => arg.startsWith("owner=")).length, 1);

  // Team role spawned from inside a Bot/Team session is also a child derivation.
  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "lead", roles: { lead: { bot: "echoer", spawn: ["member"] }, member: { bot: "echoer", spawn: [] } },
  }));
  const teamTop = await buildLaunchPlan("", { homeOpts: home, team: "crew", cwd: home, bg: true, env: fakeEnv });
  assert.equal(teamTop.topLevel, true);
  assert.equal(teamTop.board.mount, "board");
  const teamChild = await buildLaunchPlan("", { homeOpts: home, role: "member", cwd: home, bg: true, env: { ...fakeEnv, HERDR_BOTS_HOME: home, BOTS_CURRENT_TEAM: "crew", BOTS_CURRENT_ROLE: "lead", BOTS_TEAM_RUN_ID: "22222222-2222-2222-2222-222222222222", BOTS_TEAM_SPAWN: "member" } });
  assert.equal(teamChild.topLevel, false);
  assert.equal(teamChild.board.action, "reuse");
  assert.equal(teamChild.board.mount, null);
  assert.equal(teamChild.board.parent, null);
  await stopBoard({ home, env: fakeEnv });
});

test("foreground TTY launch runs via hc run --bg and hc attach --history 200, returning detach hint", async t => {
  const { homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    await startBoardBackground({ home, env: fakeEnv });
    const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: fakeEnv });
    assert.equal(plan.board.attach, true);
    assert.equal(plan.board.attachCommand, "hc attach --history 200 <id>");
    const { result: code, output } = captureStdout(() => executeLaunchPlan(plan, false, { isTTY: true }));
    assert.equal(code, 0);
    const state = fake.readState();
    const boardTerminal = state.terminals.find((entry: { name?: string }) => entry.name === "bots-board");
    assert.ok(boardTerminal);
    const agentTerminal = state.terminals.find((entry: { labels?: { kind?: string } }) => entry.labels?.kind === "agent");
    assert.ok(agentTerminal);
    assert.ok(output.includes(agentTerminal.address), `detach hint must include terminal id: ${output}`);
    assert.ok(output.includes(`hc attach ${agentTerminal.address}`), `detach hint must include reattach command: ${output}`);

    const runLogs = fake.logs().filter(entry => entry.cmd === "run");
    const boardRun = runLogs.find(entry => entry.args.includes("bots-board"));
    assert.ok(boardRun);
    const agentRun = runLogs.find(entry => entry !== boardRun && entry.args.includes("kind=agent"));
    assert.ok(agentRun);
    assert.ok(agentRun.args.includes("--json"));
    assert.equal(agentRun.args[agentRun.args.indexOf("--name") + 1], plan.terminalName);
    assert.equal(agentRun.args[agentRun.args.indexOf("--parent") + 1], boardTerminal.address);
    assert.ok(agentRun.args.includes("--outlive-parent"));
    assert.ok(agentRun.args.includes("--no-notify"));
    const attachLog = fake.logs().find(entry => entry.cmd === "attach");
    assert.ok(attachLog, "TTY foreground launch must attach the hc terminal");
    assert.ok(attachLog.args.includes("--history"));
    assert.equal(attachLog.args[attachLog.args.indexOf("--history") + 1], "200");
    assert.ok(attachLog.args.includes(agentTerminal.address));
    await stopBoard({ home, env: fakeEnv });
  });
});

test("foreground TTY fast crash prints real hc read output and returns its exit code", async t => {
  const { homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    const started = await startBoardBackground({ home, env: fakeEnv });
    assert.equal(started.running, true);
    const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: fakeEnv });
    const code = await withProcessEnv({
      FAKE_HC_RUN_FAKE_EXIT: "7",
      FAKE_HC_RUN_FAKE_OUTPUT: "boom line from crashed cli",
    }, () => {
      const captured = captureStdout(() => executeLaunchPlan(plan, false, { isTTY: true }));
      assert.ok(captured.output.includes("boom line from crashed cli"), captured.output);
      return captured.result;
    });
    assert.equal(code, 7);
    const agentAttaches = fake.logs().filter(entry => entry.cmd === "attach");
    assert.equal(agentAttaches.length, 0, "finished terminal must not be attached");
    await stopBoard({ home, env: fakeEnv });
  });
});

test("non-TTY foreground launch falls back to direct spawn with BOTS_BOARD_URL and no attach", async t => {
  const { root, homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "mark" } },
  }));
  const marker = join(root, "marker.txt");
  writeAdapter(home, "mark", `process.getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(marker)}, process.env.BOTS_BOARD_URL || "missing")`);
  const fakeEnv = fake.env(cleanEnv());
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    await startBoardBackground({ home, env: fakeEnv });
    const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: fakeEnv });
    const code = executeLaunchPlan(plan, false, { isTTY: false });
    assert.equal(code, 0);
    const info = readBoardServerInfo(home);
    assert.ok(info);
    assert.equal(readFileSync(marker, "utf8"), info.url);
    const runLogs = fake.logs().filter(entry => entry.cmd === "run");
    assert.equal(runLogs.length, 1, "only the board itself is launched through hc");
    assert.ok(runLogs[0].args.includes("bots-board"));
    assert.equal(fake.logs().filter(entry => entry.cmd === "attach").length, 0);
    await stopBoard({ home, env: fakeEnv });
  });
});

test("resolve is strictly read-only and reports offline, disabled and live attach plans", async t => {
  const { homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  const before = readFileSync(join(home, ".herdr-bots", ".gitignore"), "utf8");
  const res = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home, "--json"], home, fakeEnv);
  assert.equal(res.status, 0, res.stderr);
  const plan = JSON.parse(res.stdout);
  assert.equal(plan.board.enabled, true);
  assert.equal(plan.board.action, "offline");
  assert.equal(plan.board.reason, "default");
  assert.equal(plan.board.topLevel, true);
  assert.equal(plan.board.mount, null);
  assert.equal(plan.board.parent, null);
  assert.equal(plan.board.attach, false);
  assert.equal(plan.board.attachCommand, null);
  assert.equal(plan.hcCommand, null, "foreground resolve has no background hc run plan");
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board")), false);
  assert.equal(readFileSync(join(home, ".herdr-bots", ".gitignore"), "utf8"), before);

  const text = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home], home, fakeEnv);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /board:\s+offline/);

  const disabled = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home, "--no-board", "--json"], home, fakeEnv);
  assert.equal(disabled.status, 0, disabled.stderr);
  const disabledPlan = JSON.parse(disabled.stdout);
  assert.equal(disabledPlan.board.enabled, false);
  assert.equal(disabledPlan.board.reason, "--no-board");
  assert.equal(disabledPlan.board.attach, false);
  assert.equal(disabledPlan.board.attachCommand, null);
  assert.equal(disabledPlan.board.parent, null);
  assert.equal(disabledPlan.childEnvVars.BOTS_BOARD_URL, undefined);
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board")), false);
  assert.equal(fake.readState().terminals.length, 0);

  // Reuse plan exposes the actual board terminal id as parent without mutating state.
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    const started = await startBoardBackground({ home, env: fakeEnv });
    assert.equal(started.running, true);
  });
  const boardTerminal = fake.readState().terminals.find((entry: { name?: string }) => entry.name === "bots-board");
  const beforeReuse = readFileSync(join(home, ".herdr-bots", "runtime", "board", "server.json"), "utf8");
  const reuse = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home, "--json"], home, fakeEnv);
  assert.equal(reuse.status, 0, reuse.stderr);
  const reusePlan = JSON.parse(reuse.stdout);
  assert.equal(reusePlan.board.action, "reuse");
  assert.equal(reusePlan.board.running, true);
  assert.equal(reusePlan.board.hcTerminal, boardTerminal.address);
  assert.equal(reusePlan.board.parent, boardTerminal.address);
  assert.equal(reusePlan.board.attach, true);
  assert.equal(reusePlan.board.attachCommand, "hc attach --history 200 <id>");
  assert.equal(readFileSync(join(home, ".herdr-bots", "runtime", "board", "server.json"), "utf8"), beforeReuse);
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    await stopBoard({ home, env: fakeEnv });
  });
});

test("foreground TTY prints post-attach crash output and distinguishes attach failure from detach", async t => {
  const { homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    const started = await startBoardBackground({ home, env: fakeEnv });
    assert.equal(started.running, true);
    const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: fakeEnv });

    const crashed = await withProcessEnv({
      FAKE_HC_ATTACH_FINISH: "1",
      FAKE_HC_ATTACH_FINISH_EXIT: "9",
      FAKE_HC_ATTACH_FINISH_OUTPUT: "crash output after live precheck",
      FAKE_HC_ATTACH_EXIT_CODE: "1",
    }, () => {
      const captured = captureStdout(() => executeLaunchPlan(plan, false, { isTTY: true }));
      assert.ok(captured.output.includes("crash output after live precheck"), captured.output);
      return captured;
    });
    assert.equal(crashed.result, 9);
    const attachLogs = fake.logs().filter(entry => entry.cmd === "attach");
    assert.equal(attachLogs.length, 1);

    const failedAttach = await withProcessEnv({
      FAKE_HC_ATTACH_EXIT_CODE: "4",
    }, () => captureStdout(() => executeLaunchPlan(plan, false, { isTTY: true })));
    assert.equal(failedAttach.result, 4);
    assert.equal(failedAttach.output.includes("Detached from"), false);
    assert.equal(failedAttach.output.includes("Reattach with"), false);
    await stopBoard({ home, env: fakeEnv });
  });
});

test("foreground TTY uses normalized long hc names and rejects invalid explicit names", async t => {
  const { homes, fake } = fixture(t);
  const [home] = homes;
  const longBot = "x".repeat(32);
  initBot(longBot, { homeOpts: home, callerCwd: home });
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  await assert.rejects(
    buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, name: "t7", env: fakeEnv }),
    /Invalid hc --name/,
  );
  await withProcessEnv(fakePatch(fakeEnv), async () => {
    await startBoardBackground({ home, env: fakeEnv });
    const plan = await buildLaunchPlan(longBot, { homeOpts: home, cwd: home, bg: false, env: fakeEnv });
    assert.match(plan.terminalName, /^bot-x{19}-[0-9a-f]{8}$/);
    assert.equal(plan.terminalName.length, 32);
    assert.equal(executeLaunchPlan(plan, false, { isTTY: true }), 0);
    const agent = fake.readState().terminals.find((entry: { labels?: { kind?: string } }) => entry.labels?.kind === "agent");
    assert.ok(agent);
    assert.equal(agent.name, plan.terminalName);
    assert.equal(/^[a-z0-9][a-z0-9._-]{0,31}$/.test(agent.name), true);
    await stopBoard({ home, env: fakeEnv });
  });
});

test("isolated BOTS_BOARD_PORT overrides a configured default with a live foreign board", async t => {
  const { root, homes, fake } = fixture(t);
  const [home] = homes;
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeAdapter(home, "echo", "process.exit(0)");
  const fakeEnv = fake.env(cleanEnv());
  const isolatedPort = Number(fakeEnv.BOTS_BOARD_PORT);
  assert.notEqual(isolatedPort, 4317);
  const foreignHome = join(root, "foreign-home");
  const foreign = createBoardServer({ home: foreignHome, host: "127.0.0.1", port: 0, hcEnabled: false, env: fakeEnv });
  const foreignInfo = await foreign.start();
  try {
    assert.notEqual(foreignInfo.port, isolatedPort);
    writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
      defaults: { launch: { cli: "echo" } }, board: { port: foreignInfo.port },
    }));
    const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: true, env: fakeEnv });
    assert.equal(plan.board.action, "offline");
    assert.equal(plan.board.port, isolatedPort);
    assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);
    await withProcessEnv(fakePatch(fakeEnv), async () => {
      assert.equal(executeLaunchPlan(plan), 0);
    });
    assert.equal(readBoardServerInfo(home), null);
    const launches = fake.logs().filter(entry => entry.cmd === "run");
    assert.equal(launches.length, 1);
    assert.ok(launches[0].args.includes("kind=agent"));
    assert.ok(!launches[0].args.some(arg => arg.startsWith("BOTS_BOARD_URL=")));
    const response = await fetch(`${foreignInfo.url}/api/workspaces`, {
      headers: { Authorization: `Bearer ${foreignInfo.token}` },
    });
    assert.equal(response.status, 200);
    const data = await response.json() as { workspaces: string[] };
    assert.equal(data.workspaces.includes(home), false, "isolated tests must not register into the foreign board");
  } finally {
    await foreign.stop();
  }
});

test("board aggregation includes registered workspaces and child terminals with old parent ids", async t => {
  const { root, homes, fake } = fixture(t, ["homeA", "homeB"]);
  const [homeA, homeB] = homes;
  const second = join(root, "second");
  mkdirSync(second);
  const fakeEnv = fake.env(cleanEnv());
  fake.update(state => {
    state.terminals.push(
      { address: "t-old", name: "old-bot", agent: "pi", cwd: homeA, state: "live", status: { app: "pi", state: "done" }, parent: "t-old-board", labels: { kind: "agent", bot: "worker" } },
      { address: "t-child", name: "child-bot", agent: "pi", cwd: homeA, state: "live", status: { app: "pi", state: "done" }, parent: "t-old", labels: { kind: "agent", bot: "reviewer" } },
      { address: "t-board", name: "bots-board", agent: "node", cwd: homeA, state: "live", status: null, labels: { kind: "board", board_home: homeA } },
      { address: "t-ext", name: "external", agent: "pi", cwd: second, state: "live", status: null, labels: {} },
    );
  });
  const controller = createBoardServer({ home: homeA, host: "127.0.0.1", port: 0, hcEnabled: true, env: fakeEnv });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const get = async (path: string) => {
    const response = await fetch(`${info.url}${path}`, { headers: { Authorization: `Bearer ${info.token}` } });
    assert.equal(response.status, 200);
    return response.json() as Promise<{ terminals: Array<{ address: string; workspace: string | null; workspaceMatch: boolean; parent: string | null; kind: string | null }>; total: number }>;
  };
  let data = await get("/api/terminals?scope=all");
  const oldBot = data.terminals.find(entry => entry.address === "t-old");
  const childBot = data.terminals.find(entry => entry.address === "t-child");
  const external = data.terminals.find(entry => entry.address === "t-ext");
  assert.ok(oldBot);
  assert.ok(childBot);
  assert.ok(external);
  assert.equal(oldBot.parent, "t-old-board");
  assert.equal(childBot.parent, "t-old");
  assert.equal(oldBot.kind, "agent");
  assert.equal(oldBot.workspace, homeA);
  assert.equal(oldBot.workspaceMatch, true);
  assert.equal(external.workspace, null);
  assert.equal(external.workspaceMatch, false);
  assert.equal(data.terminals.some(entry => entry.address === "t-board"), false);

  // Terminals in another registered workspace become visible to current scope and filterable by workspace.
  const register = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: homeB }),
  });
  assert.equal(register.status, 200);
  fake.update(state => {
    state.terminals.push({
      address: "t-b", name: "other-ws", agent: "pi", cwd: homeB, state: "live", status: null, labels: { kind: "agent" },
    });
  });
  controller.refreshTerminals("test");
  data = await get("/api/terminals?scope=all");
  const other = data.terminals.find(entry => entry.address === "t-b");
  assert.ok(other);
  assert.equal(other.workspace, homeB);
  assert.equal(other.workspaceMatch, true);

  // Stopping the board must not kill live agent terminals (only board cleanup).
  await controller.stop();
  assert.equal(fake.logs().filter(entry => entry.cmd === "kill").length, 0);
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-old").state, "live");
});
