import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const entry = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const skillSource = join(PACKAGE_ROOT, "skills", "herdr-bots");
const rootPackage = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"));
const rootVersion = rootPackage.version as string;

function findNpmCli(): string {
  const candidates: string[] = [];
  const execDir = dirname(process.execPath);
  const realDir = dirname(realpathSync(process.execPath));
  if (process.env.npm_execpath && process.env.npm_execpath.endsWith(".js") && existsSync(process.env.npm_execpath)) {
    candidates.push(process.env.npm_execpath);
  }
  for (const dir of [execDir, realDir]) {
    candidates.push(join(dir, "node_modules", "npm", "bin", "npm-cli.js"));
    candidates.push(join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"));
  }
  const found = candidates.find(candidate => existsSync(candidate));
  if (!found) throw new Error(`npm-cli.js not found; tried:\n${candidates.join("\n")}`);
  return found;
}

const npmCli = findNpmCli();
const npxCli = join(dirname(npmCli), "npx-cli.js");

function nodeOptionArg(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function cleanPath() {
  const nodeDir = dirname(process.execPath);
  if (process.platform === "win32") {
    const root = process.env.SystemRoot ?? "C:\\Windows";
    return [nodeDir, join(root, "System32"), root].join(delimiter);
  }
  return [nodeDir, "/usr/bin", "/bin"].join(delimiter);
}

function sandbox(t: TestContext) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "hb-entry-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const home = join(base, "home");
  const cache = join(base, "npm cache");
  const temp = join(base, "temp");
  for (const dir of [home, cache, temp]) mkdirSync(dir, { recursive: true });
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(npm_config_|npm_package_|npm_lifecycle_|BOTS_|HERDR_|NODE_OPTIONS|NODE_PATH)/i.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_CACHE_HOME: join(home, ".cache"),
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    npm_config_cache: cache,
    npm_config_userconfig: join(home, ".npmrc"),
    npm_config_globalconfig: join(base, "globalnpmrc"),
    npm_config_offline: "true",
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
    npm_config_registry: "http://127.0.0.1:9",
    npm_config_loglevel: "error",
    PATH: cleanPath(),
  });
  const traceDir = join(base, "trace preload");
  mkdirSync(traceDir, { recursive: true });
  const tracer = join(traceDir, "tracer.cjs");
  assert.match(tracer, / /);
  writeFileSync(tracer, String.raw`
const fs = require("node:fs");
try {
  const arg = process.argv[1];
  if (arg && /(^|[\\/])bots(\.mjs)?$/.test(arg)) {
    let real;
    try { real = fs.realpathSync(arg); } catch (error) { real = "ERR:" + error.code; }
    fs.appendFileSync(process.env.HB_ENTRY_TRACE, JSON.stringify({ argv1: arg, real }) + "\n");
  }
} catch {}
`.trimStart(), "utf8");
  function traceEnv(log: string) {
    writeFileSync(log, "", "utf8");
    return {
      ...env,
      NODE_OPTIONS: `--require ${nodeOptionArg(tracer)}`,
      HB_ENTRY_TRACE: log,
    };
  }
  function traces(log: string) {
    return readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line) as {
      argv1: string;
      real: string;
    });
  }
  function run(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(command, args, {
      cwd: options.cwd ?? PACKAGE_ROOT,
      env: options.env ?? env,
      encoding: "utf8",
      timeout: 120000,
    });
  }
  return { base, home, cache, env, tracer, traceEnv, traces, run };
}

test("root package and lockfile route bin and script entries through the built Skill", () => {
  const lock = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package-lock.json"), "utf8"));
  assert.deepEqual(rootPackage.bin, { bots: "./skills/herdr-bots/scripts/bots.mjs" });
  assert.equal(rootPackage.scripts.bots, "node ./skills/herdr-bots/scripts/bots.mjs");
  assert.ok(rootPackage.files.includes("skills/"));
  assert.equal(rootPackage.files.some((file: string) => file === "bin/" || file.startsWith("bin/")), false);
  assert.equal(lock.packages[""].bin.bots, "skills/herdr-bots/scripts/bots.mjs");
  assert.equal(existsSync(join(PACKAGE_ROOT, "bin")), false, "legacy root bin directory must stay removed");
  assert.equal(existsSync(entry), true);
  const skillPackage = JSON.parse(readFileSync(join(skillSource, "package.json"), "utf8"));
  assert.equal(skillPackage.version, rootVersion);
  assert.deepEqual(skillPackage.bin, { bots: "./scripts/bots.mjs" });
});

