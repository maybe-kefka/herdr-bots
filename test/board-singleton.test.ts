import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { readBoardServerInfo } from "@herdr-bots/board/store";
import { buildLaunchPlan, executeLaunchPlan, initBot, setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { foregroundLaunchArgs } from "./support/board-server.ts";
import { confirmedCollab } from "./support/collab.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function fixture(t: TestContext, names: string[] = ["home"]) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-singleton-"));
  const homes = names.map(name => join(root, name));
  for (const home of homes) setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  const cleanup: Array<() => void> = [() => rmSync(root, { recursive: true, force: true })];
  t.after(() => {
    for (const home of homes) {
      const server = readBoardServerInfo(home);
      if (server) {
        try { process.kill(server.pid, "SIGKILL"); } catch { /* already gone */ }
      }
    }
    for (const action of cleanup) action();
  });
  return { root, homes, fake, cleanup };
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

function cliRun(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return runNode([BIN, ...args], cwd, env);
}

function runNode(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function waitDead(pid: number, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (pidAlive(pid) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 80));
  }
}

test("one board instance is reused across workspaces through hc discovery and stop cleans it up", async t => {
  const { homes, fake } = fixture(t, ["homeA", "homeB"]);
  const [homeA, homeB] = homes;
  const env = fake.env(cleanEnv());
  fake.update(state => {
    state.terminals.push({ address: "t8999", name: "bots-board", state: "finished", labels: { kind: "board" } });
  });
  const lockDir = join(homeA, ".herdr-bots", "runtime", "board");
  mkdirSync(lockDir, { recursive: true });
  writeFileSync(join(lockDir, "start.lock"), JSON.stringify({ pid: 999999, startedAt: new Date().toISOString() }), { mode: 0o600 });

  const startA = await cliRun(["start", "--home", homeA, "--port", "0", "--bg", "--json"], homeA, env);
  assert.equal(startA.status, 0, startA.stderr);
  const reportA = JSON.parse(startA.stdout);
  assert.equal(reportA.running, true);
  assert.equal(reportA.started, true);
  assert.equal(reportA.hostHome, homeA);
  assert.match(reportA.hcTerminal ?? "", /^t\d+$/);
  const serverA = readBoardServerInfo(homeA);
  assert.ok(serverA);
  if (process.platform !== "win32") assert.equal(statSync(join(homeA, ".herdr-bots", "runtime", "board", "server.json")).mode & 0o777, 0o600);
  const boardPid = serverA!.pid;
  const runLogsAfterA = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(runLogsAfterA.length, 1);
  assert.ok(!JSON.stringify(runLogsAfterA).includes(serverA!.token), "token must not appear in hc run argv");
  assert.ok(runLogsAfterA[0].args.includes("--no-parent"));
  assert.ok(runLogsAfterA[0].args.includes("--no-notify"));
  assert.ok(runLogsAfterA[0].args.includes("--outlive-parent"));
  assert.ok(runLogsAfterA[0].args.includes("bots-board"));
  assert.equal(fake.readState().terminals.some((terminal: { address: string }) => terminal.address === "t8999"), false, "finished old board terminal is cleaned up");

  const startB = await cliRun(["start", "--home", homeB, "--port", "0", "--bg", "--json"], homeB, env);
  assert.equal(startB.status, 0, startB.stderr);
  const reportB = JSON.parse(startB.stdout);
  assert.equal(reportB.running, true);
  assert.equal(reportB.reused, true);
  assert.equal(reportB.hostHome, homeA);
  assert.equal(reportB.pid, serverA!.pid);
  assert.ok(reportB.workspaces.includes(homeA));
  assert.ok(reportB.workspaces.includes(homeB));
  assert.equal(fake.logs().filter(entry => entry.cmd === "run").length, 1, "second workspace must reuse the live board");
  assert.equal(readBoardServerInfo(homeB), null);

  const ask = await cliRun([
    "ask", "--home", homeB, "--title", "Cross workspace", "--scope", "cross",
    "--reply-to", "t-reply", "--field", "ok:boolean:OK:required", "--json",
  ], homeB, env);
  assert.equal(ask.status, 0, ask.stderr);
  const payload = JSON.parse(ask.stdout);
  assert.equal(payload.boardRunning, true);
  assert.equal(payload.url, `${serverA!.url}/?token=${encodeURIComponent(serverA!.token)}#item=${encodeURIComponent(payload.id)}`);
  assert.equal(existsSync(join(homeB, ".herdr-bots", "runtime", "board", "items", `${payload.id}.json`)), true);
  assert.equal(existsSync(join(homeA, ".herdr-bots", "runtime", "board", "items", `${payload.id}.json`)), false);
  const apiItems = await fetch(`${serverA!.url}/api/items`, {
    headers: { Authorization: `Bearer ${serverA!.token}` },
  }).then(response => response.json());
  assert.ok(apiItems.items.some((item: { id: string; home: string }) => item.id === payload.id && item.home === homeB));
  assert.ok(apiItems.workspaces.includes(homeB));

  const statusB = await cliRun(["status", "--home", homeB, "--json"], homeB, env);
  assert.equal(statusB.status, 0, statusB.stderr);
  const status = JSON.parse(statusB.stdout);
  assert.equal(status.running, true);
  assert.equal(status.hostHome, homeA);
  assert.equal(status.pid, serverA!.pid);
  assert.match(status.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.ok(status.openUrl.includes(`token=${encodeURIComponent(serverA!.token)}`));
  assert.ok(status.workspaces.includes(homeB));
  assert.equal(status.hcTerminal, reportA.hcTerminal);

  const stop = await cliRun(["stop", "--home", homeB, "--json"], homeB, env);
  assert.equal(stop.status, 0, stop.stderr);
  const stopped = JSON.parse(stop.stdout);
  assert.equal(stopped.stopped, true);
  assert.equal(stopped.hostHome, homeA);
  await waitDead(boardPid);
  assert.equal(pidAlive(boardPid), false);
  assert.equal(readBoardServerInfo(homeA), null);
  assert.equal(existsSync(join(homeA, ".herdr-bots", "runtime", "board", "server.json")), false);
  assert.equal(fake.readState().terminals.some((terminal: { name?: string }) => terminal.name === "bots-board"), false);

  const statusStopped = await cliRun(["status", "--home", homeA, "--json"], homeA, env);
  assert.equal(statusStopped.status, 0, statusStopped.stderr);
  assert.equal(JSON.parse(statusStopped.stdout).running, false);
});

test("concurrent background starts from two workspaces produce a single live board", async t => {
  const { homes, fake } = fixture(t, ["raceA", "raceB"]);
  const [homeA, homeB] = homes;
  const env = fake.env(cleanEnv());
  const [runA, runB] = await Promise.all([
    cliRun(["start", "--home", homeA, "--port", "0", "--bg", "--json"], homeA, env),
    cliRun(["start", "--home", homeB, "--port", "0", "--bg", "--json"], homeB, env),
  ]);
  assert.equal(runA.status, 0, runA.stderr);
  assert.equal(runB.status, 0, runB.stderr);
  const reportA = JSON.parse(runA.stdout);
  const reportB = JSON.parse(runB.stdout);
  assert.equal(reportA.running, true);
  assert.equal(reportB.running, true);
  assert.equal(reportA.hostHome, reportB.hostHome);
  const hostHome = reportA.hostHome as string;
  const server = readBoardServerInfo(hostHome);
  assert.ok(server);
  const liveBoardTerminals = fake.readState().terminals.filter(
    (terminal: { name?: string; state?: string }) => terminal.name === "bots-board" && terminal.state === "live",
  );
  assert.equal(liveBoardTerminals.length, 1);
  const otherHome = hostHome === homeA ? homeB : homeA;
  assert.equal(readBoardServerInfo(otherHome), null);
  const stop = await cliRun(["stop", "--home", otherHome, "--json"], otherHome, env);
  assert.equal(stop.status, 0, stop.stderr);
  await waitDead(server!.pid);
  assert.equal(pidAlive(server!.pid), false);
});

test("status reports stale server files and stop cleans stale server and lock files", async t => {
  const { homes, fake } = fixture(t, ["stale"]);
  const [home] = homes;
  const env = fake.env(cleanEnv());
  const boardDir = join(home, ".herdr-bots", "runtime", "board");
  mkdirSync(boardDir, { recursive: true });
  const serverFile = join(boardDir, "server.json");
  const lockFile = join(boardDir, "start.lock");
  writeFileSync(serverFile, JSON.stringify({
    token: "stale-token", pid: 999999, host: "127.0.0.1", port: 1, home,
    publicUrl: null, startedAt: new Date().toISOString(), url: "http://127.0.0.1:1",
  }), { mode: 0o600 });
  writeFileSync(lockFile, JSON.stringify({ pid: 999999, startedAt: new Date().toISOString() }), { mode: 0o600 });

  const status = await cliRun(["status", "--home", home, "--json"], home, env);
  assert.equal(status.status, 0, status.stderr);
  const reported = JSON.parse(status.stdout);
  assert.equal(reported.running, false);
  assert.equal(reported.staleServerFile, serverFile);
  assert.equal(existsSync(serverFile), true, "status must remain read-only");

  const stop = await cliRun(["stop", "--home", home, "--json"], home, env);
  assert.equal(stop.status, 0, stop.stderr);
  const stopped = JSON.parse(stop.stdout);
  assert.equal(stopped.stopped, false);
  assert.equal(stopped.cleaned, true);
  assert.equal(stopped.removedServerFile, serverFile);
  assert.equal(existsSync(serverFile), false);
  assert.equal(existsSync(lockFile), false);
});

test("Board foreground agent reuses the unique board and passes BOTS_BOARD_URL without the token", async t => {
  const { homes, fake } = fixture(t, ["runHome"]);
  const [home] = homes;
  const env = fake.env(cleanEnv());
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  const adaptersDir = join(home, ".herdr-bots", "adapters");
  mkdirSync(adaptersDir, { recursive: true });
  writeFileSync(join(adaptersDir, "echo.mjs"), `export default {
    name: "echo",
    binary: process.execPath,
    capabilities: [],
    build: ({ context }) => ({
      args: ["-e", "console.log(JSON.stringify({ boardUrl: process.env.BOTS_BOARD_URL || null }))", context.promptFiles[0].path],
    }),
  };`);

  const offline = await runNode(foregroundLaunchArgs("echoer"), home, env);
  assert.equal(offline.status, 0, offline.stderr);
  assert.deepEqual(JSON.parse(offline.stdout), { boardUrl: null });
  assert.equal(readBoardServerInfo(home), null);
  assert.ok(fake.logs().every(entry => entry.cmd !== "run"));

  const started = await cliRun(["start", "--bg", "--port", "0", "--home", home, "--json"], home, env);
  assert.equal(started.status, 0, started.stderr);
  const first = await runNode(foregroundLaunchArgs("echoer"), home, env);
  assert.equal(first.status, 0, first.stderr);
  const firstOutput = JSON.parse(first.stdout.trim().split(/\r?\n/).at(-1)!);
  const server = readBoardServerInfo(home);
  assert.ok(server);
  assert.equal(firstOutput.boardUrl, server!.url);
  assert.equal(server!.url, `http://127.0.0.1:${server!.port}`);
  assert.ok(!first.stdout.includes(server!.token), "launched child must not receive the board token");
  assert.equal(fake.logs().filter(entry => entry.cmd === "run").length, 1);

  const second = await runNode(foregroundLaunchArgs("echoer"), home, env);
  assert.equal(second.status, 0, second.stderr);
  const secondOutput = JSON.parse(second.stdout.trim().split(/\r?\n/).at(-1)!);
  assert.equal(secondOutput.boardUrl, server!.url);
  assert.equal(fake.logs().filter(entry => entry.cmd === "run").length, 1, "The runner must reuse the live instance");

  const stop = await cliRun(["stop", "--home", home, "--json"], home, env);
  assert.equal(stop.status, 0, stop.stderr);
  await waitDead(server!.pid);
});

test("foreground board keeps host identity, stays discoverable and cleans temporary labels on stop", async t => {
  const { homes, fake } = fixture(t, ["fgA", "fgB"]);
  const [homeA, homeB] = homes;
  fake.update(state => {
    state.terminals.push({
      address: "t-fg", name: "fg-shell", agent: "bash", cwd: homeA, state: "live", status: null,
      labels: { kind: "agent", owner: "t-user", keep: "yes" },
    });
    state.terminals.push({
      address: "t-fg-child", name: "fg-child", agent: "pi", cwd: homeA, state: "live", status: null,
      labels: { kind: "agent", owner: "t-fg", scope: "s-fg-child" },
    });
  });
  const env = fake.env(cleanEnv());
  env.HC_TERMINAL_ID = "t-fg";
  const child = spawn(process.execPath, [BIN, "start", "--home", homeA, "--port", "0", "--json"], {
    cwd: homeA, env, stdio: ["ignore", "pipe", "pipe"],
  });
  let childStderr = "";
  child.stderr.on("data", chunk => { childStderr += chunk; });
  t.after(() => { if (child.exitCode === null) child.kill("SIGKILL"); });

  let info = readBoardServerInfo(homeA);
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-fg");
    if (info && terminal?.labels?.board_mode === "foreground" && terminal.labels.board_home === homeA) break;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 80));
    info = readBoardServerInfo(homeA);
  }
  assert.ok(info, `foreground board failed to start: ${childStderr}`);
  const labeled = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-fg");
  assert.equal(labeled.labels.kind, "agent", "foreground board must keep the host terminal non-board identity");
  assert.equal(labeled.labels.owner, "t-user");
  assert.equal(labeled.labels.keep, "yes");
  assert.equal(labeled.labels.board_home, homeA);
  assert.equal(labeled.labels.board_port, String(info!.port));
  assert.equal(labeled.labels.board_mode, "foreground");

  const bots = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
  const childReply = await runNode([bots, "reply", "--result", "child done", "--json"], homeA, { ...env, HC_TERMINAL_ID: "t-fg-child" });
  assert.equal(confirmedCollab(homeA, childReply).receipt.to, "t-fg");
  assert.ok(fake.logs().some(entry => entry.cmd === "send-delivered" && entry.target === "t-fg"
    && String(entry.text).includes("[RESULT] scope=s-fg-child | child done")));

  fake.update(state => {
    const host = state.terminals.find((entry: { address: string }) => entry.address === "t-fg");
    host.labels.later = "kept";
  });

  const statusB = await cliRun(["status", "--home", homeB, "--json"], homeB, env);
  assert.equal(statusB.status, 0, statusB.stderr);
  const status = JSON.parse(statusB.stdout);
  assert.equal(status.running, true);
  assert.equal(status.hostHome, homeA);
  assert.equal(status.hcTerminal, "t-fg");
  assert.equal(status.url, info!.url);

  const foregroundReuse = await cliRun(["start", "--home", homeB, "--port", "0", "--json"], homeB, env);
  assert.equal(foregroundReuse.status, 0, foregroundReuse.stderr);
  const reuseReport = JSON.parse(foregroundReuse.stdout);
  assert.equal(reuseReport.running, true);
  assert.equal(reuseReport.reused, true);
  assert.equal(reuseReport.hostHome, homeA);
  assert.equal(readBoardServerInfo(homeB), null);

  const backgroundReuse = await cliRun(["--bg", "--home", homeB, "--port", "0", "--json"], homeB, env);
  assert.equal(backgroundReuse.status, 0, backgroundReuse.stderr);
  assert.equal(JSON.parse(backgroundReuse.stdout).reused, true);
  assert.equal(fake.logs().filter(entry => entry.cmd === "run").length, 0, "reused foreground board must not start hc background");

  const askB = await cliRun([
    "ask", "--home", homeB, "--title", "Foreground cross workspace", "--reply-to", "t-reply", "--json",
  ], homeB, env);
  assert.equal(askB.status, 0, askB.stderr);
  const asked = JSON.parse(askB.stdout);
  assert.equal(asked.boardRunning, true);
  assert.equal(asked.url, `${info!.url}/?token=${encodeURIComponent(info!.token)}#item=${encodeURIComponent(asked.id)}`);
  assert.equal(existsSync(join(homeB, ".herdr-bots", "runtime", "board", "items", `${asked.id}.json`)), true);

  const stop = await cliRun(["stop", "--home", homeB, "--json"], homeB, env);
  assert.equal(stop.status, 0, stop.stderr);
  assert.equal(JSON.parse(stop.stdout).stopped, true);
  const exitCode = child.exitCode !== null ? child.exitCode : await new Promise<number | null>((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(child.exitCode), 4000);
    child.once("close", code => { clearTimeout(timer); resolvePromise(code); });
  });
  assert.equal(exitCode, 0, childStderr);
  assert.equal(readBoardServerInfo(homeA), null);
  const unlabeled = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-fg");
  assert.equal(unlabeled.labels.kind, "agent", "host identity must stay intact after stop");
  assert.equal(unlabeled.labels.owner, "t-user");
  assert.equal(unlabeled.labels.keep, "yes");
  assert.equal(unlabeled.labels.later, "kept", "cleanup must not remove unrelated labels");
  assert.equal(unlabeled.labels.board_home, undefined);
  assert.equal(unlabeled.labels.board_port, undefined);
  assert.equal(unlabeled.labels.board_host, undefined);
  assert.equal(unlabeled.labels.board_mode, undefined);
});

