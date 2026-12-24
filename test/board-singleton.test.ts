import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { readBoardServerInfo } from "../dist/core/board.js";
import { initBot, setupHome } from "../dist/core/runner.js";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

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
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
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

  const startA = await cliRun(["board", "start", "--home", homeA, "--port", "0", "--bg", "--json"], homeA, env);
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

  const startB = await cliRun(["board", "start", "--home", homeB, "--port", "0", "--bg", "--json"], homeB, env);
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

  const statusB = await cliRun(["board", "status", "--home", homeB, "--json"], homeB, env);
  assert.equal(statusB.status, 0, statusB.stderr);
  const status = JSON.parse(statusB.stdout);
  assert.equal(status.running, true);
  assert.equal(status.hostHome, homeA);
  assert.equal(status.pid, serverA!.pid);
  assert.match(status.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.ok(status.openUrl.includes(`token=${encodeURIComponent(serverA!.token)}`));
  assert.ok(status.workspaces.includes(homeB));
  assert.equal(status.hcTerminal, reportA.hcTerminal);

  const stop = await cliRun(["board", "stop", "--home", homeB, "--json"], homeB, env);
  assert.equal(stop.status, 0, stop.stderr);
  const stopped = JSON.parse(stop.stdout);
  assert.equal(stopped.stopped, true);
  assert.equal(stopped.hostHome, homeA);
  await waitDead(boardPid);
  assert.equal(pidAlive(boardPid), false);
  assert.equal(readBoardServerInfo(homeA), null);
  assert.equal(existsSync(join(homeA, ".herdr-bots", "runtime", "board", "server.json")), false);
  assert.equal(fake.readState().terminals.some((terminal: { name?: string }) => terminal.name === "bots-board"), false);

  const statusStopped = await cliRun(["board", "status", "--home", homeA, "--json"], homeA, env);
  assert.equal(statusStopped.status, 0, statusStopped.stderr);
  assert.equal(JSON.parse(statusStopped.stdout).running, false);
});

test("concurrent background starts from two workspaces produce a single live board", async t => {
  const { homes, fake } = fixture(t, ["raceA", "raceB"]);
  const [homeA, homeB] = homes;
  const env = fake.env(cleanEnv());
  const [runA, runB] = await Promise.all([
    cliRun(["board", "start", "--home", homeA, "--port", "0", "--bg", "--json"], homeA, env),
    cliRun(["board", "start", "--home", homeB, "--port", "0", "--bg", "--json"], homeB, env),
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
  const stop = await cliRun(["board", "stop", "--home", otherHome, "--json"], otherHome, env);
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

  const status = await cliRun(["board", "status", "--home", home, "--json"], home, env);
  assert.equal(status.status, 0, status.stderr);
  const reported = JSON.parse(status.stdout);
  assert.equal(reported.running, false);
  assert.equal(reported.staleServerFile, serverFile);
  assert.equal(existsSync(serverFile), true, "status must remain read-only");

  const stop = await cliRun(["board", "stop", "--home", home, "--json"], home, env);
  assert.equal(stop.status, 0, stop.stderr);
  const stopped = JSON.parse(stop.stdout);
  assert.equal(stopped.stopped, false);
  assert.equal(stopped.cleaned, true);
  assert.equal(stopped.removedServerFile, serverFile);
  assert.equal(existsSync(serverFile), false);
  assert.equal(existsSync(lockFile), false);
});

test("bots run --board starts the unique board and passes BOTS_BOARD_URL without the token", async t => {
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

  const first = await cliRun(["run", "echoer", "--home", home, "--cwd", home, "--board"], home, env);
  assert.equal(first.status, 0, first.stderr);
  const firstOutput = JSON.parse(first.stdout.trim().split(/\r?\n/).at(-1)!);
  const server = readBoardServerInfo(home);
  assert.ok(server);
  assert.equal(firstOutput.boardUrl, server!.url);
  assert.equal(server!.url, `http://127.0.0.1:${server!.port}`);
  assert.ok(!first.stdout.includes(server!.token), "launched child must not receive the board token");
  assert.equal(fake.logs().filter(entry => entry.cmd === "run").length, 1);

  const second = await cliRun(["run", "echoer", "--home", home, "--cwd", home, "--board"], home, env);
  assert.equal(second.status, 0, second.stderr);
  const secondOutput = JSON.parse(second.stdout.trim().split(/\r?\n/).at(-1)!);
  assert.equal(secondOutput.boardUrl, server!.url);
  assert.equal(fake.logs().filter(entry => entry.cmd === "run").length, 1, "run --board must reuse the live instance");

  const stop = await cliRun(["board", "stop", "--home", home, "--json"], home, env);
  assert.equal(stop.status, 0, stop.stderr);
  await waitDead(server!.pid);
});
