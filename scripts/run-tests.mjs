import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { discoverTests, selectSuite, serialTests, validateSuites } from "./test-suites.mjs";
import { ensureTmpdir } from "./tmpdir.mjs";

ensureTmpdir();
// An invocation from a node:test subprocess starts a fresh suite of its own.
delete process.env.NODE_TEST_CONTEXT;
delete process.env.NODE_TEST_WORKER_ID;

const files = discoverTests();
validateSuites(files);
const { values, positionals: args } = parseArgs({
  allowPositionals: true,
  options: { "lcov-dir": { type: "string" }, suite: { type: "string" } },
});
const coverageDir = values["lcov-dir"];
if (coverageDir) mkdirSync(coverageDir, { recursive: true });
const suiteFiles = selectSuite(files, values.suite);
const selected = new Set(args.length ? args.map(file => relative(".", file)) : suiteFiles);
for (const name of selected) {
  if (!files.includes(name)) throw new Error(`Unknown test file: ${name}`);
  if (!suiteFiles.includes(name)) throw new Error(`Test file not in ${values.suite} suite: ${name}`);
}
const serial = new Set(serialTests);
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
