import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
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

test("npm test preloads the isolated environment before running test files", () => {
  const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"));
  assert.match(pkg.scripts.test, /--import(?:=|\s+)\.\/test\/support\/isolated-env\.mjs/);
  assert.match(pkg.scripts.test, /node .*--test test\/\*\.test\.ts/);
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