test("direct Node and an independent packaged Skill copy report the root version from their own entry", t => {
  const sb = sandbox(t);
  const log = join(sb.base, "direct.log");
  const direct = sb.run(process.execPath, [entry, "--version"], { env: sb.traceEnv(log) });
  assert.equal(direct.status, 0, direct.stderr);
  assert.equal(direct.stdout.trim(), rootVersion);
  assert.deepEqual(sb.traces(log).map((row) => row.real), [realpathSync(entry)]);

  const copyParent = join(sb.base, "独立 copy 中文 100% %pair%");
  const copySkill = join(copyParent, "herdr-bots");
  const project = join(sb.base, "empty project");
  mkdirSync(copyParent, { recursive: true });
  mkdirSync(project, { recursive: true });
  cpSync(skillSource, copySkill, { recursive: true });
  const copyEntry = join(copySkill, "scripts", "bots.mjs");
  const copyLog = join(sb.base, "copy.log");
  const copied = sb.run(process.execPath, [copyEntry, "--version"], {
    cwd: project,
    env: sb.traceEnv(copyLog),
  });
  assert.equal(copied.status, 0, copied.stderr);
  assert.equal(copied.stdout.trim(), rootVersion);
  assert.deepEqual(sb.traces(copyLog).map((row) => row.real), [realpathSync(copyEntry)]);
  assert.notEqual(realpathSync(copyEntry), realpathSync(entry));
});

test("npm run bots resolves the root script to the packaged Skill entry", t => {
  const sb = sandbox(t);
  const log = join(sb.base, "npm-run.log");
  const result = sb.run(process.execPath, [npmCli, "run", "bots", "--", "--version"], {
    cwd: PACKAGE_ROOT,
    env: sb.traceEnv(log),
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stdout.trimEnd().split(/\r?\n/).pop(), rootVersion);
  const rows = sb.traces(log);
  assert.ok(rows.length >= 1, result.stdout + result.stderr);
  assert.ok(rows.every((row) => row.real === realpathSync(entry)), JSON.stringify(rows));
});

test("local npx reuses an existing cache and resolves an isolated new cache to the packaged Skill entry", t => {
  const sb = sandbox(t);
  assert.equal(existsSync(npxCli), true, `missing ${npxCli}`);
  const args = [npxCli, "--offline", "--no", "--ignore-scripts", "bots", "--version"];

  // First run creates a local npx cache; the next run reuses that existing cache.
  const firstLog = join(sb.base, "npx-first.log");
  const first = sb.run(process.execPath, args, { env: sb.traceEnv(firstLog) });
  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.equal(first.stdout.trim(), rootVersion);
  const firstRows = sb.traces(firstLog);
  assert.ok(firstRows.length >= 1, first.stdout + first.stderr);
  assert.ok(firstRows.every((row) => row.real === realpathSync(entry)), JSON.stringify(firstRows));
  const cacheRoots = readdirSync(join(sb.cache, "_npx"));
  assert.equal(cacheRoots.length, 1);
  const npxBin = firstRows.at(-1)!.argv1;
  assert.ok(npxBin.startsWith(join(sb.cache, "_npx")), npxBin);
  if (process.platform !== "win32") assert.equal(lstatSync(npxBin).isSymbolicLink(), true);

  const reuseLog = join(sb.base, "npx-reuse.log");
  const reuse = sb.run(process.execPath, args, { env: sb.traceEnv(reuseLog) });
  assert.equal(reuse.status, 0, reuse.stderr || reuse.stdout);
  assert.equal(reuse.stdout.trim(), rootVersion);
  const reuseRows = sb.traces(reuseLog);
  assert.ok(reuseRows.length >= 1, reuse.stdout + reuse.stderr);
  assert.ok(reuseRows.every((row) => row.real === realpathSync(entry)), JSON.stringify(reuseRows));
  assert.equal(reuseRows.at(-1)!.argv1, npxBin, "reusing an existing cache must resolve through the same cached bin path");
  assert.equal(readdirSync(join(sb.cache, "_npx")).length, 1, "reusing an existing cache must not create another cache root");

  // A second isolated npm cache takes the fresh-cache path and resolves the same packaged entry.
  const isolatedCache = join(sb.base, "isolated cache");
  mkdirSync(isolatedCache, { recursive: true });
  const isolatedLog = join(sb.base, "npx-isolated.log");
  const isolated = sb.run(process.execPath, args, {
    env: { ...sb.traceEnv(isolatedLog), npm_config_cache: isolatedCache },
  });
  assert.equal(isolated.status, 0, isolated.stderr || isolated.stdout);
  assert.equal(isolated.stdout.trim(), rootVersion);
  const isolatedRows = sb.traces(isolatedLog);
  assert.ok(isolatedRows.length >= 1, isolated.stdout + isolated.stderr);
  assert.ok(isolatedRows.every((row) => row.real === realpathSync(entry)), JSON.stringify(isolatedRows));
  const isolatedBin = isolatedRows.at(-1)!.argv1;
  assert.ok(isolatedBin.startsWith(join(isolatedCache, "_npx")), isolatedBin);
  assert.notEqual(isolatedBin, npxBin);
});
