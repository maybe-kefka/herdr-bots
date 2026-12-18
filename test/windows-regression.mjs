#!/usr/bin/env node
// Isolated Windows regression for W1-W3 of the global-install-win round.
// Runs only in a temporary sandbox with isolated HOME/USERPROFILE/LOCALAPPDATA/APPDATA/TEMP/PATH
// and never changes the caller's persistent environment, PATH, or console code page.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync, copyFileSync, cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync,
  rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CN = "\u4e2d\u6587";
const TRICKY = `${CN} 100% %pair%`;
const WINDOWS_HELPER = "herdr-bots-launcher.ps1";
const FIXTURE_VERSION = "0.1.0-fixture";
const FIXTURE_CLI = `#!/usr/bin/env node
import process from "node:process";
import { writeFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--version") {
  process.stdout.write("${FIXTURE_VERSION}\\n");
  process.exit(0);
}
if (args[0] === "fail") {
  process.exit(Number(args[1] ?? 1));
}
if (args[0] === "write") {
  writeFileSync(args[1], String(process.pid));
  process.stdout.write("written\\n");
  process.exit(0);
}
process.stdout.write(JSON.stringify({
  args,
  cwd: process.cwd(),
  env: {
    pair: process.env.pair,
    HOME: process.env.HOME,
    USERPROFILE: process.env.USERPROFILE,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    HERDR_BOTS_PROBE: process.env.HERDR_BOTS_PROBE,
  },
}) + "\\n");
`;
const RUNTIME_AGENT = `import { writeFileSync } from "node:fs";
writeFileSync(process.env.HB_AGENT_OUT, JSON.stringify({
  cwd: process.cwd(),
  argv: process.argv.slice(2),
  pair: process.env.pair,
}));
`;

const __filename = fileURLToPath(import.meta.url);
const defaultRepo = resolve(dirname(__filename), "..");
const originalTemp = tmpdir();

function usage() {
  return [
    "Usage: node test/windows-regression.mjs [--repo <candidate-repo>] [--evidence-dir <dir>] [--keep-sandbox]",
    "",
    "Prerequisites: Windows 10/11, Node.js >= 20 on PATH, Windows PowerShell 5.1, packaged skill",
    "skills/herdr-bots/scripts/{install.mjs,bots.mjs} present in the candidate repo.",
    "Default evidence directory: <TEMP>/herdr-bots-win-regression-evidence",
  ].join("\n");
}

function parseOptions(argv) {
  const options = { repo: defaultRepo, evidenceDir: null, keepSandbox: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--repo") {
      const value = argv[++i];
      if (!value) throw new Error("missing value for --repo");
      options.repo = resolve(value);
    } else if (arg === "--evidence-dir") {
      const value = argv[++i];
      if (!value) throw new Error("missing value for --evidence-dir");
      options.evidenceDir = resolve(value);
    } else if (arg === "--keep-sandbox") options.keepSandbox = true;
    else throw new Error(`unknown option: ${arg}`);
  }
  return options;
}

let options;
try {
  options = parseOptions(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  console.error(usage());
  process.exit(2);
}
if (options.help) {
  console.log(usage());
  process.exit(0);
}
if (process.platform !== "win32") {
  console.error("windows-regression.mjs must be executed on real Windows (cmd.exe + Windows PowerShell 5.1).");
  process.exit(2);
}

const repo = options.repo;
const packagedSkill = join(repo, "skills", "herdr-bots");
const evidenceDir = options.evidenceDir ?? join(originalTemp, "herdr-bots-win-regression-evidence");
const logsDir = join(evidenceDir, "logs");
const systemRoot = process.env.SystemRoot || "C:\\Windows";
const cmdExe = join(systemRoot, "System32", "cmd.exe");
const powershellExe = join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");

rmSync(logsDir, { recursive: true, force: true });
mkdirSync(logsDir, { recursive: true });
writeFileSync(join(evidenceDir, "transcript.log"), "", "utf8");

const startedAt = new Date().toISOString();
const steps = [];
let commandSeq = 0;
let consoleCodePage = 0;
let psVersion = "";
let expectedVersion = "";
let sandboxBase = "";
let sandbox = "";
let childEnv = null;
let fixtureNode = "";
let nodeDir = "";
let paths = null;

function logLine(line) {
  const text = `${line}\n`;
  appendFileSync(join(evidenceDir, "transcript.log"), text, "utf8");
  process.stdout.write(`${line}\n`);
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function samePath(a, b) {
  return resolve(a).toLowerCase() === resolve(b).toLowerCase();
}

function makeEnv(homeDir, tempPath, pathPrefixes) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(HERDR_BOTS_|BOTS_)/i.test(key)) delete env[key];
  }
  env.HOME = homeDir;
  env.USERPROFILE = homeDir;
  env.LOCALAPPDATA = join(homeDir, "AppData", "Local");
  env.APPDATA = join(homeDir, "AppData", "Roaming");
  env.TEMP = tempPath;
  env.TMP = tempPath;
  // Keep pair undefined by default so literal %pair% paths survive the host shell; W2 defines it explicitly.
  delete env.pair;
  env.ComSpec = cmdExe;
  env.PATH = [
    ...pathPrefixes,
    join(systemRoot, "System32"),
    join(systemRoot, "System32", "WindowsPowerShell", "v1.0"),
    join(systemRoot, "System32", "Wbem"),
    systemRoot,
  ].join(";");
  return env;
}

function withPath(baseEnv, prefixes) {
  return { ...baseEnv, PATH: [...prefixes, baseEnv.PATH].join(";") };
}