test("foreground board restores host labels on SIGINT and SIGTERM immediately after readiness", async t => {
  const { homes, fake } = fixture(t, ["sigHome"]);
  const [home] = homes;
  // Sample the CLI's first write synchronously, before the parent can race with handler registration.
  const probe = join(home, "ready-signals.cjs");
  writeFileSync(probe, `
    const write = process.stdout.write;
    process.stdout.write = function (...args) {
      process.stdout.write = write;
      const ready = ["SIGINT", "SIGTERM"].filter(signal => process.listenerCount(signal) > 0);
      console.error("Ready signals: " + ready.join(","));
      return write.apply(this, args);
    };
  `);
  const env = fake.env(cleanEnv());
  env.HC_TERMINAL_ID = "t-sig-host";
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    fake.update(state => {
      state.terminals = state.terminals.filter((entry: { address: string }) => entry.address !== "t-sig-host");
      state.terminals.push({
        address: "t-sig-host", name: "sig-host", agent: "pi", cwd: home, state: "live", status: null,
        labels: { kind: "agent", owner: "t-user", keep: "yes" },
      });
    });
    const child = spawn(process.execPath, ["--require", probe, BIN, "start", "--home", home, "--port", "0", "--json"], {
      cwd: home, env, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    t.after(() => { if (child.exitCode === null && child.signalCode === null) try { child.kill("SIGKILL"); } catch { /* gone */ } });
    await new Promise<void>((resolvePromise, reject) => {
      const deadline = setTimeout(() => reject(new Error(`board did not start for ${signal}: ${stderr}`)), 12000);
      const check = () => {
        const trimmed = stdout.trim();
        if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return;
        try {
          const report = JSON.parse(trimmed);
          if (report.running !== true) return;
          clearTimeout(deadline);
          resolvePromise();
        } catch { /* wait for complete JSON */ }
      };
      child.stdout.on("data", check);
      child.once("close", status => {
        clearTimeout(deadline);
        reject(new Error(`board exited before ${signal} (${status}): ${stderr}`));
      });
    });
    const running = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-sig-host");
    assert.equal(running.labels.kind, "agent", `${signal} run must not overwrite host kind`);
    assert.equal(running.labels.board_mode, "foreground", `${signal} run must write temporary discovery labels`);

    const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolvePromise, reject) => {
      const deadline = setTimeout(() => reject(new Error(`board did not exit on ${signal}: ${stderr}`)), 8000);
      child.once("close", (code, closeSignal) => { clearTimeout(deadline); resolvePromise({ code, signal: closeSignal }); });
    });
    child.kill(signal);
    const outcome = await closed;
    assert.match(stderr, /Ready signals: SIGINT,SIGTERM/);
    assert.equal(outcome.code, 0, `${signal} exit must be clean (signal ${outcome.signal}): ${stderr}`);
    const restored = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-sig-host");
    assert.equal(restored.labels.kind, "agent");
    assert.equal(restored.labels.owner, "t-user");
    assert.equal(restored.labels.keep, "yes");
    assert.equal(restored.labels.board_home, undefined);
    assert.equal(restored.labels.board_port, undefined);
    assert.equal(restored.labels.board_host, undefined);
    assert.equal(restored.labels.board_mode, undefined);
    assert.equal(readBoardServerInfo(home), null);
  }
});

