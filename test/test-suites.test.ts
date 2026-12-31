import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { discoverTests, e2eTests, selectSuite, serialTests, validateSuites } from "../scripts/test-suites.mjs";
import { ensureTmpdir } from "../scripts/tmpdir.mjs";

const packageRoot = join(import.meta.dirname, "..");

test("fast and e2e suites are disjoint and cover every discovered test file", () => {
  const all = discoverTests();
  const fast = selectSuite(all, "fast");
  const e2e = selectSuite(all, "e2e");
  assert.deepEqual(fast.filter(name => e2e.includes(name)), []);
  assert.deepEqual([...fast, ...e2e].sort(), all);
  assert.ok(e2e.length > 0);
  assert.ok(fast.length > 0);
  for (const name of serialTests) assert.ok(e2e.includes(name), name);
  for (const name of ["test/skill-bundle.test.ts", "test/skill-package.test.ts"]) assert.ok(e2e.includes(name), name);
  assert.deepEqual(e2e, all.filter(name => e2eTests.includes(name)));
});

test("suite validation rejects stale manifest entries and unknown suites", () => {
  const all = discoverTests();
  validateSuites(all);
  const removed = "test/skill-bundle.test.ts";
  assert.throws(() => validateSuites(all.filter(name => name !== removed)), /Missing e2e test: test[\\/]skill-bundle\.test\.ts/);
  const removedSerial = "test/collab-e2e.test.ts";
  assert.throws(() => validateSuites(all.filter(name => name !== removedSerial)), /Missing serial test: test[\\/]collab-e2e\.test\.ts/);
  assert.throws(() => selectSuite(all, "smoke"), /suite/);
});

test("package scripts expose the complementary fast and e2e entries", () => {
  const pkg = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));
  assert.equal(pkg.scripts["test:fast"], "node ./scripts/run-tests.mjs --suite fast");
  assert.equal(pkg.scripts["test:e2e"], "node ./scripts/run-tests.mjs --suite e2e");
  assert.equal(pkg.scripts["test:only"], "node ./scripts/run-tests.mjs");
});

test("TMPDIR defaults to /var/tmp on POSIX when available and preserves explicit values", () => {
  const available = {};
  assert.equal(ensureTmpdir(available, "linux", () => true), "/var/tmp");
  assert.equal(available.TMPDIR, "/var/tmp");
  const explicit = { TMPDIR: "/custom tmp" };
  assert.equal(ensureTmpdir(explicit, "linux", () => true), "/custom tmp");
  assert.equal(explicit.TMPDIR, "/custom tmp");
  const windows = {};
  assert.equal(ensureTmpdir(windows, "win32", () => true), undefined);
  assert.equal(windows.TMPDIR, undefined);
  const unavailable = {};
  assert.equal(ensureTmpdir(unavailable, "linux", () => false), undefined);
  assert.equal(unavailable.TMPDIR, undefined);
});