function invoke(label, file, args, callOptions = {}) {
  commandSeq += 1;
  const safeLabel = label.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 70);
  const id = `${String(commandSeq).padStart(3, "0")}-${safeLabel}`;
  const cwd = callOptions.cwd ?? sandbox;
  const env = callOptions.env ?? childEnv;
  const result = spawnSync(file, args ?? [], {
    cwd,
    env,
    input: callOptions.input,
    timeout: callOptions.timeout ?? 120000,
    maxBuffer: 32 * 1024 * 1024,
    windowsVerbatimArguments: Boolean(callOptions.verbatim),
    encoding: null,
  });
  const stdoutBuf = result.stdout ? Buffer.from(result.stdout) : Buffer.alloc(0);
  const stderrBuf = result.stderr ? Buffer.from(result.stderr) : Buffer.alloc(0);
  const record = {
    id,
    label,
    file,
    args: args ?? [],
    cwd,
    status: result.status,
    signal: result.signal ?? null,
    error: result.error ? String(result.error.message ?? result.error) : null,
    stdout: stdoutBuf.toString("utf8"),
    stderr: stderrBuf.toString("utf8"),
  };
  writeFileSync(join(logsDir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  logLine(`[${id}] status=${record.status}${record.error ? ` error=${record.error}` : ""} file=${file}`);
  return { ...record, stdoutBuf, stderrBuf };
}

function runNode(label, args, callOptions = {}) {
  return invoke(label, callOptions.nodePath ?? fixtureNode, args, callOptions);
}

function runCmd(label, command, callOptions = {}) {
  return invoke(label, cmdExe, ["/d", "/s", "/c", command], { ...callOptions, verbatim: true });
}

function runPowerShell(label, scriptText, callOptions = {}) {
  const encoded = Buffer.from(scriptText, "utf16le").toString("base64");
  return invoke(label, powershellExe, [
    "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded,
  ], callOptions);
}

function expectStatus(result, status, message) {
  if (result.error) throw new Error(`${message}: spawn error ${result.error}`);
  if (result.status !== status) {
    throw new Error(`${message}: expected exit ${status}, got ${result.status}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
  }
  return result;
}

function expectOk(result, message) {
  return expectStatus(result, 0, message);
}

function parseCodePage(output) {
  const match = /\b(\d{3,5})\b/.exec(output);
  return match ? Number(match[1]) : null;
}

function step(id, fn) {
  logLine(`\n=== STEP ${id} ===`);
  try {
    fn();
    steps.push({ id, status: "pass" });
    logLine(`PASS ${id}`);
    console.log(`PASS ${id}`);
  } catch (err) {
    const message = err && err.stack ? err.stack : String(err);
    steps.push({ id, status: "fail", error: message });
    logLine(`FAIL ${id}: ${message}`);
    console.error(`FAIL ${id}: ${err && err.message ? err.message : String(err)}`);
  }
}

function makeSkillCopy(name, parentRoot = sandbox) {
  const parent = join(parentRoot, `${name} ${TRICKY}`);
  const dir = join(parent, "herdr-bots");
  mkdirSync(parent, { recursive: true });
  cpSync(packagedSkill, dir, { recursive: true });
  return dir;
}

function makeFixtureSkill(name) {
  const dir = makeSkillCopy(name);
  writeFileSync(join(dir, "scripts", "bots.mjs"), FIXTURE_CLI, "utf8");
  return dir;
}

function psQuote(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

function cmdQuote(value) {
  return `"${value}"`;
}

function cmdBatchCommand(binExpr, argsText = "") {
  return `""${binExpr}\\bots.cmd"${argsText ? ` ${argsText}` : ""}"`;
}

function cmdFileCommand(fileExpr) {
  return `""${fileExpr}""`;
}

function writeBatchFile(filePath, content, env) {
  mkdirSync(dirname(filePath), { recursive: true });
  const script = [
    "$cp = [int]$env:HB_WRITE_CP",
    "if ($cp -eq 65001) { $enc = New-Object System.Text.UTF8Encoding($false) } else { $enc = [Text.Encoding]::GetEncoding($cp) }",
    "$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:HB_WRITE_B64))",
    "[IO.File]::WriteAllText($env:HB_WRITE_PATH, $text, $enc)",
    "$back = [IO.File]::ReadAllText($env:HB_WRITE_PATH, $enc)",
    "if ($back -ne $text) { Write-Output 'ROUNDTRIP_MISMATCH'; exit 3 }",
    "Write-Output 'WRITE_OK'",
    "exit 0",
  ].join("\n");
  const result = runPowerShell("write-batch-file", script, {
    env: {
      ...env,
      HB_WRITE_CP: String(consoleCodePage),
      HB_WRITE_PATH: filePath,
      HB_WRITE_B64: Buffer.from(content, "utf8").toString("base64"),
    },
  });
  if (result.status !== 0) {
    throw new Error(
      `could not encode .cmd hint file for console code page ${consoleCodePage}: exit ${result.status} ` +
        `stdout=${result.stdout.trim()} stderr=${result.stderr.trim()}`
    );
  }
}

function parseProbe(result, label) {
  expectOk(result, label);
  let data;
  try {
    data = JSON.parse(result.stdout.trim());
  } catch (err) {
    throw new Error(`${label}: fixture stdout is not JSON: ${err.message}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
  }
  return data;
}

function expectProbe(result, label, expectedArgs, probeCwd, env) {
  const data = parseProbe(result, label);
  expect(
    JSON.stringify(data.args) === JSON.stringify(expectedArgs),
    `${label}: argv mismatch\nactual=${JSON.stringify(data.args)}\nexpected=${JSON.stringify(expectedArgs)}`
  );
  expect(samePath(data.cwd, probeCwd), `${label}: cwd mismatch actual=${data.cwd} expected=${probeCwd}`);
  expect(data.env.pair === env.pair, `${label}: pair env mismatch actual=${data.env.pair}`);
  expect(data.env.HOME && samePath(data.env.HOME, env.HOME), `${label}: HOME env mismatch actual=${data.env.HOME}`);
  expect(data.env.USERPROFILE && samePath(data.env.USERPROFILE, env.USERPROFILE),
    `${label}: USERPROFILE env mismatch actual=${data.env.USERPROFILE}`);
  expect(data.env.LOCALAPPDATA && samePath(data.env.LOCALAPPDATA, env.LOCALAPPDATA),
    `${label}: LOCALAPPDATA env mismatch actual=${data.env.LOCALAPPDATA}`);
  return data;
}

function parseHints(stdout) {
  const lines = stdout.split(/\r?\n/);
  const pick = (label) => {
    const prefix = `${label}: `;
    const matches = lines.filter(line => line.startsWith(prefix)).map(line => line.slice(prefix.length));
    expect(matches.length === 1, `expected exactly one "${label}" hint line, got ${matches.length}\n${stdout}`);
    return matches[0];
  };
  return {
    cmdPrompt: { update: pick("Update (cmd)"), uninstall: pick("Uninstall (cmd)") },
    cmdFile: { update: pick("Update (.cmd file)"), uninstall: pick("Uninstall (.cmd file)") },
    powershell: { update: pick("Update (PowerShell)"), uninstall: pick("Uninstall (PowerShell)") },
  };
}

const EXPECTED_PROBE_ARGS = [
  "probe", "arg with spaces", `${CN} param`, "a & b", "pipe | amp", "bang ! x", "percent%single x",
  "semi ; colon", "paren ( x )", "apostrophe's",
];

function run() {
  expect(existsSync(packagedSkill), `packaged skill missing at ${packagedSkill}`);
  for (const rel of ["scripts/install.mjs", "scripts/bots.mjs", "SKILL.md", "references", "scripts/adapters", "scripts/assets"]) {
    expect(existsSync(join(packagedSkill, rel)), `packaged skill is missing ${rel}`);
  }
  expect(existsSync(cmdExe), `cmd.exe missing at ${cmdExe}`);
  expect(existsSync(powershellExe), `Windows PowerShell 5.1 missing at ${powershellExe}`);
  expectedVersion = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version;

  sandboxBase = mkdtempSync(join(originalTemp, "hb-win-reg-"));
  sandbox = join(sandboxBase, `sandbox ${TRICKY}`);
  paths = {
    home: join(sandbox, `home ${TRICKY}`),
    temp: join(sandbox, `temp ${TRICKY}`),
    userHome: join(sandbox, `home ${TRICKY}`),
  };
  mkdirSync(sandbox, { recursive: true });
  mkdirSync(paths.home, { recursive: true });
  mkdirSync(paths.temp, { recursive: true });
  mkdirSync(join(paths.home, "AppData", "Local"), { recursive: true });
  mkdirSync(join(paths.home, "AppData", "Roaming"), { recursive: true });

  nodeDir = join(sandbox, `node tools ${TRICKY}`);
  mkdirSync(nodeDir, { recursive: true });
  fixtureNode = join(nodeDir, basename(process.execPath));
  try {
    linkSync(process.execPath, fixtureNode);
  } catch {
    copyFileSync(process.execPath, fixtureNode);
  }
  const nodeCheck = invoke("fixture-node-version", fixtureNode, ["--version"], { env: process.env });
  expectOk(nodeCheck, "copied/linked Node executable did not run");
  childEnv = makeEnv(paths.home, paths.temp, [nodeDir]);

  step("environment", () => {
    const versionResult = runPowerShell("powershell-version", "Write-Output $PSVersionTable.PSVersion.ToString()", { env: process.env });
    expectOk(versionResult, "Windows PowerShell version check failed");
    psVersion = versionResult.stdout.trim().split(/\r?\n/).pop().trim();
    expect(/^5\./.test(psVersion), `Windows PowerShell 5.1 required, got ${psVersion}`);
    const chcpResult = runCmd("chcp-before", "chcp", { env: process.env, cwd: process.cwd() });
    expectOk(chcpResult, "chcp failed");
    consoleCodePage = parseCodePage(chcpResult.stdout);
    expect(Boolean(consoleCodePage), `could not read cmd code page from: ${chcpResult.stdout}`);
    logLine(`node=${process.version} powershell=${psVersion} cmdCodePage=${consoleCodePage} packageVersion=${expectedVersion}`);
  });

  step("w1-global-launchers", () => {
    const fixtureSkill = makeFixtureSkill("w1 global fixture");
    const bin = join(sandbox, `w1 bin ${TRICKY}`);
    const install = runNode("w1-global-install", [join(fixtureSkill, "scripts", "install.mjs"), "--global", "--bin-dir", bin], { cwd: sandbox });
    expectOk(install, "global fixture install failed");
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(existsSync(join(bin, name)), `missing installed launcher ${name}`);
    }
    const cmdContent = readFileSync(join(bin, "bots.cmd"), "utf8");
    expect(/^[\x00-\x7F]*$/.test(cmdContent), "bots.cmd contains non-ASCII bytes");
    expect(cmdContent.includes(`%~dp0${WINDOWS_HELPER}`), "bots.cmd does not call the local helper");
    expect(cmdContent.includes("%* & exit /b"), "bots.cmd lacks single-line exit /b structure");
    const helperContent = readFileSync(join(bin, WINDOWS_HELPER), "utf8");
    expect(/^[\x00-\x7F]*$/.test(helperContent), "helper script contains non-ASCII bytes");
    expect(helperContent.includes(Buffer.from(fixtureNode, "utf8").toString("base64")), "helper does not encode node path");
    const dataRoot = join(paths.home, "AppData", "Local", "herdr-bots", "global");
    const manifest = JSON.parse(readFileSync(join(dataRoot, "manifest.json"), "utf8"));
    const entries = manifest.bins[bin].entries;
    expect(entries.some(entry => entry.name === WINDOWS_HELPER), "manifest lacks helper ownership entry");

    const explicitEnv = { ...childEnv, HB_BIN: bin, HERDR_BOTS_PROBE: "probe-value" };
    const pathEnv = withPath(explicitEnv, [bin]);

    let result = runCmd("w1-cmd-explicit-version", cmdBatchCommand("%HB_BIN%", "--version"), { env: explicitEnv });
    expectOk(result, "cmd explicit launcher --version failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `cmd explicit version output: ${result.stdout}`);
    result = runCmd("w1-cmd-path-version", "bots --version", { env: pathEnv });
    expectOk(result, "cmd PATH launcher --version failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `cmd PATH version output: ${result.stdout}`);
    result = runPowerShell("w1-ps-explicit-version", '& (Join-Path $env:HB_BIN "bots.cmd") --version; exit $LASTEXITCODE', { env: explicitEnv });
    expectOk(result, "PowerShell explicit launcher --version failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `PowerShell explicit version output: ${result.stdout}`);
    result = runPowerShell("w1-ps-path-version", "& bots --version; exit $LASTEXITCODE", { env: pathEnv });
    expectOk(result, "PowerShell PATH launcher --version failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `PowerShell PATH version output: ${result.stdout}`);

    const percentEnv = { ...explicitEnv, pair: "PAIR_ENV_SHOULD_NOT_BE_EXPANDED" };
    result = runCmd("w1-cmd-pair-path-version", "bots --version", { env: withPath(percentEnv, [bin]) });
    expectOk(result, "cmd PATH --version with defined pair failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `cmd pair PATH version output: ${result.stdout}`);
    result = runCmd("w1-cmd-pair-explicit-version", cmdBatchCommand("%HB_BIN%", "--version"), { env: percentEnv });
    expectOk(result, "cmd explicit --version with defined pair failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `cmd pair explicit version output: ${result.stdout}`);

    const probeCwd = join(sandbox, `probe cwd ${TRICKY}`);
    mkdirSync(probeCwd, { recursive: true });
    const cmdArgs = EXPECTED_PROBE_ARGS.map(cmdQuote).join(" ");
    result = runCmd("w1-cmd-explicit-probe", cmdBatchCommand("%HB_BIN%", cmdArgs),
      { cwd: probeCwd, env: explicitEnv });
    expectProbe(result, "cmd explicit probe", EXPECTED_PROBE_ARGS, probeCwd, explicitEnv);
    result = runCmd("w1-cmd-path-probe", `bots ${cmdArgs}`, { cwd: probeCwd, env: pathEnv });
    expectProbe(result, "cmd PATH probe", EXPECTED_PROBE_ARGS, probeCwd, pathEnv);
    const psArgs = EXPECTED_PROBE_ARGS.map(psQuote).join(" ");
    result = runPowerShell("w1-ps-path-probe", `& bots ${psArgs}; exit $LASTEXITCODE`, { cwd: probeCwd, env: pathEnv });
    expectProbe(result, "PowerShell PATH probe", EXPECTED_PROBE_ARGS, probeCwd, pathEnv);
    result = runPowerShell("w1-ps-explicit-probe",
      `& (Join-Path $env:HB_BIN "bots.cmd") ${psArgs}; exit $LASTEXITCODE`, { cwd: probeCwd, env: explicitEnv });
    expectProbe(result, "PowerShell explicit probe", EXPECTED_PROBE_ARGS, probeCwd, explicitEnv);

    result = runCmd("w1-cmd-path-fail", "bots fail 7", { cwd: probeCwd, env: pathEnv });
    expectStatus(result, 7, "cmd PATH failure exit code");
    result = runPowerShell("w1-ps-path-fail", "& bots fail 7; exit $LASTEXITCODE", { cwd: probeCwd, env: pathEnv });
    expectStatus(result, 7, "PowerShell PATH failure exit code");

    // Values introduced through environment expansion are single-pass in cmd; they must reach the fixture unchanged.
    const percentArgEnv = {
      ...percentEnv,
      HB_PERCENT_ARG: "100% %pair%",
      HB_SINGLE_ARG: "literal%single",
    };
    result = runCmd("w1-cmd-percent-args", 'bots probe "%HB_PERCENT_ARG%" "%HB_SINGLE_ARG%"',
      { cwd: probeCwd, env: percentArgEnv });
    const percentData = parseProbe(result, "cmd percent args");
    expect(JSON.stringify(percentData.args) === JSON.stringify(["probe", "100% %pair%", "literal%single"]),
      `cmd percent args mismatch: ${JSON.stringify(percentData.args)}`);

    const stateCommand = [
      "echo HB_BEGIN",
      "echo HB_CP1", "chcp", "echo HB_CP2",
      "echo HB_CWD1", "cd", "echo HB_CWD2",
      "echo HB_PAIR_BEFORE=%pair%",
      "echo HB_PROBE_BEFORE=%HERDR_BOTS_PROBE%",
      cmdBatchCommand("%HB_BIN%", "--version"),
      "echo HB_CP3", "chcp", "echo HB_CP4",
      "echo HB_CWD3", "cd", "echo HB_CWD4",
      "echo HB_PAIR_AFTER=%pair%",
      "echo HB_PROBE_AFTER=%HERDR_BOTS_PROBE%",
      "echo HB_END",
    ].join(" & ");
    result = runCmd("w1-cmd-console-state", stateCommand, { cwd: probeCwd, env: percentEnv });
    expectOk(result, "cmd console state check command failed");
    const outLines = result.stdout.split(/\r?\n/).map(line => line.trim());
    const indexOf = (marker, from = 0) => {
      const index = outLines.indexOf(marker, from);
      expect(index >= 0, `missing marker ${marker} in cmd state output:\n${result.stdout}`);
      return index;
    };
    const cp1 = parseCodePage(outLines[indexOf("HB_CP1") + 1]);
    const cp2 = parseCodePage(outLines[indexOf("HB_CP3") + 1]);
    expect(cp1 === consoleCodePage && cp2 === consoleCodePage,
      `console code page changed: before=${cp1} after=${cp2} initial=${consoleCodePage}`);
    const cwdBefore = outLines[indexOf("HB_CWD1") + 1];
    const cwdAfter = outLines[indexOf("HB_CWD3") + 1];
    expect(cwdBefore === cwdAfter, `cmd cwd changed: before=${cwdBefore} after=${cwdAfter}`);
    expect(outLines.includes(`HB_PAIR_BEFORE=${percentEnv.pair}`), "missing pair before marker");
    expect(outLines.includes(`HB_PAIR_AFTER=${percentEnv.pair}`), "pair env changed after launcher");
    expect(outLines.includes("HB_PROBE_BEFORE=probe-value"), "missing probe before marker");
    expect(outLines.includes("HB_PROBE_AFTER=probe-value"), "probe env changed after launcher");
    expect(outLines.includes(FIXTURE_VERSION), `version output missing in state command:\n${result.stdout}`);

    const psState = [
      "$before = @([Console]::OutputEncoding.CodePage, [Environment]::CurrentDirectory, $env:pair, $env:HERDR_BOTS_PROBE)",
      "$out = & bots --version",
      "$code = $LASTEXITCODE",
      "$after = @([Console]::OutputEncoding.CodePage, [Environment]::CurrentDirectory, $env:pair, $env:HERDR_BOTS_PROBE)",
      "if ($code -ne 0) { exit 3 }",
      `if (($out -join ' ').Trim() -ne '${FIXTURE_VERSION}') { exit 4 }`,
      "if (($before -join '|') -ne ($after -join '|')) { exit 5 }",
      "Write-Output 'STATE_OK'",
      "exit 0",
    ].join("\n");
    result = runPowerShell("w1-ps-state", psState, { cwd: probeCwd, env: pathEnv });
    expectOk(result, "PowerShell console state check failed");
    expect(result.stdout.trim() === "STATE_OK", `PowerShell state marker: ${result.stdout}`);
  });

  step("w1-project-launchers", () => {
    const fixtureSkill = makeFixtureSkill("w1 project fixture");
    const project = join(sandbox, `w1 project ${TRICKY}`);
    mkdirSync(project, { recursive: true });
    const install = runNode("w1-project-install", [join(fixtureSkill, "scripts", "install.mjs"), "--home", project], { cwd: sandbox });
    expectOk(install, "project fixture install failed");
    const bin = join(project, ".herdr-bots", "bin");
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(existsSync(join(bin, name)), `missing project launcher ${name}`);
    }
    expect(/^[\x00-\x7F]*$/.test(readFileSync(join(bin, "bots.cmd"), "utf8")), "project bots.cmd is not ASCII");
    const explicitEnv = { ...childEnv, HB_BIN: bin, HERDR_BOTS_PROBE: "project-probe" };
    const pathEnv = withPath(explicitEnv, [bin]);
    const probeCwd = join(sandbox, `project cwd ${TRICKY}`);
    mkdirSync(probeCwd, { recursive: true });
    const projectArgs = ["probe", `${CN} project`, "a & b", "100% literal"];
    const cmdArgs = projectArgs.map(cmdQuote).join(" ");
    let result = runCmd("w1-project-cmd-probe", cmdBatchCommand("%HB_BIN%", cmdArgs),
      { cwd: probeCwd, env: explicitEnv });
    let data = parseProbe(result, "project cmd probe");
    expect(JSON.stringify(data.args) === JSON.stringify(projectArgs),
      `project cmd args mismatch: ${JSON.stringify(data.args)}`);
    expect(samePath(data.cwd, probeCwd), "project cmd cwd mismatch");
    const psArgs = projectArgs.map(psQuote).join(" ");
    result = runPowerShell("w1-project-ps-probe", `& bots ${psArgs}; exit $LASTEXITCODE`,
      { cwd: probeCwd, env: pathEnv });
    data = parseProbe(result, "project PowerShell PATH probe");
    expect(JSON.stringify(data.args) === JSON.stringify(projectArgs),
      `project PS args mismatch: ${JSON.stringify(data.args)}`);
    result = runCmd("w1-project-cmd-fail", "bots fail 7", { env: pathEnv });
    expectStatus(result, 7, "project cmd failure exit code");
    result = runPowerShell("w1-project-ps-fail", "& bots fail 7; exit $LASTEXITCODE", { env: pathEnv });
    expectStatus(result, 7, "project PowerShell failure exit code");

    // Previous release upgrade: two-entry manifest with literal launcher contents.
    const manifestFile = join(bin, ".herdr-bots-install.json");
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    const oldBots = `#!/bin/sh\nexec old-node old-bundle "$@"\n`;
    const oldCmd = `@echo off\r\n"${fixtureNode}" "${join(fixtureSkill, "scripts", "bots.mjs")}" %*\r\n`;
    writeFileSync(join(bin, "bots"), oldBots, "utf8");
    writeFileSync(join(bin, "bots.cmd"), oldCmd, "utf8");
    rmSync(join(bin, WINDOWS_HELPER));
    manifest.entries = [
      { name: "bots", sha256: sha256(oldBots) },
      { name: "bots.cmd", sha256: sha256(oldCmd) },
    ];
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    const upgraded = runNode("w1-project-upgrade", [join(fixtureSkill, "scripts", "install.mjs"), "--home", project], { cwd: sandbox });
    expectOk(upgraded, "project upgrade from old manifest failed");
    expect(existsSync(join(bin, WINDOWS_HELPER)), "project upgrade did not add helper");
    expect(readFileSync(join(bin, "bots.cmd"), "utf8").includes(`%~dp0${WINDOWS_HELPER}`), "project upgrade did not replace bots.cmd");
    result = runCmd("w1-project-upgraded-version", cmdBatchCommand("%HB_BIN%", "--version"), { env: explicitEnv });
    expect(result.stdout.trim() === FIXTURE_VERSION, `project upgraded version output: ${result.stdout}`);

    writeFileSync(join(bin, "keep.txt"), "keep", "utf8");
    const removed = runNode("w1-project-uninstall",
      [join(fixtureSkill, "scripts", "install.mjs"), "--uninstall", "--home", project], { cwd: sandbox });
    expectOk(removed, "project uninstall failed");
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER, ".herdr-bots-install.json"]) {
      expect(!existsSync(join(bin, name)), `project uninstall left ${name}`);
    }
    expect(readFileSync(join(bin, "keep.txt"), "utf8") === "keep", "project uninstall removed a foreign file");
  });

  step("w1-runtime-shim", () => {
    const skillRuntime = makeSkillCopy("w1 runtime skill");
    const entry = join(skillRuntime, "scripts", "bots.mjs");
    const workspace = join(sandbox, `runtime workspace ${TRICKY}`);
    const target = join(sandbox, `runtime target ${TRICKY}`);
    mkdirSync(workspace, { recursive: true });
    mkdirSync(target, { recursive: true });
    expectOk(runNode("w1-runtime-setup", [entry, "setup", "--home", workspace, "--ignore-repos", "--json"], { cwd: sandbox }),
      "runtime workspace setup failed");
    expectOk(runNode("w1-runtime-init", [entry, "init", "helper", "--home", workspace], { cwd: sandbox }),
      "runtime workspace init failed");
    const meta = join(workspace, ".herdr-bots");
    mkdirSync(join(meta, "adapters"), { recursive: true });
    const agentPath = join(meta, "runtime-agent.mjs");
    writeFileSync(agentPath, RUNTIME_AGENT, "utf8");
    writeFileSync(join(meta, "adapters", "smoke.mjs"), `export default {
  name: "smoke",
  binary: process.execPath,
  capabilities: [],
  build: ({ bot, cwd }) => ({ args: [${JSON.stringify(agentPath)}, bot.home, bot.name, cwd] }),
};
`, "utf8");
    writeFileSync(join(meta, "config.local.jsonc"),
      JSON.stringify({ bots: { helper: { route: { cli: "smoke" } } } }), "utf8");
    const agentOut = join(sandbox, "runtime-agent-out.json");
    const runResult = runNode("w1-runtime-run", [entry, "run", "helper", "--home", workspace, "--cwd", target, "--no-repo"], {
      cwd: sandbox,
      env: { ...childEnv, HB_AGENT_OUT: agentOut },
    });
    expectOk(runResult, "runtime shim trigger run failed");
    expect(existsSync(agentOut), "runtime fixture agent did not run");
    const agentData = JSON.parse(readFileSync(agentOut, "utf8"));
    expect(samePath(agentData.cwd, target), `runtime child cwd mismatch: ${agentData.cwd}`);
    expect(agentData.pair === childEnv.pair, "runtime child lost pair env");
    const runtimeBin = join(meta, "runtime", "bin");
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(existsSync(join(runtimeBin, name)), `runtime shim missing ${name}`);
    }
    expect(/^[\x00-\x7F]*$/.test(readFileSync(join(runtimeBin, "bots.cmd"), "utf8")), "runtime bots.cmd is not ASCII");
    const explicitEnv = { ...childEnv, HB_BIN: runtimeBin };
    const pathEnv = withPath(childEnv, [runtimeBin]);
    let result = runCmd("w1-runtime-cmd-explicit", cmdBatchCommand("%HB_BIN%", "--version"), { cwd: target, env: explicitEnv });
    expectOk(result, "runtime cmd explicit --version failed");
    expect(result.stdout.trim() === expectedVersion, `runtime cmd explicit version: ${result.stdout}`);
    result = runCmd("w1-runtime-cmd-path", "bots --version", { cwd: target, env: pathEnv });
    expectOk(result, "runtime cmd PATH --version failed");
    expect(result.stdout.trim() === expectedVersion, `runtime cmd PATH version: ${result.stdout}`);
    result = runPowerShell("w1-runtime-ps-path", "& bots --version; exit $LASTEXITCODE", { cwd: target, env: pathEnv });
    expectOk(result, "runtime PowerShell PATH --version failed");
    expect(result.stdout.trim() === expectedVersion, `runtime PowerShell version: ${result.stdout}`);
    const nonZero = runCmd("w1-runtime-cmd-error", "bots uninstall", { cwd: target, env: pathEnv });
    expect(nonZero.status !== 0, "runtime shim did not propagate a nonzero CLI failure");
  });

  step("w2-three-shell-hints", () => {
    const skillHints = makeSkillCopy("w2 hint skill");
    const bin = join(sandbox, `w2 bin ${TRICKY}`);
    const dataRoot = join(paths.home, "AppData", "Local", "herdr-bots", "global");
    const hintEnv = { ...childEnv, pair: "PAIR_ENV_SHOULD_NOT_BE_EXPANDED" };
    const installArgs = [join(skillHints, "scripts", "install.mjs"), "--global", "--bin-dir", bin];
    const initial = runNode("w2-initial-install", installArgs, { cwd: sandbox, env: hintEnv });
    expectOk(initial, "initial hint install failed");
    const hints = parseHints(initial.stdout);
    writeFileSync(join(evidenceDir, "hints.json"), `${JSON.stringify(hints, null, 2)}\n`, "utf8");
    expect(/^[\x00-\x7F]*$/.test(hints.cmdPrompt.update) && /^[\x00-\x7F]*$/.test(hints.cmdPrompt.uninstall),
      "interactive cmd hints must be ASCII");
    expect(hints.cmdPrompt.update.startsWith("powershell.exe ") && hints.cmdPrompt.update.includes("-EncodedCommand "),
      "interactive cmd hint is not an encoded PowerShell command");
    expect(hints.cmdFile.update.includes("100%% %%pair%%") && hints.cmdFile.uninstall.includes("100%% %%pair%%"),
      "batch .cmd hints do not double percent signs");
    expect(hints.powershell.update.includes(TRICKY) && !hints.powershell.update.includes("%%pair%%"),
      "PowerShell hints must use literal single-percent paths");
    expect(!hints.cmdPrompt.update.includes("%"), "interactive cmd hint contains a percent sign");

    function executeHint(variant, operation, hint, env) {
      const label = `w2-${variant}-${operation}`;
      if (variant === "cmdPrompt") {
        return runCmd(label, hint, { cwd: sandbox, env });
      }
      if (variant === "cmdFile") {
        const filePath = join(sandbox, `w2 ${variant} ${operation} ${TRICKY}.cmd`);
        writeBatchFile(filePath, `@echo off\r\n${hint}\r\n`, env);
        return runCmd(label, cmdFileCommand("%HB_HINT_FILE%"), { cwd: sandbox, env: { ...env, HB_HINT_FILE: filePath } });
      }
      return runPowerShell(label, `${hint}; exit $LASTEXITCODE`, { cwd: sandbox, env });
    }

    for (const variant of ["cmdPrompt", "cmdFile", "powershell"]) {
      expectOk(runNode(`w2-${variant}-install`, installArgs, { cwd: sandbox, env: hintEnv }), `w2 ${variant} install failed`);
      const marker = `W2_UPDATE_${variant.toUpperCase()}`;
      writeFileSync(join(skillHints, "SKILL.md"), `# ${marker}\n`, "utf8");
      let result = executeHint(variant, "update", hints[variant].update, hintEnv);
      expectOk(result, `w2 ${variant} update hint failed`);
      const installedSkill = readFileSync(join(dataRoot, "SKILL.md"), "utf8");
      expect(installedSkill === `# ${marker}\n`, `w2 ${variant} update did not refresh installed SKILL.md`);
      result = executeHint(variant, "uninstall", hints[variant].uninstall, hintEnv);
      expectOk(result, `w2 ${variant} uninstall hint failed`);
      for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
        expect(!existsSync(join(bin, name)), `w2 ${variant} uninstall left ${name}`);
      }
      expect(!existsSync(join(dataRoot, "manifest.json")), `w2 ${variant} uninstall left manifest.json`);
      expect(!existsSync(join(dataRoot, "scripts", "bots.mjs")), `w2 ${variant} uninstall left scripts/bots.mjs`);
    }
  });

  step("w3-cmd-uninstall-and-upgrade", () => {
    // Fully ASCII install paths and real Node.
    const asciiRoot = join(sandboxBase, "ascii sandbox");
    const asciiHome = join(asciiRoot, "home");
    const asciiTemp = join(asciiRoot, "temp");
    const asciiBin = join(asciiRoot, "bin");
    mkdirSync(asciiHome, { recursive: true });
    mkdirSync(asciiTemp, { recursive: true });
    mkdirSync(join(asciiHome, "AppData", "Local"), { recursive: true });
    mkdirSync(join(asciiHome, "AppData", "Roaming"), { recursive: true });
    const asciiSkillParent = join(asciiRoot, "skills");
    const asciiSkill = join(asciiSkillParent, "herdr-bots");
    mkdirSync(asciiSkillParent, { recursive: true });
    cpSync(packagedSkill, asciiSkill, { recursive: true });
    const asciiEnv = makeEnv(asciiHome, asciiTemp, [asciiBin, dirname(process.execPath)]);
    const asciiDataRoot = join(asciiHome, "AppData", "Local", "herdr-bots", "global");
    const installAscii = (label) => invoke(label, process.execPath,
      [join(asciiSkill, "scripts", "install.mjs"), "--global", "--bin-dir", asciiBin], { cwd: asciiRoot, env: asciiEnv });

    expectOk(installAscii("w3-ascii-install-1"), "ascii global install failed");
    let result = runCmd("w3-ascii-cmd-uninstall", "bots uninstall -g", { cwd: asciiRoot, env: asciiEnv });
    expectStatus(result, 0, "cmd /d /c bots uninstall -g failed");
    expect(result.stderr.trim() === "", `cmd uninstall wrote stderr (batch-file error?): ${result.stderr}`);
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(!existsSync(join(asciiBin, name)), `ascii uninstall left ${name}`);
    }
    expect(!existsSync(join(asciiDataRoot, "manifest.json")), "ascii uninstall left manifest");
    expect(!existsSync(join(asciiDataRoot, "scripts", "bots.mjs")), "ascii uninstall left copied CLI");

    expectOk(installAscii("w3-ascii-install-2"), "ascii global reinstall failed");
    const parentWrapper = join(asciiRoot, "parent shell.cmd");
    writeFileSync(parentWrapper, [
      "@echo off",
      'cmd /d /c "bots uninstall -g"',
      "if errorlevel 1 exit /b 1",
      "echo HB_PARENT_CONTINUED",
      "exit /b 0",
      "",
    ].join("\r\n"), "ascii");
    result = runCmd("w3-ascii-parent-continue", cmdFileCommand("%HB_PARENT_CMD%"),
      { cwd: asciiRoot, env: { ...asciiEnv, HB_PARENT_CMD: parentWrapper } });
    expectStatus(result, 0, "parent shell continuation after uninstall failed");
    expect(result.stdout.includes("HB_PARENT_CONTINUED"), `parent shell did not continue: ${result.stdout}`);
    expect(result.stderr.trim() === "", `parent continuation wrote stderr: ${result.stderr}`);
    expect(!existsSync(join(asciiBin, "bots.cmd")), "parent continuation uninstall left bots.cmd");

    expectOk(installAscii("w3-ascii-install-3"), "ascii global install for failure test failed");
    const installedSkill = join(asciiDataRoot, "SKILL.md");
    const originalSkillText = readFileSync(installedSkill, "utf8");
    writeFileSync(installedSkill, `${originalSkillText}\n# user edit\n`, "utf8");
    result = runCmd("w3-ascii-cmd-uninstall-blocked", "bots uninstall -g", { cwd: asciiRoot, env: asciiEnv });
    expectStatus(result, 1, "blocked uninstall must return nonzero");
    expect(result.stderr.trim().length > 0, "blocked uninstall did not explain the failure");
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(existsSync(join(asciiBin, name)), `blocked uninstall deleted ${name}`);
    }
    expect(existsSync(join(asciiDataRoot, "manifest.json")), "blocked uninstall deleted manifest");
    writeFileSync(installedSkill, originalSkillText, "utf8");
    result = runCmd("w3-ascii-explicit-uninstall", cmdBatchCommand("%HB_BIN%", "uninstall -g"),
      { cwd: asciiRoot, env: { ...asciiEnv, HB_BIN: asciiBin } });
    expectStatus(result, 0, "explicit path ascii uninstall failed");
    expect(result.stderr.trim() === "", `explicit ascii uninstall wrote stderr: ${result.stderr}`);
    expect(!existsSync(join(asciiBin, "bots.cmd")), "explicit ascii uninstall left bots.cmd");

    // Tricky paths: Chinese, spaces, 100% and %pair% in node, skill, data root and bin dir.
    const trickySkill = makeSkillCopy("w3 tricky skill");
    const trickyBin = join(sandbox, `w3 bin ${TRICKY}`);
    const trickyDataRoot = join(paths.home, "AppData", "Local", "herdr-bots", "global");
    const installTricky = (label) => runNode(label, [join(trickySkill, "scripts", "install.mjs"), "--global", "--bin-dir", trickyBin], { cwd: sandbox });
    const trickyPathEnv = withPath(childEnv, [trickyBin]);

    expectOk(installTricky("w3-tricky-install-1"), "tricky global install failed");
    result = runCmd("w3-tricky-cmd-path-uninstall", "bots uninstall -g", { cwd: sandbox, env: trickyPathEnv });
    expectStatus(result, 0, "tricky cmd PATH uninstall failed");
    expect(result.stderr.trim() === "", `tricky cmd PATH uninstall wrote stderr: ${result.stderr}`);
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(!existsSync(join(trickyBin, name)), `tricky uninstall left ${name}`);
    }
    expect(!existsSync(join(trickyDataRoot, "manifest.json")), "tricky uninstall left manifest");

    expectOk(installTricky("w3-tricky-install-parent"), "tricky global install for parent continuation failed");
    const trickyParent = join(sandboxBase, "tricky parent.cmd");
    writeFileSync(trickyParent, [
      "@echo off",
      'cmd /d /c "bots uninstall -g"',
      "if errorlevel 1 exit /b 1",
      "echo HB_TRICKY_PARENT_CONTINUED",
      "exit /b 0",
      "",
    ].join("\r\n"), "ascii");
    result = runCmd("w3-tricky-parent-continue", cmdFileCommand("%HB_PARENT_CMD%"),
      { cwd: sandbox, env: { ...trickyPathEnv, HB_PARENT_CMD: trickyParent } });
    expectStatus(result, 0, "tricky parent shell continuation failed");
    expect(result.stdout.includes("HB_TRICKY_PARENT_CONTINUED"), `tricky parent shell did not continue: ${result.stdout}`);
    expect(result.stderr.trim() === "", `tricky parent continuation wrote stderr: ${result.stderr}`);
    expect(!existsSync(join(trickyBin, "bots.cmd")), "tricky parent continuation left bots.cmd");

    expectOk(installTricky("w3-tricky-install-2"), "tricky global reinstall failed");
    result = runCmd("w3-tricky-cmd-explicit-uninstall", cmdBatchCommand("%HB_BIN%", "uninstall -g"),
      { cwd: sandbox, env: { ...childEnv, HB_BIN: trickyBin } });
    expectStatus(result, 0, "tricky cmd explicit uninstall failed");
    expect(result.stderr.trim() === "", `tricky cmd explicit uninstall wrote stderr: ${result.stderr}`);
    expect(!existsSync(join(trickyBin, "bots.cmd")), "tricky explicit uninstall left bots.cmd");

    expectOk(installTricky("w3-tricky-install-3"), "tricky global install for PowerShell uninstall failed");
    result = runPowerShell("w3-tricky-ps-uninstall", "& bots uninstall -g; exit $LASTEXITCODE",
      { cwd: sandbox, env: trickyPathEnv });
    expectStatus(result, 0, "PowerShell PATH uninstall failed");
    expect(result.stderr.trim() === "", `PowerShell uninstall wrote stderr: ${result.stderr}`);
    expect(!existsSync(join(trickyBin, "bots.cmd")), "PowerShell uninstall left bots.cmd");

    // Delete the global source Skill after install, then run and uninstall.
    const deleteSkill = makeSkillCopy("w3 delete source skill");
    const deleteBin = join(sandbox, `w3 delete bin ${TRICKY}`);
    expectOk(runNode("w3-delete-install", [join(deleteSkill, "scripts", "install.mjs"), "--global", "--bin-dir", deleteBin], { cwd: sandbox }),
      "delete-source install failed");
    rmSync(deleteSkill, { recursive: true, force: true });
    const deletePathEnv = withPath(childEnv, [deleteBin]);
    result = runCmd("w3-delete-cmd-version", "bots --version", { cwd: sandbox, env: deletePathEnv });
    expectOk(result, "installed global entry failed after source Skill deletion (cmd)");
    expect(result.stdout.trim() === expectedVersion, `delete-source cmd version: ${result.stdout}`);
    result = runPowerShell("w3-delete-ps-version", '& (Join-Path $env:HB_BIN "bots.cmd") --version; exit $LASTEXITCODE',
      { cwd: sandbox, env: { ...childEnv, HB_BIN: deleteBin } });
    expectOk(result, "installed global entry failed after source Skill deletion (PowerShell)");
    expect(result.stdout.trim() === expectedVersion, `delete-source PowerShell version: ${result.stdout}`);
    result = runCmd("w3-delete-cmd-uninstall", "bots uninstall -g", { cwd: sandbox, env: deletePathEnv });
    expectStatus(result, 0, "delete-source cmd uninstall failed");
    expect(result.stderr.trim() === "", `delete-source uninstall wrote stderr: ${result.stderr}`);
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(!existsSync(join(deleteBin, name)), `delete-source uninstall left ${name}`);
    }

    // Upgrade a previous-release two-entry Windows manifest with literal (UTF-8) launchers.
    const upgradeSkill = makeSkillCopy("w3 upgrade skill");
    const upgradeBin = join(sandbox, `w3 upgrade bin ${TRICKY}`);
    expectOk(runNode("w3-upgrade-install", [join(upgradeSkill, "scripts", "install.mjs"), "--global", "--bin-dir", upgradeBin], { cwd: sandbox }),
      "upgrade baseline install failed");
    const manifestFile = join(trickyDataRoot, "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    const oldBots = `#!/bin/sh\nexec old-node old-bundle "$@"\n`;
    const oldCmd = `@echo off\r\n"${fixtureNode}" "${join(trickyDataRoot, "scripts", "bots.mjs")}" %*\r\n`;
    writeFileSync(join(upgradeBin, "bots"), oldBots, "utf8");
    writeFileSync(join(upgradeBin, "bots.cmd"), oldCmd, "utf8");
    rmSync(join(upgradeBin, WINDOWS_HELPER));
    manifest.bins[upgradeBin].entries = [
      { name: "bots", sha256: sha256(oldBots) },
      { name: "bots.cmd", sha256: sha256(oldCmd) },
    ];
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    const upgraded = runNode("w3-upgrade-rerun", [join(upgradeSkill, "scripts", "install.mjs"), "--global", "--bin-dir", upgradeBin], { cwd: sandbox });
    expectOk(upgraded, "global upgrade from previous release manifest failed");
    expect(existsSync(join(upgradeBin, WINDOWS_HELPER)), "global upgrade did not add helper");
    expect(/^[\x00-\x7F]*$/.test(readFileSync(join(upgradeBin, "bots.cmd"), "utf8")), "upgraded bots.cmd is not ASCII");
    result = runCmd("w3-upgrade-cmd-version", cmdBatchCommand("%HB_BIN%", "--version"),
      { cwd: sandbox, env: { ...childEnv, HB_BIN: upgradeBin } });
    expect(result.stdout.trim() === expectedVersion, `upgraded launcher version: ${result.stdout}`);
    result = runCmd("w3-upgrade-cmd-uninstall", "bots uninstall -g",
      { cwd: sandbox, env: withPath(childEnv, [upgradeBin]) });
    expectStatus(result, 0, "upgraded install cmd uninstall failed");
    expect(result.stderr.trim() === "", `upgraded uninstall wrote stderr: ${result.stderr}`);
    expect(!existsSync(join(upgradeBin, "bots.cmd")), "upgraded uninstall left bots.cmd");
  });

  step("host-console-state", () => {
    const result = runCmd("chcp-after", "chcp", { env: process.env, cwd: process.cwd() });
    expectOk(result, "final chcp failed");
    const finalCodePage = parseCodePage(result.stdout);
    expect(finalCodePage === consoleCodePage,
      `cmd code page changed during regression: before=${consoleCodePage} after=${finalCodePage}`);
  });
}