test("Board background execution refreshes BOTS_BOARD_URL in hc argv when a Board appears after preview", async t => {
  const { homes, fake } = fixture(t, ["bgA", "bgB"]);
  const [homeA, homeB] = homes;
  initBot("echoer", { homeOpts: homeB, callerCwd: homeB });
  writeFileSync(join(homeB, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  const adaptersDir = join(homeB, ".herdr-bots", "adapters");
  mkdirSync(adaptersDir, { recursive: true });
  writeFileSync(join(adaptersDir, "echo.mjs"), `export default {
    name: "echo",
    binary: process.execPath,
    capabilities: [],
    build: ({ context }) => ({
      args: ["-e", "console.log(JSON.stringify({ boardUrl: process.env.BOTS_BOARD_URL || null }))", context.promptFiles[0].path],
    }),
  };`);
  const fakeEnv = fake.env(cleanEnv());
  const saved = {
    PATH: process.env.PATH,
    FAKE_HC_STATE: process.env.FAKE_HC_STATE,
    FAKE_HC_LOG: process.env.FAKE_HC_LOG,
  };
  process.env.PATH = fakeEnv.PATH;
  process.env.FAKE_HC_STATE = fakeEnv.FAKE_HC_STATE;
  process.env.FAKE_HC_LOG = fakeEnv.FAKE_HC_LOG;
  try {
    const plan = await buildLaunchPlan("echoer", { homeOpts: homeB, cwd: homeB, bg: true, board: true });
    assert.equal(plan.board.action, "offline");
    const isolatedPort = Number(fakeEnv.BOTS_BOARD_PORT);
    assert.equal(plan.board.port, isolatedPort);
    assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);

    const startedA = await cliRun(["start", "--home", homeA, "--port", "0", "--bg", "--json"], homeA, fakeEnv);
    assert.equal(startedA.status, 0, startedA.stderr);
    const infoA = readBoardServerInfo(homeA);
    assert.ok(infoA);
    assert.notEqual(infoA!.port, 4317);
    fake.clearLogs();

    const code = executeLaunchPlan(plan);
    assert.equal(code, 0);
    assert.equal(plan.board.action, "reuse");
    assert.equal(plan.board.url, infoA!.url);
    assert.equal(plan.childEnvVars.BOTS_BOARD_URL, infoA!.url);
    const runLogs = fake.logs().filter(entry => entry.cmd === "run");
    assert.equal(runLogs.length, 1);
    assert.ok(runLogs[0].args.includes(`BOTS_BOARD_URL=${infoA!.url}`), JSON.stringify(runLogs[0].args));
    assert.ok(!runLogs[0].args.includes(`BOTS_BOARD_URL=http://127.0.0.1:${isolatedPort}`));
    assert.ok(!JSON.stringify(runLogs[0].args).includes(infoA!.token));
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
