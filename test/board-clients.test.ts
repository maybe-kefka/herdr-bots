import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { stopBoard } from "../dist/board/lifecycle/index.js";
import { isPidAlive, readBoardServerInfo } from "../dist/board/store/index.js";
import { setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function safeKillPid(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return;
  try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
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

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-clients-"));
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  mkdirSync(second, { recursive: true });
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv(process.env));
  t.after(async () => {
    try { await stopBoard({ home, env }); } catch { /* board already stopped */ }
    try {
      for (const terminal of fake.readState().terminals) {
        if (typeof terminal.pid === "number") safeKillPid(terminal.pid);
      }
    } catch { /* state already removed */ }
    for (const candidate of [home, second]) {
      const info = readBoardServerInfo(candidate);
      if (info) safeKillPid(info.pid);
    }
    rmSync(root, { recursive: true, force: true });
  });
  return { root, home, second, fake, env };
}

function cliRun(args: string[], cwd: string, env: NodeJS.ProcessEnv, timeoutMs = 25000) {
  return new Promise<{ status: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (status: number | null, signal: NodeJS.Signals | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ status, signal, stdout, stderr });
    };
    const timer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch { /* already exited */ }
      finish(null, "SIGKILL");
    }, timeoutMs);
    timer.unref?.();
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", (status, signal) => finish(status, signal));
  });
}

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 5000, label = "condition"): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 40));
    last = await fn();
  }
  assert.ok(predicate(last), `${label} not met; last=${JSON.stringify(last)}`);
  return last;
}