let fatalError = null;
try {
  run();
} catch (err) {
  fatalError = err && err.stack ? err.stack : String(err);
  steps.push({ id: "fatal", status: "fail", error: fatalError });
  logLine(`FATAL: ${fatalError}`);
} finally {
  const cleanup = { requested: !options.keepSandbox, removed: false, sandboxExists: false, error: null };
  if (!options.keepSandbox && sandboxBase) {
    try {
      rmSync(sandboxBase, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (err) {
      cleanup.error = err instanceof Error ? err.message : String(err);
    }
  }
  cleanup.sandboxExists = Boolean(sandboxBase) && existsSync(sandboxBase);
  if (!options.keepSandbox && (cleanup.sandboxExists || cleanup.error)) {
    steps.push({ id: "cleanup", status: "fail", error: cleanup.error ?? `sandbox still exists at ${sandboxBase}` });
  }
  const failed = steps.length === 0 || steps.some(entry => entry.status !== "pass");
  const summary = {
    round: "global-install-win",
    status: failed ? "fail" : "pass",
    platform: process.platform,
    node: process.version,
    powershell: psVersion,
    cmdCodePage: consoleCodePage,
    repo,
    evidenceDir,
    sandboxBase,
    keepSandbox: options.keepSandbox,
    startedAt,
    finishedAt: new Date().toISOString(),
    steps,
    cleanup,
  };
  writeFileSync(join(evidenceDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  logLine(`\n${failed ? "FAIL" : "PASS"} summary=${join(evidenceDir, "summary.json")}`);
  console.log(`${failed ? "FAIL" : "PASS"} evidence=${join(evidenceDir, "summary.json")}`);
  if (fatalError) console.error(`fatal: ${fatalError}`);
  process.exitCode = failed ? 1 : 0;
}
