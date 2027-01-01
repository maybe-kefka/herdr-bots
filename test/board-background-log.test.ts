import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { runtimeEntries, withRuntimeEntries } from "@herdr-bots/board/config";
import {
  BOARD_LOG_MAX_BYTES,
  appendBoardLog,
  boardLogPaths,
  boardLogPreloadUrl,
  readBoardLogDigest,
  startBoardBackground,
  stopBoard,
} from "@herdr-bots/board/lifecycle";
import { setupHome } from "@herdr-bots/board/runner";
import { installFakeHc } from "./support/fake-hc.mjs";
import { cleanEnv, onBoardCleanup, temporaryRoot } from "./support/board-server.ts";

function boardEnv(path?: string): NodeJS.ProcessEnv {
  return { ...cleanEnv(), BOTS_NO_BOARD: "1", ...(path !== undefined ? { PATH: path } : {}) };
}

function fixture(t: TestContext, prefix = "hb-board-log-") {
  const root = temporaryRoot(t, prefix);
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

function safeKill(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return;
  try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
}

function runNode(args: string[], env: NodeJS.ProcessEnv, cwd: string): Promise<{ status: number | null; stderr: string }> {
  return new Promise(resolvePromise => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stderr }));
  });
}

test("board log appends with private permissions and redacts credentials", t => {
  const { home } = fixture(t, "hb-board-log-unit-");
  const paths = boardLogPaths(home);
  mkdirSync(paths.dir, { recursive: true });
  const serverToken = "server-token-abcdefghijklmnopqrstuvwxyz";
  writeFileSync(join(paths.dir, "server.json"), JSON.stringify({
    home, host: "127.0.0.1", port: 4317, pid: 123, token: serverToken,
    url: "http://127.0.0.1:4317", startedAt: new Date().toISOString(),
  }), "utf8");

  const bearerSecret = "bearer" + "-secret-value";
  const cookieSecret = "cookie" + "-secret-value";
  const jsonSecret = "json" + "-secret-value";
  const querySecret = "query" + "-secret-value";
  appendBoardLog(home, `first line ${serverToken}`, "test");
  appendBoardLog(home, `Authorization: Bearer ${bearerSecret}\nCookie: sid=${cookieSecret}`, "test");
  appendBoardLog(home, `{"token":"${jsonSecret}"} http://127.0.0.1/?token=${querySecret}`, "test");
  const content = readFileSync(paths.file, "utf8");
  assert.match(content, /first line/);
  assert.match(content, /Authorization: \[redacted\]/);
  for (const secret of [serverToken, bearerSecret, cookieSecret, jsonSecret, querySecret]) {
    assert.equal(content.includes(secret), false, `log leaked ${secret}`);
  }
  if (process.platform !== "win32") {
    assert.equal(statSync(paths.dir).mode & 0o777, 0o700);
    assert.equal(statSync(paths.file).mode & 0o777, 0o600);
  }
});

test("board log stays bounded across rotations and keeps the newest tail", t => {
  const { home } = fixture(t, "hb-board-log-bound-");
  const paths = boardLogPaths(home);
  const block = "x".repeat(2_000);
  for (let i = 0; i < 300; i++) appendBoardLog(home, `entry-${i} ${block}`, "bound");
  const activeSize = statSync(paths.file).size;
  const backupSize = existsSync(paths.backup) ? statSync(paths.backup).size : 0;
  assert.ok(activeSize <= BOARD_LOG_MAX_BYTES, `active log ${activeSize} exceeds ${BOARD_LOG_MAX_BYTES}`);
  assert.ok(backupSize <= BOARD_LOG_MAX_BYTES, `backup log ${backupSize} exceeds ${BOARD_LOG_MAX_BYTES}`);
  assert.ok(activeSize + backupSize <= BOARD_LOG_MAX_BYTES * 2);
  const content = readFileSync(paths.file, "utf8");
  assert.match(content, /entry-299 /);
  assert.ok(readBoardLogDigest(home).includes("entry-299"));
});

test("concurrent board log writers do not throw or corrupt the log", async t => {
  const { root, home } = fixture(t, "hb-board-log-concurrent-");
  const moduleUrl = import.meta.resolve("@herdr-bots/board/lifecycle");
  const script = [
    `const { appendBoardLog } = await import(${JSON.stringify(moduleUrl)});`,
    "const [home, id] = process.argv.slice(1);",
    "const payload = 'y'.repeat(1200);",
    "for (let i = 0; i < 20; i += 1) appendBoardLog(home, `${id}-${i} ${payload}`, 'concurrent');",
  ].join("\n");
  const results = await Promise.all([0, 1, 2, 3].map(index => runNode(
    ["--input-type=module", "-e", script, home, `writer-${index}`],
    boardEnv(),
    root,
  )));
  for (const result of results) assert.equal(result.status, 0, result.stderr);
  const paths = boardLogPaths(home);
  const active = readFileSync(paths.file, "utf8");
  const backup = existsSync(paths.backup) ? readFileSync(paths.backup, "utf8") : "";
  assert.ok(active.length > 0);
  assert.ok(Buffer.byteLength(active) <= BOARD_LOG_MAX_BYTES);
  assert.ok(Buffer.byteLength(backup) <= BOARD_LOG_MAX_BYTES);
  assert.equal(active.includes("\u0000"), false);
});

