import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const skillSource = join(PACKAGE_ROOT, "skills", "herdr-bots");
const skillVersion = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version as string;

function cleanEnv(home: string, extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== "string") continue;
    if (/^(BOTS_|HC_|HERDR_BOTS_|NODE_|npm_|MISE_)/i.test(key)) continue;
    if (key === "PATH" || key === "HOME" || key === "USERPROFILE") continue;
    env[key] = value;
  }
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    BOTS_BOARD_PORT: String(20000 + process.pid % 12000),
    ...extra,
  };
}

test("packaged split skill runs from an external zero-node_modules copy and lightweight commands skip heavy chunks", t => {
  const root = mkdtempSync(join(tmpdir(), "hb-split-lazy-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const skill = join(root, "external skill");
  cpSync(skillSource, skill, { recursive: true });
  assert.equal(existsSync(join(skill, "node_modules")), false, "external skill copy must not need node_modules");
  const workspace = join(root, "workspace");
  mkdirSync(workspace, { recursive: true });

  const entry = join(skill, "scripts", "bots.mjs");
  const chunksDir = join(skill, "scripts", "chunks");
  assert.equal(existsSync(entry), true);
  assert.equal(existsSync(chunksDir), true);
  const chunkNames = readdirSync(chunksDir).filter(name => name.endsWith(".mjs")).sort();
  assert.ok(chunkNames.length >= 3, `expected split chunks, got ${chunkNames.length}`);
  const BASELINE_BUNDLE_BYTES = 748209;
  const entryBytes = statSync(entry).size;
  const chunkSizes = chunkNames.map(name => statSync(join(chunksDir, name)).size);
  assert.ok(entryBytes < BASELINE_BUNDLE_BYTES * 0.6,
    `bots.mjs must shrink substantially from ${BASELINE_BUNDLE_BYTES} bytes, got ${entryBytes}`);
  assert.ok(entryBytes < 450_000, `bots.mjs entry should stay lean, got ${entryBytes} bytes`);
  assert.ok(Math.max(...chunkSizes) < 900_000,
    `largest lazy chunk should stay well below 1 MiB, got ${Math.max(...chunkSizes)} bytes`);

  const heavyNames = new Set<string>();
  for (const name of chunkNames) {
    const source = readFileSync(join(chunksDir, name), "utf8");
    const isTui = source.includes("BoardTuiApp");
    const isServer = source.includes("createBoardServer");
    if (isTui || isServer) heavyNames.add(name);
  }
  assert.ok(heavyNames.size >= 2, `expected tui and server heavy chunks; got ${[...heavyNames].join(", ")}`);

  const logFile = join(root, "load.log");
  const hook = join(root, "load-log.mjs");
  writeFileSync(logFile, "", "utf8");
  writeFileSync(hook, [
    'import { appendFileSync } from "node:fs";',
    'import { registerHooks } from "node:module";',
    'registerHooks({',
    '  load(url, context, nextLoad) {',
    '    if (process.env.BOTS_TEST_LOAD_LOG) {',
    '      appendFileSync(process.env.BOTS_TEST_LOAD_LOG, url + "\\n");',
    '    }',
    '    return nextLoad(url, context);',
    '  },',
    '});',
  ].join("\n"), "utf8");
  const baseEnv = cleanEnv(root, {
    BOTS_TEST_LOAD_LOG: logFile, TMPDIR: root, TMP: root, TEMP: root, PATH: workspace,
  });
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", hook, entry, ...args], {
    cwd: workspace, env: baseEnv, encoding: "utf8", timeout: 30000,
  });
  const resetLog = (): void => writeFileSync(logFile, "", "utf8");
  const loadedModules = (): string[] => readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean)
    .map(line => line.slice(line.lastIndexOf("/") + 1));
  const assertNoHeavy = (command: string): void => {
    const modules = loadedModules();
    assert.ok(modules.includes("bots.mjs"), `expected the load hook to observe the entry for ${command}`);
    for (const name of modules) {
      assert.notEqual(name, "node:readline", `${command} must not load interactive configuration prompts`);
      assert.notEqual(name, "node:string_decoder", `${command} must not load the hc framed client or attach sessions`);
      assert.equal(heavyNames.has(name), false, `${command} must not load heavy chunk ${name}`);
    }
  };

  resetLog();
  let result = run(["--help"]);
  assert.equal(result.status, 0, result.stderr);
  assertNoHeavy("bots --help");

  resetLog();
  result = run(["--version"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), skillVersion);
  assertNoHeavy("bots --version");

  resetLog();
  result = run(["setup", "--home", workspace, "--with-implementer", "--ignore-repos", "--json"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).home, workspace);
  assertNoHeavy("bots setup");

  resetLog();
  result = run(["doctor", "--home", workspace, "--json"]);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /ERR_MODULE_NOT_FOUND|Cannot find module/);
  const doctorReport = JSON.parse(result.stdout) as { ok?: boolean; checks?: unknown[] };
  assert.equal(typeof doctorReport.ok, "boolean");
  assert.ok(Array.isArray(doctorReport.checks) && doctorReport.checks.length > 0);
  assertNoHeavy("bots doctor");

  for (const flags of [[], ["--no-board"]]) {
    resetLog();
    result = run(["resolve", "implementer", "--home", workspace, "--cwd", workspace, ...flags, "--json"]);
    assert.equal(result.status, 0, `resolve failed: ${result.stderr}\n${result.stdout}`);
    const plan = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(typeof plan.bot, "object");
    assertNoHeavy(["bots resolve", ...flags].join(" "));
  }

  assert.deepEqual(chunkNames.filter((_, index) => chunkSizes[index] === 0), [], "unexpected empty chunks");

  for (const name of chunkNames) {
    const chunkPath = join(chunksDir, name);
    const imported = spawnSync(process.execPath, [
      "--input-type=module", "-e", `await import(${JSON.stringify(chunkPath)});`,
    ], { cwd: workspace, env: baseEnv, encoding: "utf8", timeout: 30000 });
    assert.equal(imported.status, 0, `external copy chunk ${name} failed to resolve: ${imported.stderr}`);
  }
});
