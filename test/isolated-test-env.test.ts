import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { accessSync, constants, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { e2eTests } from "../scripts/test-suites.mjs";
import { cleanInheritedEnv, isInheritedEnvKey } from "./support/isolated-env.mjs";

const inheritedKeys = [
  "BOTS_CURRENT_BOT", "BOTS_CURRENT_TEAM", "BOTS_CURRENT_ROLE", "BOTS_CURRENT_REPO",
  "BOTS_TEAM_DIR", "BOTS_TEAM_RUN_ID", "BOTS_TEAM_SPAWN", "BOTS_LAUNCH_ENV", "HERDR_BOTS_HOME",
];

function temporary(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-isolated-env-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("inherited harness environment keys are matched and removed while unrelated keys stay", () => {
  for (const key of inheritedKeys) assert.equal(isInheritedEnvKey(key), true, key);
  assert.equal(isInheritedEnvKey("herdr_bots_home"), true);
  assert.equal(isInheritedEnvKey("PATH"), false);
  assert.equal(isInheritedEnvKey("HB_TEST_SENTINEL"), false);
  const env: NodeJS.ProcessEnv = {
    PATH: "/bin",
    HB_TEST_SENTINEL: "kept",
    ...Object.fromEntries(inheritedKeys.map(key => [key, "inherited"])),
  };
  const removed = cleanInheritedEnv(env).sort();
  assert.deepEqual(removed, [...inheritedKeys].sort());
  assert.deepEqual(env, { PATH: "/bin", HB_TEST_SENTINEL: "kept" });
});

test("preloading the test environment clears inherited variables and keeps later explicit values", t => {
  const root = temporary(t);
  const fixture = join(root, "inherited.test.mjs");
  writeFileSync(fixture, `
    import test from "node:test";
    import assert from "node:assert/strict";
    import { spawnSync } from "node:child_process";
    const inherited = ${JSON.stringify(inheritedKeys)};
    test("inherited environment is absent", () => {
      for (const key of inherited) assert.equal(process.env[key], undefined, key);
      assert.equal(process.env.HB_TEST_SENTINEL, "kept");
    });
    test("explicit test environment remains visible to child processes", () => {
      process.env.BOTS_CURRENT_TEAM = "explicit-team";
      process.env.HERDR_BOTS_HOME = "/explicit/home";
      const child = spawnSync(process.execPath, ["-e",
        "console.log(JSON.stringify([process.env.BOTS_CURRENT_TEAM, process.env.HERDR_BOTS_HOME]))"
      ], { encoding: "utf8" });
      assert.equal(child.status, 0, child.stderr);
      assert.deepEqual(JSON.parse(child.stdout), ["explicit-team", "/explicit/home"]);
    });
  `);
  const preload = join(PACKAGE_ROOT, "test/support/isolated-env.mjs");
  const env: NodeJS.ProcessEnv = { ...process.env, HB_TEST_SENTINEL: "kept" };
  for (const key of inheritedKeys) env[key] = "inherited";
  const result = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, "--test", fixture], {
    cwd: root, env, encoding: "utf8", timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

function runnerFixture(t: TestContext, concurrency = "2", timeoutMs?: string) {
  const root = temporary(t);
  const dir = join(root, "test");
  mkdirSync(join(dir, "support"), { recursive: true });
  const files = readdirSync(join(PACKAGE_ROOT, "test")).filter(name => name.endsWith(".test.ts"));
  files.push("new-file.test.ts", "suite[1].test.ts");
  for (const file of files) writeFileSync(join(dir, file), "");
  writeFileSync(join(dir, "support", "nested.test.ts"), 'throw Error("nested file ran");');
  writeFileSync(join(dir, "support", "isolated-env.mjs"), readFileSync(join(PACKAGE_ROOT, "test/support/isolated-env.mjs")));
  mkdirSync(join(root, "scripts"), { recursive: true });
  writeFileSync(join(root, "scripts", "tmpdir.mjs"), readFileSync(join(PACKAGE_ROOT, "scripts/tmpdir.mjs")));
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  const record = join(root, "record");
  function probe(file: string, body = "") {
    writeFileSync(join(dir, file), `
      import assert from "node:assert/strict";
      import { appendFileSync } from "node:fs";
      for (const key of ["BOTS_CURRENT_BOT", "HERDR_BOTS_HOME", "HC_TERMINAL_ID", "HC_SCOPE"]) {
        assert.equal(process.env[key], undefined, key);
      }
      const port = Number(process.env.BOTS_BOARD_PORT);
      assert.ok(port >= 20000 && port <= 59999);
      appendFileSync("record", ${JSON.stringify(file)} + "\\n");
      ${body}
    `);
  }
  function runWith(extra: NodeJS.ProcessEnv, ...args: string[]) {
    writeFileSync(record, "");
    const env: NodeJS.ProcessEnv = { ...process.env, BOTS_CURRENT_BOT: "host", HERDR_BOTS_HOME: "host", BOTS_BOARD_PORT: "4317",
      HC_TERMINAL_ID: "host", HC_SCOPE: "host", BOTS_TEST_CONCURRENCY: concurrency, BOTS_TEST_TIMEOUT_MS: timeoutMs };
    for (const [key, value] of Object.entries(extra)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
    const result = spawnSync(process.execPath, [join(PACKAGE_ROOT, "scripts/run-tests.mjs"), ...args], {
      cwd: root, env, encoding: "utf8", timeout: 30000,
    });
    assert.ifError(result.error);
    return { status: result.status, output: result.stdout + result.stderr, ran: readFileSync(record, "utf8").split("\n").filter(Boolean) };
  }
  function run(...args: string[]) {
    return runWith({}, ...args);
  }
  return { dir, files, probe, run, runWith };
}

test("both npm scripts use the same runner and preload isolated workers for selected files", t => {
  const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.scripts.test, "npm run build && node ./scripts/run-tests.mjs");
  assert.equal(pkg.scripts["test:only"], "node ./scripts/run-tests.mjs");
  const fx = runnerFixture(t);
  fx.probe("new-file.test.ts");
  fx.probe("collab-e2e.test.ts");
  fx.probe("tasks.test.ts", 'throw Error("unselected file ran");');
  const result = fx.run("test/collab-e2e.test.ts", "test/new-file.test.ts", "./test/new-file.test.ts");
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(result.ran, ["new-file.test.ts", "collab-e2e.test.ts"]);
  assert.match(result.output, /parallel: 1 files?, concurrency 2, [\d.]+s/);
  assert.match(result.output, /serial: 1 files?, concurrency 1, [\d.]+s/);
});

test("both phases default to a 120 second timeout per test", t => {
  const fx = runnerFixture(t);
  for (const name of ["new-file.test.ts", "collab-e2e.test.ts"]) {
    fx.probe(name, 'assert.ok(process.execArgv.includes("--test-timeout=120000"), process.execArgv.join(" "));');
  }
  const result = fx.run("test/new-file.test.ts", "test/collab-e2e.test.ts");
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(result.ran, ["new-file.test.ts", "collab-e2e.test.ts"]);
});

test("a shorter timeout fails slow tests in both phases and preserves diagnostics", t => {
  const fx = runnerFixture(t, "2", "500");
  for (const name of ["new-file.test.ts", "collab-e2e.test.ts"]) {
    fx.probe(name, `
      import test from "node:test";
      import { setTimeout } from "node:timers/promises";
      test("slow test", t => setTimeout(2000, undefined, { signal: t.signal }));
    `);
  }
  const result = fx.run("test/new-file.test.ts", "test/collab-e2e.test.ts");
  assert.equal(result.status, 1, result.output);
  assert.deepEqual(result.ran, ["new-file.test.ts", "collab-e2e.test.ts"]);
  assert.equal(result.output.match(/test timed out after 500ms/g)?.length, 2, result.output);
});

test("invalid test timeouts fail before launching either phase", t => {
  for (const timeoutMs of ["0", "-1", "1.5", "NaN", "2147483648"]) {
    const fx = runnerFixture(t, "2", timeoutMs);
    fx.probe("new-file.test.ts");
    fx.probe("collab-e2e.test.ts");
    const result = fx.run("test/new-file.test.ts", "test/collab-e2e.test.ts");
    assert.equal(result.status, 1, timeoutMs);
    assert.match(result.output, /BOTS_TEST_TIMEOUT_MS/);
    assert.deepEqual(result.ran, []);
  }
});

test("explicit file names are literal even when they contain glob syntax", t => {
  const fx = runnerFixture(t);
  fx.probe("suite[1].test.ts");
  fx.probe("suite1.test.ts", 'throw Error("unselected file ran");');
  const result = fx.run("test/suite[1].test.ts");
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(result.ran, ["suite[1].test.ts"]);
});

test("discovery runs each top-level test once, including newly added files", t => {
  const fx = runnerFixture(t);
  for (const file of fx.files) fx.probe(file);
  const result = fx.run();
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(result.ran.sort(), fx.files.sort());
});

test("two parallel workers rendezvous on different ports before the serial phase", t => {
  const fx = runnerFixture(t);
  for (const name of ["new-file.test.ts", "tasks.test.ts"]) {
    fx.probe(name, `
      import { readFileSync } from "node:fs";
      import { setTimeout } from "node:timers/promises";
      appendFileSync("ports", port + "\\n");
      const deadline = Date.now() + 5000;
      while (readFileSync("ports", "utf8").trim().split("\\n").length < 2) {
        assert.ok(Date.now() < deadline, "second worker did not start");
        await setTimeout(10);
      }
      assert.equal(new Set(readFileSync("ports", "utf8").trim().split("\\n")).size, 2);
      appendFileSync("finished", "done\\n");
    `);
  }
  fx.probe("collab-e2e.test.ts", `
    import { readFileSync } from "node:fs";
    assert.equal(readFileSync("finished", "utf8"), "done\\ndone\\n");
  `);
  const result = fx.run("test/tasks.test.ts", "test/new-file.test.ts", "test/collab-e2e.test.ts");
  assert.equal(result.status, 0, result.output);
});

for (const failed of ["new-file.test.ts", "collab-e2e.test.ts"]) {
  test(`failure in ${failed} preserves diagnostics and lets both phases finish`, t => {
    const fx = runnerFixture(t);
    fx.probe("new-file.test.ts");
    fx.probe("collab-e2e.test.ts");
    fx.probe(failed, 'throw Error("fixture failure");');
    const result = fx.run("test/new-file.test.ts", "test/collab-e2e.test.ts");
    assert.equal(result.status, 1);
    assert.match(result.output, /fixture failure/);
    assert.deepEqual(result.ran, ["new-file.test.ts", "collab-e2e.test.ts"]);
  });
}

test("suite selection runs only fast or e2e files and rejects unknown suites", t => {
  const fx = runnerFixture(t);
  for (const file of [...fx.files]) {
    if (file !== "new-file.test.ts" && !e2eTests.includes(join("test", file))) rmSync(join(fx.dir, file), { force: true });
  }
  fx.probe("new-file.test.ts");
  fx.probe("collab-e2e.test.ts");
  fx.probe("skill-bundle.test.ts");
  const fast = fx.run("--suite", "fast");
  assert.equal(fast.status, 0, fast.output);
  assert.deepEqual(fast.ran, ["new-file.test.ts"]);
  assert.match(fast.output, /parallel: 1 file, concurrency 2/);
  assert.match(fast.output, /serial: 0 files/);
  const e2e = fx.run("--suite", "e2e");
  assert.equal(e2e.status, 0, e2e.output);
  assert.deepEqual(e2e.ran.sort(), ["collab-e2e.test.ts", "skill-bundle.test.ts"]);
  assert.match(e2e.output, /parallel: [1-9]\d* files, concurrency 2/);
  assert.match(e2e.output, /serial: [1-9]\d* files, concurrency 1/);
  const unknown = fx.run("--suite", "smoke");
  assert.equal(unknown.status, 1, unknown.output);
  assert.match(unknown.output, /suite/);
  assert.deepEqual(unknown.ran, []);
});

test("--lcov-dir creates missing directories and keeps both phase reports", t => {
  const fx = runnerFixture(t);
  fx.probe("new-file.test.ts");
  fx.probe("collab-e2e.test.ts");
  const dir = join(fx.dir, "..", "lcov output", "nested");
  const result = fx.run("--lcov-dir", dir, "test/new-file.test.ts", "test/collab-e2e.test.ts");
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(readdirSync(dir).sort(), ["parallel.info", "serial.info"]);
  assert.deepEqual(result.ran, ["new-file.test.ts", "collab-e2e.test.ts"]);
});

test("runner preserves explicit TMPDIR and defaults POSIX runs to /var/tmp", t => {
  const fx = runnerFixture(t);
  const custom = join(fx.dir, "custom tmp");
  mkdirSync(custom);
  fx.probe("new-file.test.ts", 'appendFileSync("tmpdir", (process.env.TMPDIR ?? "") + "\\n");');
  const output = join(fx.dir, "..", "tmpdir");
  const explicit = fx.runWith({ TMPDIR: custom }, "test/new-file.test.ts");
  assert.equal(explicit.status, 0, explicit.output);
  assert.equal(readFileSync(output, "utf8").trim(), custom);
  rmSync(output);
  const fallback = fx.runWith({ TMPDIR: undefined }, "test/new-file.test.ts");
  assert.equal(fallback.status, 0, fallback.output);
  const expected = process.platform !== "win32" && varTmpUsable() ? "/var/tmp" : "";
  assert.equal(readFileSync(output, "utf8").trim(), expected);
});

test("the runner rejects stale serial entries even during a targeted run", t => {
  const fx = runnerFixture(t);
  rmSync(join(fx.dir, "collab-e2e.test.ts"));
  const result = fx.run("test/new-file.test.ts");
  assert.equal(result.status, 1);
  assert.match(result.output, /Missing serial test: test[\\/]collab-e2e.test.ts/);
});

test("mistyped paths and invalid concurrency fail before launching any file", t => {
  const fx = runnerFixture(t);
  fx.probe("new-file.test.ts");
  const missing = fx.run("test/no-such.test.ts", "test/new-file.test.ts");
  assert.equal(missing.status, 1);
  assert.match(missing.output, /no-such.test.ts/);
  assert.deepEqual(missing.ran, []);
  const invalid = runnerFixture(t, "0").run("test/collab-e2e.test.ts");
  assert.equal(invalid.status, 1);
  assert.match(invalid.output, /BOTS_TEST_CONCURRENCY/);
});

function varTmpUsable() {
  try {
    accessSync("/var/tmp", constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

test("preload honors explicit TMPDIR and applies the POSIX default", () => {
  const preload = join(PACKAGE_ROOT, "test/support/isolated-env.mjs");
  const args = ["--import", pathToFileURL(preload).href, "-e", "console.log(JSON.stringify({ tmp: process.env.TMPDIR ?? null }))"];
  const explicit = spawnSync(process.execPath, args, {
    cwd: PACKAGE_ROOT, env: { ...process.env, TMPDIR: "/custom-call-tmp" }, encoding: "utf8", timeout: 10000,
  });
  assert.ifError(explicit.error);
  assert.equal(explicit.status, 0, explicit.stderr);
  assert.deepEqual(JSON.parse(explicit.stdout.trim()), { tmp: "/custom-call-tmp" });
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.TMPDIR;
  const fallback = spawnSync(process.execPath, args, { cwd: PACKAGE_ROOT, env, encoding: "utf8", timeout: 10000 });
  assert.ifError(fallback.error);
  assert.equal(fallback.status, 0, fallback.stderr);
  const expected = process.platform !== "win32" && varTmpUsable() ? "/var/tmp" : null;
  assert.deepEqual(JSON.parse(fallback.stdout.trim()), { tmp: expected });
});

test("preload clears inherited NODE_V8_COVERAGE so child processes stop writing coverage files", t => {
  const root = temporary(t);
  const preload = join(PACKAGE_ROOT, "test/support/isolated-env.mjs");
  const probe = join(root, "probe.mjs");
  writeFileSync(probe, `
    import { spawnSync } from "node:child_process";
    const child = spawnSync(process.execPath, ["-e", "console.log(JSON.stringify(process.env.NODE_V8_COVERAGE ?? null))"], { encoding: "utf8" });
    if (child.status !== 0) throw new Error(child.stderr);
    console.log(JSON.stringify({ self: process.env.NODE_V8_COVERAGE ?? null, child: JSON.parse(child.stdout.trim()) }));
  `);
  const coverageDir = join(root, "coverage");
  mkdirSync(coverageDir);
  const args = ["--import", pathToFileURL(preload).href, probe];
  const inherited = spawnSync(process.execPath, args, {
    cwd: root, env: { ...process.env, NODE_V8_COVERAGE: coverageDir }, encoding: "utf8", timeout: 15000,
  });
  assert.ifError(inherited.error);
  assert.equal(inherited.status, 0, inherited.stderr);
  assert.deepEqual(JSON.parse(inherited.stdout.trim()), { self: null, child: null });
  assert.deepEqual(readdirSync(coverageDir).filter(name => name.endsWith(".json")).length, 1);
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.NODE_V8_COVERAGE;
  const unset = spawnSync(process.execPath, args, { cwd: root, env, encoding: "utf8", timeout: 15000 });
  assert.ifError(unset.error);
  assert.equal(unset.status, 0, unset.stderr);
  assert.deepEqual(JSON.parse(unset.stdout.trim()), { self: null, child: null });
});

test("preload clears inherited hc terminal identity and isolates the board port", () => {
  const preload = join(PACKAGE_ROOT, "test/support/isolated-env.mjs");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HC_TERMINAL_ID: "t-inherited",
    HC_SCOPE: "scope-inherited",
    BOTS_BOARD_PORT: "4317",
    HB_TEST_SENTINEL: "kept",
  };
  const result = spawnSync(process.execPath, ["--import", pathToFileURL(preload).href, "-e",
    "console.log(JSON.stringify({hc:process.env.HC_TERMINAL_ID??null,scope:process.env.HC_SCOPE??null,port:process.env.BOTS_BOARD_PORT??null,kept:process.env.HB_TEST_SENTINEL}))"
  ], { cwd: PACKAGE_ROOT, env, encoding: "utf8", timeout: 10000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout.trim());
  assert.equal(parsed.hc, null);
  assert.equal(parsed.scope, null);
  assert.equal(parsed.kept, "kept");
  const port = Number(parsed.port);
  assert.ok(Number.isInteger(port) && port >= 20000 && port <= 59999 && port !== 4317, parsed.port);
});