test("preload wrapper captures uncaught exceptions and unhandled rejections with a stack", async t => {
  const { home } = fixture(t, "hb-board-log-preload-");
  const paths = boardLogPaths(home);
  const serverToken = "preload-server-token-1234567890";
  mkdirSync(paths.dir, { recursive: true });
  writeFileSync(join(paths.dir, "server.json"), JSON.stringify({ token: serverToken }), "utf8");
  const throwScript = join(home, "throw-board.mjs");
  writeFileSync(throwScript, `throw new Error("boom-uncaught-exception ${serverToken}");\n`, "utf8");
  const throwRun = await runNode(
    ["--import", boardLogPreloadUrl(), throwScript, "--home", home],
    boardEnv(), home,
  );
  assert.notEqual(throwRun.status, 0);
  const thrown = readFileSync(paths.file, "utf8");
  assert.match(thrown, /uncaughtException/);
  assert.match(thrown, /boom-uncaught-exception/);
  assert.equal(thrown.includes(serverToken), false, "preload must redact server tokens");
  assert.match(thrown, /at .*throw-board\.mjs/);
  if (process.platform !== "win32") assert.equal(statSync(paths.file).mode & 0o777, 0o600);

  const rejectScript = join(home, "reject-board.mjs");
  writeFileSync(rejectScript, 'Promise.reject(new Error("boom-unhandled-rejection"));\n', "utf8");
  const rejectRun = await runNode(
    ["--import", boardLogPreloadUrl(), rejectScript, "--home", home],
    boardEnv(), home,
  );
  assert.notEqual(rejectRun.status, 0);
  const content = readFileSync(paths.file, "utf8");
  assert.match(content, /unhandledRejection/);
  assert.match(content, /boom-unhandled-rejection/);
  assert.ok(Buffer.byteLength(content) <= BOARD_LOG_MAX_BYTES);
});

test("hc background failure includes a redacted log tail and retains the log", async t => {
  const { root, home } = fixture(t, "hb-board-log-hc-");
  const fake = installFakeHc(root);
  const env = { ...fake.env(boardEnv()), FAKE_HC_FAIL_RUN: "1" };
  appendBoardLog(home, "crashed during startup: Error: preseeded-boom\n    at startup (board.js:1:1)", "preload");
  let message = "";
  try {
    await startBoardBackground({ home, port: 0, env });
    assert.fail("background start should fail");
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  assert.match(message, /Failed to start background board via hc/);
  assert.match(message, /preseeded-boom/);
  assert.match(message, /board\.log/);
  const paths = boardLogPaths(home);
  assert.ok(existsSync(paths.file));
  const content = readFileSync(paths.file, "utf8");
  assert.match(content, /preseeded-boom/);
  if (process.platform !== "win32") {
    assert.equal(statSync(paths.file).mode & 0o777, 0o600);
    assert.equal(statSync(paths.dir).mode & 0o777, 0o700);
  }
  onBoardCleanup(t, () => {
    for (const terminal of fake.readState().terminals) {
      if (typeof terminal.pid === "number") safeKill(terminal.pid);
    }
  });
});

test("detached background crash is logged and surfaced in the health failure", async t => {
  const { root, home } = fixture(t, "hb-board-log-detached-");
  const crashScript = join(root, "crash-board.mjs");
  writeFileSync(crashScript, 'throw new Error("boom-detached-crash");\n', "utf8");
  const env = boardEnv(dirname(process.execPath));
  const entries = { ...runtimeEntries(), boardEntry: crashScript };
  let message = "";
  try {
    await withRuntimeEntries(entries, () => startBoardBackground({ home, port: 0, env }));
    assert.fail("detached background start should fail");
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  assert.match(message, /did not become healthy/);
  assert.match(message, /boom-detached-crash/);
  assert.match(message, /board\.log/);
  const paths = boardLogPaths(home);
  assert.ok(existsSync(paths.file));
  const content = readFileSync(paths.file, "utf8");
  assert.match(content, /boom-detached-crash/);
  if (process.platform !== "win32") assert.equal(statSync(paths.file).mode & 0o777, 0o600);
  onBoardCleanup(t, () => {
    const info = readBoardServerInfo(home);
    if (info) safeKill(info.pid);
  });
});

test("healthy background board writes a log without leaking its server token and stop keeps it", async t => {
  const { root, home } = fixture(t, "hb-board-log-healthy-");
  const fake = installFakeHc(root);
  const env = fake.env(boardEnv());
  const started = await startBoardBackground({ home, port: 0, env });
  assert.equal(started.running, true);
  const boardRun = fake.logs().find(entry => entry.cmd === "run" && Array.isArray(entry.args) && entry.args.includes("kind=board"));
  assert.ok(boardRun, "background board must start via hc run");
  const dashIndex = boardRun.args.indexOf("--");
  assert.ok(dashIndex > 0, JSON.stringify(boardRun.args));
  assert.equal(boardRun.args.includes("--env"), false, "real hc rejects --env");
  assert.equal(boardRun.args[dashIndex + 1], process.execPath);
  assert.equal(boardRun.args[dashIndex + 2], "--import");
  assert.equal(boardRun.args[dashIndex + 3], boardLogPreloadUrl());
  const info = readBoardServerInfo(home);
  assert.ok(info);
  onBoardCleanup(t, async () => {
    await stopBoard({ home, env });
    for (const terminal of fake.readState().terminals) {
      if (typeof terminal.pid === "number") safeKill(terminal.pid);
    }
  });
  const paths = boardLogPaths(home);
  assert.ok(existsSync(paths.file));
  const content = readFileSync(paths.file, "utf8");
  assert.match(content, /internal server starting/);
  assert.equal(content.includes(info!.token), false, "server token must never reach board.log");
  assert.equal(/[?&]token=/.test(content), false);
  await stopBoard({ home, env });
  assert.ok(existsSync(paths.file), "stop must not delete board.log");
  assert.equal(readFileSync(paths.file, "utf8"), content);
});
