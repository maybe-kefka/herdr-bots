import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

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
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-split-lazy-")));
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
  assert.ok(chunkNames.length > 0, "bots must keep interactive prompts lazy");
  // P2 (11d8ba4) shipped a 276672-byte entry plus 484619 bytes of chunks.
  const baselineBytes = 761291;
  const baselineColdBytes = 488314;
  const entryBytes = statSync(entry).size;
  const chunkSizes = chunkNames.map(name => statSync(join(chunksDir, name)).size);
  const totalBytes = entryBytes + chunkSizes.reduce((sum, size) => sum + size, 0);
  assert.ok(totalBytes < baselineBytes * 0.6, `bots distribution grew to ${totalBytes} bytes`);
  t.diagnostic(`bots.mjs: ${entryBytes} bytes, ${totalBytes} including chunks`);

  const board = join(skill, "scripts", "board.mjs");
  const boardDir = join(skill, "scripts", "board-chunks");
  const boardChunks = readdirSync(boardDir).filter(name => name.endsWith(".mjs"));
  for (const prefix of ["server-", "tui-"]) assert.ok(boardChunks.some(name => name.startsWith(prefix)));
  const boardSizes = boardChunks.map(name => statSync(join(boardDir, name)).size);
  assert.ok(boardSizes.every(size => size > 0 && size < 900_000));
  const boardBytes = statSync(board).size;
  const boardTotal = boardSizes.reduce((sum, size) => sum + size, boardBytes);
  t.diagnostic(`board.mjs: ${boardBytes} bytes, ${boardTotal} including chunks`);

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
  const loadedModules = (): string[] => readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean);
  const assertNoHeavy = (command: string): void => {
    const modules = new Set(loadedModules());
    assert.ok(modules.has(pathToFileURL(entry).href), `expected the load hook to observe the entry for ${command}`);
    let bytes = 0;
    for (const url of modules) {
      assert.notEqual(url, "node:readline", `${command} must not load interactive configuration prompts`);
      assert.notEqual(url, "node:string_decoder", `${command} must not load the hc framed client or attach sessions`);
      assert.doesNotMatch(url, /\/(?:board\.mjs|board-chunks\/|assets\/board\/)/, command);
      if (url.startsWith("file:")) bytes += statSync(fileURLToPath(url)).size;
    }
    if (command === "bots --version") assert.ok(bytes < baselineColdBytes * 0.75, `cold start loaded ${bytes} bytes`);
    t.diagnostic(`${command} loaded ${bytes} bytes and no Board modules`);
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

  resetLog();
  result = run(["resolve", "implementer", "--home", workspace, "--cwd", workspace, "--json"]);
  assert.equal(result.status, 0, `resolve failed: ${result.stderr}\n${result.stdout}`);
  assert.equal(typeof JSON.parse(result.stdout).bot, "object");
  assertNoHeavy("bots resolve");

  resetLog();
  result = spawnSync(process.execPath, ["--import", hook, board, "--help"], {
    cwd: workspace, env: baseEnv, encoding: "utf8", timeout: 30_000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(loadedModules().includes(pathToFileURL(board).href));
  for (const url of loadedModules()) assert.doesNotMatch(url, /\/(?:bots\.mjs|chunks\/|board-chunks\/(?:server|tui)-)/);

  assert.deepEqual(chunkNames.filter((_, index) => chunkSizes[index] === 0), [], "unexpected empty chunks");

  for (const chunkPath of [...chunkNames.map(name => join(chunksDir, name)), ...boardChunks.map(name => join(boardDir, name))]) {
    const imported = spawnSync(process.execPath, [
      "--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(chunkPath).href)});`,
    ], { cwd: workspace, env: baseEnv, encoding: "utf8", timeout: 30000 });
    assert.equal(imported.status, 0, `external copy chunk ${chunkPath} failed to resolve: ${imported.stderr}`);
  }
});