async function health(info: { url: string }): Promise<{
  ok: boolean; autoShutdown: boolean; activeSessions: number; pid: number;
} | null> {
  try {
    const response = await fetch(`${info.url}/api/health`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return null;
    return await response.json() as { ok: boolean; autoShutdown: boolean; activeSessions: number; pid: number };
  } catch {
    return null;
  }
}

test("bots board web starts the single board once, prints the Web link and reuses it across workspaces", async t => {
  const { home, second, fake, env } = fixture(t);
  const first = await cliRun(["board", "web", "--home", home, "--port", "0"], home, env);
  assert.equal(first.status, 0, first.stderr);
  const info = readBoardServerInfo(home);
  assert.ok(info);
  assert.match(first.stdout, /web:\s+http:\/\/127\.0\.0\.1:\d+/);
  assert.ok(first.stdout.includes(info!.url), first.stdout);
  assert.match(first.stdout, /open:\s+\S+\?token=/);
  assert.ok(first.stdout.includes(encodeURIComponent(info!.token)), first.stdout);
  const boardRuns = () => fake.logs().filter(entry => entry.cmd === "run" && entry.args.includes("bots-board"));
  assert.equal(boardRuns().length, 1, "first web client must start exactly one detached board terminal");
  assert.ok(boardRuns()[0].args.includes("--no-parent"));
  assert.equal((await health(info!))?.autoShutdown, false, "web must ensure a persistent board");

  const secondRun = await cliRun(["board", "web", "--home", second, "--port", "0", "--json"], second, env);
  assert.equal(secondRun.status, 0, secondRun.stderr);
  const report = JSON.parse(secondRun.stdout) as Record<string, unknown>;
  assert.equal(report.running, true);
  assert.equal(report.reused, true);
  assert.equal(report.started, false);
  assert.equal(report.registered, true);
  assert.equal(report.hostHome, home);
  assert.equal(report.pid, info!.pid);
  assert.equal(report.url, info!.url);
  assert.equal(report.openUrl, `${info!.url}/?token=${encodeURIComponent(info!.token)}`);
  assert.equal(report.autoShutdown, false);
  const workspaces = report.workspaces as string[];
  assert.ok(workspaces.includes(home) && workspaces.includes(second), JSON.stringify(workspaces));
  assert.equal(boardRuns().length, 1, "a second web client must reuse the running board");
  const live = fake.readState().terminals.filter((entry: { name?: string; state?: string }) =>
    entry.name === "bots-board" && entry.state === "live");
  assert.equal(live.length, 1);
  assert.equal((await health(info!))?.activeSessions, 0, "web client must not leak a session lease");
});

test("bots board tui reuses the shared service, degrades without a TTY and cleans lifecycle state", async t => {
  const { home, second, fake, env } = fixture(t);
  const first = await cliRun(["board", "tui", "--home", home, "--port", "0"], home, env);
  assert.equal(first.status, 0, first.stderr);
  const info = readBoardServerInfo(home);
  assert.ok(info);
  assert.match(first.stdout, /open:\s+\S+\?token=/);
  assert.ok(first.stdout.includes(encodeURIComponent(info!.token)), first.stdout);
  assert.equal(first.stdout.includes("\x1b[?1049h"), false, "non-TTY fallback must not enter the alternate-screen TUI");
  const boardRuns = () => fake.logs().filter(entry => entry.cmd === "run" && entry.args.includes("bots-board"));
  assert.equal(boardRuns().length, 1, "tui must ensure the single persistent board");
  const startedHealth = await health(info!);
  assert.equal(startedHealth?.autoShutdown, false);
  assert.equal(startedHealth?.activeSessions, 0, "plain non-TTY fallback must not leak a lease");

  const secondRun = await cliRun(["board", "tui", "--home", second, "--port", "0", "--json"], second, env);
  assert.equal(secondRun.status, 0, secondRun.stderr);
  const report = JSON.parse(secondRun.stdout) as Record<string, unknown>;
  assert.equal(report.running, true);
  assert.equal(report.reused, true);
  assert.equal(report.hostHome, home);
  assert.equal(report.pid, info!.pid);
  assert.ok((report.workspaces as string[]).includes(second));
  assert.equal(boardRuns().length, 1, "a second tui client must reuse the running board");

  const stop = await cliRun(["board", "stop", "--home", second, "--json"], second, env);
  assert.equal(stop.status, 0, stop.stderr);
  assert.equal((JSON.parse(stop.stdout) as { stopped: boolean }).stopped, true);
  await waitFor(() => readBoardServerInfo(home), value => value === null, 4000, "server file cleanup");
  await waitFor(() => isPidAlive(info!.pid), value => value === false, 4000, "board process cleanup");
  assert.equal(fake.readState().terminals.some((entry: { name?: string; state?: string }) =>
    entry.name === "bots-board" && entry.state === "live"), false, "stopped board terminal must be cleaned up");
  const status = await cliRun(["board", "status", "--home", home, "--json"], home, env);
  assert.equal(status.status, 0, status.stderr);
  assert.equal((JSON.parse(status.stdout) as { running: boolean }).running, false);
});

test("bots board start prints Web URL, default workspace, registered count, status and commands while keeping JSON compatible", async t => {
  const { home, second, env } = fixture(t);
  const text = await cliRun(["board", "start", "--home", home, "--port", "0", "--bg"], home, env);
  assert.equal(text.status, 0, text.stderr);
  const info = readBoardServerInfo(home);
  assert.ok(info);
  assert.match(text.stdout, /board:\s+running/);
  assert.match(text.stdout, /web:\s+http:\/\/127\.0\.0\.1:\d+/);
  assert.ok(text.stdout.includes(info!.url), text.stdout);
  const defaultLine = text.stdout.split(/\r?\n/).find(line => /^default:\s+/.test(line));
  assert.ok(defaultLine && defaultLine.includes(home), `missing default workspace in output: ${text.stdout}`);
  assert.match(text.stdout, /workspaces:\s+1 registered/);
  assert.ok(text.stdout.includes(`  - ${home}`), text.stdout);
  for (const hint of ["bots board web", "bots board tui", "bots board status", "bots board stop"]) {
    assert.ok(text.stdout.includes(hint), `missing common command hint ${hint}: ${text.stdout}`);
  }

  const jsonRun = await cliRun(["board", "start", "--home", second, "--port", "0", "--bg", "--json"], second, env);
  assert.equal(jsonRun.status, 0, jsonRun.stderr);
  const report = JSON.parse(jsonRun.stdout) as Record<string, unknown>;
  for (const key of [
    "running", "url", "openUrl", "pid", "hcTerminal", "hostHome", "home", "host", "port",
    "publicUrl", "workspaces", "source", "autoShutdown", "activeSessions",
  ]) {
    assert.ok(key in report, `existing JSON field ${key} must remain`);
  }
  assert.equal(report.running, true);
  assert.equal(report.reused, true);
  assert.equal(report.hostHome, home);
  assert.equal(report.pid, info!.pid);
  assert.equal(report.defaultWorkspace, home);
  assert.equal((report.workspaces as string[]).length, 2);

  const reusedText = await cliRun(["board", "start", "--home", second, "--port", "0", "--bg"], second, env);
  assert.equal(reusedText.status, 0, reusedText.stderr);
  assert.match(reusedText.stdout, /Board already running \(reused\)/);
  assert.match(reusedText.stdout, /workspaces:\s+2 registered/);
  assert.ok(reusedText.stdout.includes(`default:    ${home}`), reusedText.stdout);
});

test("bots board tui attaches the packaged TUI on a PTY, holds a lease and releases it when the client exits", {
  skip: process.platform === "win32" ? "PTY smoke covered on POSIX" : false,
}, async t => {
  const scriptCheck = spawnSync("script", ["--version"], { encoding: "utf8", timeout: 3000 });
  const timeoutCheck = spawnSync("timeout", ["--version"], { encoding: "utf8", timeout: 3000 });
  if (scriptCheck.error || timeoutCheck.error) {
    t.skip("script/timeout utilities are unavailable");
    return;
  }
  const { home, fake, env } = fixture(t);
  const command = `stty rows 30 cols 100 ; timeout --kill-after=1s 4s ${process.execPath} ${BIN} board tui --home ${home} --port 0`;
  const child = spawn("script", ["-q", "-c", command, "/dev/null"], {
    cwd: home, env: { ...env, TERM: "xterm-256color" }, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk.toString(); });
  child.stderr.on("data", chunk => { output += chunk.toString(); });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) safeKillPid(child.pid ?? 0); });
  await waitFor(() => output, value => value.includes("herdr-bots board") && value.includes("\u6536\u4ef6\u7bb1"), 9000, "interactive TUI render");
  const info = readBoardServerInfo(home);
  assert.ok(info);
  await waitFor(() => health(info!), value => (value?.activeSessions ?? 0) >= 1, 5000, "interactive TUI lease");
  await waitFor(() => health(info!), value => value?.activeSessions === 0, 9000, "interactive TUI lease release");
  assert.equal(fake.logs().filter(entry => entry.cmd === "run" && entry.args.includes("bots-board")).length, 1);
});

test("foreground bots board start reports the new readiness block and restores clean exit on SIGTERM", async t => {
  const { home, env } = fixture(t);
  const child = spawn(process.execPath, [BIN, "board", "start", "--home", home, "--port", "0"], {
    cwd: home, env, stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk; });
  child.stderr.on("data", chunk => { stderr += chunk; });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) safeKillPid(child.pid ?? 0); });
  await waitFor(() => stdout, value =>
    /Board listening/.test(value) && /web:\s+http/.test(value) && /workspaces:\s+1 registered/.test(value) && value.includes("bots board web"),
  9000, "foreground start readiness block");
  assert.match(stdout, /board:\s+running/);
  assert.match(stdout, /default:\s+/);
  assert.ok(stdout.includes(home), stdout);
  assert.ok(readBoardServerInfo(home));
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolvePromise) => {
    child.once("close", (code, signal) => resolvePromise({ code, signal }));
  });
  child.kill("SIGTERM");
  const outcome = await closed;
  assert.equal(outcome.code, 0, `${stdout}${stderr}`);
  assert.equal(readBoardServerInfo(home), null);
});
