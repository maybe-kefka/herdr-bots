import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { detectPtyBridge, PTY_BRIDGE_PROBE_CODE, spawnPtyBridge, type PtyBridge } from "../dist/core/board-pty.js";

const hasPython = process.platform !== "win32" &&
  spawnSync("python3", ["-c", PTY_BRIDGE_PROBE_CODE], { stdio: "ignore" }).status === 0;

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-pty-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root };
}

function installFakeTtyHc(root: string): { binDir: string; inputFile: string; sizeFile: string } {
  const binDir = join(root, "bin");
  mkdirSync(binDir, { recursive: true });
  const inputFile = join(root, "input.log");
  const sizeFile = join(root, "size.log");
  const scriptPath = join(binDir, "hc");
  writeFileSync(scriptPath, `#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
if (process.argv[2] !== "attach") process.exit(1);
if (process.stdin.isTTY) process.stdin.setRawMode(true);
fs.appendFileSync(process.env.TEST_HC_READY_FILE, "ready\\n" + process.pid + "\\n");
fs.appendFileSync(process.env.TEST_HC_SIZE_FILE, \`\${process.stdout.columns}x\${process.stdout.rows}\\n\`);
process.stdin.resume();
process.stdin.on("data", chunk => {
  if (chunk.includes(0x1c)) {
    process.exit(0);
  }
  fs.appendFileSync(process.env.TEST_HC_INPUT_FILE, chunk);
  process.stdout.write("ECHO:" + chunk.toString("utf8"));
});
process.on("SIGWINCH", () => {
  fs.appendFileSync(process.env.TEST_HC_SIZE_FILE, \`\${process.stdout.columns}x\${process.stdout.rows}\\n\`);
});
process.stdout.write("READY\\n");
`, "utf8");
  if (process.platform !== "win32") chmodSync(scriptPath, 0o755);
  return { binDir, inputFile, sizeFile };
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000, label = "condition"): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`timed out waiting for ${label}`);
}

test("detectPtyBridge reports platform, injected probe and python override", () => {
  const seen: Array<{ python: string }> = [];
  const windows = detectPtyBridge({ platform: "win32" });
  assert.equal(windows.available, false);
  assert.equal(windows.python, null);
  assert.match(windows.reason ?? "", /Windows/);

  const failedProbe = detectPtyBridge({ platform: "linux", probe: () => false });
  assert.equal(failedProbe.available, false);
  assert.match(failedProbe.reason ?? "", /python3/);

  const overridden = detectPtyBridge({
    platform: "linux",
    python: "/opt/custom/python3",
    probe: (python) => { seen.push({ python }); return true; },
  });
  assert.equal(overridden.available, true);
  assert.equal(overridden.python, "/opt/custom/python3");
  assert.deepEqual(seen, [{ python: "/opt/custom/python3" }]);

  const throwing = detectPtyBridge({ platform: "linux", probe: () => { throw new Error("boom"); } });
  assert.equal(throwing.available, false);
});

test("detectPtyBridge default probe matches the local python3 standard library", t => {
  if (process.platform === "win32") return;
  const result = detectPtyBridge();
  assert.equal(result.available, hasPython);
  if (hasPython) assert.equal(result.python, "python3");
});

test("spawnPtyBridge echoes raw input, applies SIGWINCH resize and detaches with 0x1c", { skip: !hasPython }, async t => {
  const { root } = fixture(t);
  const { binDir, inputFile, sizeFile } = installFakeTtyHc(root);
  const readyFile = join(root, "ready.log");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ""}`,
    TEST_HC_READY_FILE: readyFile,
    TEST_HC_INPUT_FILE: inputFile,
    TEST_HC_SIZE_FILE: sizeFile,
  };
  let bridge: PtyBridge | null = null;
  t.after(() => {
    if (bridge?.child.exitCode === null && bridge?.child.signalCode === null) {
      try { bridge.child.kill("SIGKILL"); } catch { /* exited */ }
    }
  });
  bridge = spawnPtyBridge({ terminalId: "t-pty", history: 200, cols: 80, rows: 24, env });
  const chunks: Buffer[] = [];
  bridge.child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk));
  bridge.child.stderr?.on("data", () => { /* diagnostics only */ });

  await waitFor(() => existsSync(readyFile), 4000, "pty app ready");
  const initialSizes = readFileSync(sizeFile, "utf8").trim().split("\n");
  assert.equal(initialSizes[0], "80x24", "TIOCSWINSZ must set initial cols/rows before hc attach inspects the tty");

  assert.equal(bridge.sendInput(Buffer.from("hello 世界").toString("base64")), true);
  await waitFor(() => Buffer.concat(chunks).toString("utf8").includes("ECHO:hello 世界"), 4000, "input echo");
  assert.equal(readFileSync(inputFile, "utf8"), "hello 世界");

  assert.equal(bridge.resize(100, 30), true);
  await waitFor(() => readFileSync(sizeFile, "utf8").includes("100x30"), 4000, "SIGWINCH resize");
  assert.ok(readFileSync(sizeFile, "utf8").trim().split("\n").includes("100x30"));

  let exitCode: number | null | undefined;
  bridge.child.once("exit", code => { exitCode = code; });
  assert.equal(bridge.detach(), true);
  await waitFor(() => exitCode !== undefined, 4000, "bridge exit after detach");
  assert.equal(exitCode, 0, "detach writes Ctrl+\\\\ (0x1c) so hc attach exits cleanly");
  assert.ok(Buffer.concat(chunks).toString("utf8").includes("ECHO:"));
});

test("terminating the bridge reaps its hc attach child without leaving orphans", { skip: !hasPython }, async t => {
  const { root } = fixture(t);
  const { binDir, inputFile, sizeFile } = installFakeTtyHc(root);
  const readyFile = join(root, "ready.log");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ""}`,
    TEST_HC_READY_FILE: readyFile,
    TEST_HC_INPUT_FILE: inputFile,
    TEST_HC_SIZE_FILE: sizeFile,
  };
  const bridge = spawnPtyBridge({ terminalId: "t-kill", history: 200, cols: 80, rows: 24, env });
  t.after(() => {
    if (bridge.child.exitCode === null && bridge.child.signalCode === null) {
      try { bridge.child.kill("SIGKILL"); } catch { /* exited */ }
    }
  });
  await waitFor(() => existsSync(readyFile), 4000, "pty app ready");
  const hcPid = Number(readFileSync(readyFile, "utf8").trim().split("\n")[1]);
  assert.ok(Number.isInteger(hcPid) && hcPid > 0, "fake hc must publish its pid");
  const exited = new Promise<number | null>(resolvePromise => bridge.child.once("exit", code => resolvePromise(code)));
  bridge.terminate();
  const code = await exited;
  assert.notEqual(code, 0);
  await waitFor(() => {
    try { process.kill(hcPid, 0); return false; } catch { return true; }
  }, 4000, "hc attach child reaped");
});
