import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative } from "node:path";

// Run shared hc and timing-sensitive checks after the isolated workers finish.
const serial = new Set([
  "board-hc-framed.test.ts", // Connects to a live PTY and checks resize/detach timing.
  "board-tui-smoke.test.ts", // Drives interactive hc terminals.
  "board-server.test.ts", // Streams a live hc session through the Board.
  "pi-faux-boundaries.test.ts", // Exercise live hc launch, delivery and cleanup across faux sessions.
  "pi-faux-durable-e2e.test.ts",
  "pi-faux-liveness.test.ts",
  "pi-faux-mesh.test.ts",
  "pi-faux-scenarios.test.ts",
  "pi-faux-tasks-e2e.test.ts",
  "collab-e2e.test.ts", // Mutates labels and closes live terminal trees.
  "exec-faux-lifecycle.test.ts", // Drives a live faux parent and its hc jobs.
  "exec-jobs-hc.test.ts", // Checks job notices and daemon-side auto-removal.
  "exec-stop.test.ts", // Stops a live job and checks SIGKILL grace and hc probe lock timing.
  "launch-config.test.ts", // Runs and inspects a background command through hc.
  "local-cli-e2e.test.ts", // Drives live delivery watchers and terminal cleanup.
].map(name => join("test", name)));

// An invocation from a node:test subprocess starts a fresh suite of its own.
delete process.env.NODE_TEST_CONTEXT;
delete process.env.NODE_TEST_WORKER_ID;

const files = globSync(["test/*.test.ts", "packages/board/test/*.test.mjs"], { withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(".", join(entry.parentPath, entry.name))).sort();
for (const name of serial) {
  if (!files.includes(name)) throw new Error(`Missing serial test: ${name}`);
}
const args = process.argv.slice(2);
const coverageDir = args[0] === "--lcov-dir" ? args.splice(0, 2)[1] : undefined;
const selected = new Set(args.length ? args.map(file => relative(".", file)) : files);
for (const name of selected) {
  if (!files.includes(name)) throw new Error(`Unknown test file: ${name}`);
}
const concurrency = Number(process.env.BOTS_TEST_CONCURRENCY ?? Math.max(2, Math.min(availableParallelism() - 1, 8)));
if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
  throw new Error("BOTS_TEST_CONCURRENCY must be a positive integer");
}
const timeoutMs = Number(process.env.BOTS_TEST_TIMEOUT_MS ?? 120_000);
// Larger delays overflow Node's timer range and are reset to 1 ms.
const maxTimeoutMs = 2 ** 31 - 1;
if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > maxTimeoutMs) {
  throw new Error(`BOTS_TEST_TIMEOUT_MS must be a positive integer up to ${maxTimeoutMs}`);
}

function run(phase, names, limit) {
  const start = performance.now();
  if (names.length) {
    const coverage = coverageDir ? [
      "--experimental-test-coverage", "--test-coverage-include=**/packages/*/{src,dist}/**/*",
      "--test-reporter=spec", "--test-reporter-destination=stdout",
      "--test-reporter=lcov", `--test-reporter-destination=${join(coverageDir, phase + ".info")}`,
    ] : [];
    const result = spawnSync(process.execPath, [
      ...coverage,
      `--test-concurrency=${limit}`, `--test-timeout=${timeoutMs}`, "--import", "./test/support/isolated-env.mjs", "--test",
      // Node interprets --test arguments as globs, even for existing paths.
      ...names.map(name => name.replaceAll("\\", "/").replace(/[[*?{(]/g, "[$&]")),
    ], { stdio: "inherit" });
    if (result.error) console.error(result.error);
    if (result.status !== 0) process.exitCode = 1;
  }
  const seconds = ((performance.now() - start) / 1000).toFixed(2);
  console.log(`${phase}: ${names.length} file${names.length === 1 ? "" : "s"}, concurrency ${limit}, ${seconds}s`);
}

run("parallel", files.filter(name => selected.has(name) && !serial.has(name)), concurrency);
run("serial", files.filter(name => selected.has(name) && serial.has(name)), 1);
