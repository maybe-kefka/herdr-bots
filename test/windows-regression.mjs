#!/usr/bin/env node
// Isolated Windows regression for global-install-win (zero project install, direct Node, runtime shim, optional npm global).
// Runs only in a temporary sandbox with isolated HOME/USERPROFILE/LOCALAPPDATA/APPDATA/TEMP/PATH.
// Never modifies persistent user PATH, installs into the real user prefix, or accesses remote machines.

import { spawnSync } from "node:child_process";
import {
  appendFileSync, copyFileSync, cpSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanupSandbox, prepareEvidenceDir } from "./windows-regression-fs.mjs";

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
  path: process.env.PATH.split(";"),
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
    "Prerequisites: Windows 10/11, cmd console code page 936 (CP936), Node.js >= 22.19 with npm on PATH,",
    "Windows PowerShell 5.1, Git for Windows (bash.exe), and the packaged Skill under skills/herdr-bots/",
    "with scripts/bots.mjs and package.json. The script does not require dist/, node_modules or network.",
    "Default: each run creates a fresh exclusive <TEMP>/hb-win-regression-evidence-<random> directory.",
    "--evidence-dir <dir> must point to a new directory; an existing path is refused and left untouched.",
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
  console.error("windows-regression.mjs must be executed on real Windows (cmd.exe, PowerShell 5.1, Git Bash, npm).");
  process.exit(2);
}

const repo = options.repo;
const packagedSkill = join(repo, "skills", "herdr-bots");
let preparedEvidence;
try {
  preparedEvidence = prepareEvidenceDir({ tempRoot: originalTemp, evidenceDir: options.evidenceDir });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(2);
}
const evidenceDir = preparedEvidence.dir;
const evidenceMode = preparedEvidence.mode;
const logsDir = join(evidenceDir, "logs");
const systemRoot = process.env.SystemRoot || "C:\\Windows";
const cmdExe = join(systemRoot, "System32", "cmd.exe");
const powershellExe = join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");

mkdirSync(logsDir, { recursive: true });
writeFileSync(join(evidenceDir, "transcript.log"), "", "utf8");

const startedAt = new Date().toISOString();
const steps = [];
const observations = [];
let commandSeq = 0;
let consoleCodePage = 0;
let psVersion = "";
let npmVersion = "";
let expectedVersion = "";
let packagedVersion = "";
let bashExe = "";
let npmCli = "";
let sandboxBase = "";
let sandbox = "";
let childEnv = null;
let fixtureNode = "";
let nodeDir = "";
let paths = null;

function logLine(line) {
  appendFileSync(join(evidenceDir, "transcript.log"), `${line}\n`, "utf8");
  process.stdout.write(`${line}\n`);
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function entries(root, current = root) {
  if (!existsSync(root)) return [];
  return readdirSync(current, { withFileTypes: true }).flatMap(entry => {
    const full = join(current, entry.name);
    if (entry.isDirectory()) return entries(root, full);
    return [relative(root, full)];
  }).sort();
}

function samePath(a, b) {
  return resolve(a).toLowerCase() === resolve(b).toLowerCase();
}

function makeEnv(homeDir, tempPath, pathPrefixes) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(npm_config_|MISE_|HERDR_BOTS_|BOTS_)/i.test(key)) continue;
    env[key] = value;
  }
  env.HOME = homeDir;
  env.USERPROFILE = homeDir;
  env.LOCALAPPDATA = join(homeDir, "AppData", "Local");
  env.APPDATA = join(homeDir, "AppData", "Roaming");
  env.TEMP = tempPath;
  env.TMP = tempPath;
  env.ComSpec = cmdExe;
  env.PATH = [
    ...pathPrefixes,
    join(systemRoot, "System32"),
    join(systemRoot, "System32", "WindowsPowerShell", "v1.0"),
    join(systemRoot, "System32", "Wbem"),
    systemRoot,
  ].join(";");
  delete env.pair;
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

function runNpm(label, args, callOptions = {}) {
  return invoke(label, process.execPath, [npmCli, ...args], callOptions);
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

function copySkill(name, parentRoot = sandbox) {
  const parent = join(parentRoot, `${name} ${TRICKY}`);
  const dir = join(parent, "herdr-bots");
  mkdirSync(parent, { recursive: true });
  cpSync(packagedSkill, dir, { recursive: true });
  return dir;
}

function findGitBash() {
  const localPrograms = process.env.LOCALAPPDATA || join(process.env.USERPROFILE || "C:\\Users\\Default", "AppData", "Local");
  const candidates = [
    join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe"),
    join(process.env.ProgramFiles || "C:\\Program Files", "Git", "usr", "bin", "bash.exe"),
    join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Git", "bin", "bash.exe"),
    join(localPrograms, "Programs", "Git", "bin", "bash.exe"),
    join(localPrograms, "Programs", "Git", "usr", "bin", "bash.exe"),
  ];
  for (const dir of (process.env.PATH || "").split(";")) {
    if (dir) candidates.push(join(dir, "bash.exe"));
  }
  return candidates.find(candidate => existsSync(candidate)) ?? "";
}

function findNpmCli() {
  const candidates = [];
  if (process.env.npm_execpath && process.env.npm_execpath.endsWith(".js") && existsSync(process.env.npm_execpath)) {
    candidates.push(process.env.npm_execpath);
  }
  const dirs = [dirname(process.execPath)];
  try {
    dirs.push(dirname(realpathSync(process.execPath)));
  } catch {
    // keep the original directory
  }
  for (const dir of dirs) {
    candidates.push(join(dir, "node_modules", "npm", "bin", "npm-cli.js"));
    candidates.push(join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"));
  }
  return candidates.find(candidate => existsSync(candidate)) ?? "";
}

function msysPath(p) {
  const slashed = p.replace(/\\/g, "/");
  const drive = /^([A-Za-z]):\/(.*)$/.exec(slashed);
  return drive ? `/${drive[1].toLowerCase()}/${drive[2]}` : slashed;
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

function cmdQuotedCommand(inner) {
  return `"${inner}"`;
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
  expect(data.env.pair === env.pair, `${label}: pair env mismatch actual=${data.env.pair} expected=${env.pair}`);
  expect(data.env.HOME && samePath(data.env.HOME, env.HOME), `${label}: HOME env mismatch actual=${data.env.HOME}`);
  expect(data.env.USERPROFILE && samePath(data.env.USERPROFILE, env.USERPROFILE),
    `${label}: USERPROFILE env mismatch actual=${data.env.USERPROFILE}`);
  expect(data.env.LOCALAPPDATA && samePath(data.env.LOCALAPPDATA, env.LOCALAPPDATA),
    `${label}: LOCALAPPDATA env mismatch actual=${data.env.LOCALAPPDATA}`);
  return data;
}

const EXPECTED_PROBE_ARGS = [
  "probe", "arg with spaces", `${CN} param`, "a & b", "pipe | amp", "bang ! x", "percent%single x",
  "semi ; colon", "paren ( x )", "apostrophe's",
];

function npmGlobalPaths(prefix) {
  return {
    bin: join(prefix, "bots.cmd"),
    shellBin: join(prefix, "bots"),
    psBin: join(prefix, "bots.ps1"),
    packageDir: join(prefix, "node_modules", "herdr-bots"),
  };
}

function run() {
  expect(existsSync(packagedSkill), `packaged skill missing at ${packagedSkill}`);
  for (const rel of [
    "package.json", "scripts/bots.mjs", "SKILL.md", "references", "scripts/chunks", "scripts/adapters", "scripts/assets",
  ]) {
    expect(existsSync(join(packagedSkill, rel)), `packaged skill is missing ${rel}`);
  }
  for (const removed of [["scripts", "install.sh"], ["scripts", "install.mjs"]]) {
    expect(!existsSync(join(packagedSkill, ...removed)), `packaged skill must not contain ${removed.join("/")}`);
  }
  expect(existsSync(cmdExe), `cmd.exe missing at ${cmdExe}`);
  expect(existsSync(powershellExe), `Windows PowerShell 5.1 missing at ${powershellExe}`);
  const pkg = JSON.parse(readFileSync(join(packagedSkill, "package.json"), "utf8"));
  expect(pkg.name === "herdr-bots" && pkg.private === true, "packaged Skill package.json must be private herdr-bots");
  expect(pkg.bin && pkg.bin.bots === "./scripts/bots.mjs", "packaged Skill bin.bots must point to ./scripts/bots.mjs");
  packagedVersion = String(pkg.version);
  expectedVersion = String(JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version);
  expect(packagedVersion === expectedVersion, `Skill package version ${packagedVersion} != product ${expectedVersion}`);
  bashExe = findGitBash();
  expect(Boolean(bashExe), "Git Bash bash.exe not found; install Git for Windows (prerequisite)");
  npmCli = findNpmCli();
  expect(Boolean(npmCli), "npm-cli.js not found next to Node; install Node.js with npm");

  sandboxBase = mkdtempSync(join(originalTemp, "hb-win-reg-"));
  sandbox = join(sandboxBase, `sandbox ${TRICKY}`);
  paths = {
    home: join(sandbox, `home ${TRICKY}`),
    temp: join(sandbox, `temp ${TRICKY}`),
  };
  mkdirSync(sandbox, { recursive: true });
  for (const dir of [
    paths.home,
    paths.temp,
    join(paths.home, "AppData", "Local"),
    join(paths.home, "AppData", "Roaming"),
  ]) mkdirSync(dir, { recursive: true });

  nodeDir = join(sandbox, `node tools ${TRICKY}`);
  mkdirSync(nodeDir, { recursive: true });
  fixtureNode = join(nodeDir, basename(process.execPath));
  try {
    linkSync(process.execPath, fixtureNode);
  } catch {
    copyFileSync(process.execPath, fixtureNode);
  }
  expectOk(invoke("fixture-node-version", fixtureNode, ["--version"], { env: process.env }),
    "copied/linked Node executable did not run");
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
    expect(consoleCodePage === 936,
      `W4 requires a CP936 cmd console for the reported scenario; current code page is ${consoleCodePage}`);
    const npmVersionResult = runNpm("npm-version", ["--version"], { env: process.env, cwd: process.cwd() });
    expectOk(npmVersionResult, "npm --version failed");
    npmVersion = npmVersionResult.stdout.trim();
    logLine(`node=${process.version} powershell=${psVersion} npm=${npmVersion} bash=${bashExe} cmdCodePage=${consoleCodePage} packageVersion=${expectedVersion}`);
  });

  step("direct-node-zero-project-install", () => {
    const skill = copySkill("direct node skill");
    const project = join(sandbox, `project ${TRICKY}`);
    mkdirSync(project, { recursive: true });
    const manifest = join(project, "package.json");
    const lockfile = join(project, "package-lock.json");
    const rootIgnore = join(project, ".gitignore");
    const manifestText = JSON.stringify({ name: "host-project", scripts: { bots: "echo trap" } }, null, 2);
    writeFileSync(manifest, manifestText, "utf8");
    writeFileSync(lockfile, "lock\n", "utf8");
    writeFileSync(rootIgnore, "custom-ignore\n", "utf8");
    const pairEnv = { ...childEnv, pair: "PAIR_ENV_SHOULD_NOT_BE_EXPANDED", HB_NODE: fixtureNode, HB_SKILL: skill, HB_PROJECT: project };
    const directCmd = (argsText) => cmdQuotedCommand(`"%HB_NODE%" "%HB_SKILL%\\scripts\\bots.mjs"${argsText ? ` ${argsText}` : ""}`);

    let result = runCmd("direct-cmd-version", directCmd("--version"), { cwd: project, env: pairEnv });
    expectOk(result, "direct Node --version via cmd failed");
    expect(result.stdout.trim() === expectedVersion, `direct cmd version: ${result.stdout}`);
    for (const shortcut of ["console", "coord"]) {
      result = runCmd(`direct-cmd-removed-${shortcut}`, directCmd(`${shortcut} --resolve`), { cwd: project, env: pairEnv });
      expect(result.status !== 0, `removed ${shortcut} shortcut must fail`);
    }
    result = runCmd("direct-cmd-setup", directCmd("setup --ignore-repos --json"), { cwd: project, env: pairEnv });
    expectOk(result, "direct Node setup via cmd failed");
    const setup = JSON.parse(result.stdout);
    expect(samePath(setup.home, project), `direct setup home: ${setup.home}`);
    const meta = join(project, ".herdr-bots");
    expect(existsSync(join(meta, "config.local.jsonc")), "direct setup did not create config.local.jsonc");
    expect(!existsSync(join(meta, "bin")), "direct setup must not create a project bin");
    expect(!existsSync(join(project, "node_modules")), "direct setup must not create node_modules");
    expect(readFileSync(manifest, "utf8") === manifestText, "direct setup changed host package.json");
    expect(readFileSync(lockfile, "utf8") === "lock\n", "direct setup changed host package-lock.json");
    expect(readFileSync(rootIgnore, "utf8") === "custom-ignore\n", "direct setup changed host .gitignore");
    expect(!existsSync(join(paths.home, ".local", "bin")), "direct setup created a global bin directory");

    // Legacy project entries and user files survive a repeated setup unchanged.
    mkdirSync(join(meta, "bin"), { recursive: true });
    writeFileSync(join(meta, "bin", "bots"), "legacy launcher\n", "utf8");
    writeFileSync(join(meta, "bin", ".herdr-bots-install.json"), '{"legacy":true}\n', "utf8");
    const customConfig = "{ // user config\n }\n";
    writeFileSync(join(meta, "config.local.jsonc"), customConfig, "utf8");
    writeFileSync(join(meta, "keep-user.txt"), "keep\n", "utf8");
    const gitignoreBefore = readFileSync(join(meta, ".gitignore"), "utf8");
    result = runCmd("direct-cmd-setup-again", directCmd("setup --ignore-repos --json"), { cwd: project, env: pairEnv });
    expectOk(result, "repeated direct Node setup via cmd failed");
    const second = JSON.parse(result.stdout);
    expect(second.createdLocalConfig === false, "repeated setup recreated config");
    expect(readFileSync(join(meta, "bin", "bots"), "utf8") === "legacy launcher\n", "setup removed legacy project launcher");
    expect(readFileSync(join(meta, "bin", ".herdr-bots-install.json"), "utf8") === '{"legacy":true}\n',
      "setup removed legacy project manifest");
    expect(readFileSync(join(meta, "config.local.jsonc"), "utf8") === customConfig, "setup changed existing config");
    expect(readFileSync(join(meta, "keep-user.txt"), "utf8") === "keep\n", "setup removed user file");
    expect(readFileSync(join(meta, ".gitignore"), "utf8") === gitignoreBefore, "setup changed existing .gitignore");

    const psEnv = withPath(pairEnv, [nodeDir]);
    result = runPowerShell("direct-ps-version",
      `& node (Join-Path $env:HB_SKILL 'scripts\\bots.mjs') --version; exit $LASTEXITCODE`,
      { cwd: project, env: psEnv });
    expectOk(result, "direct Node --version via PowerShell failed");
    expect(result.stdout.trim() === expectedVersion, `direct PS version: ${result.stdout}`);
    result = runPowerShell("direct-ps-ls",
      `& node (Join-Path $env:HB_SKILL 'scripts\\bots.mjs') ls --json; exit $LASTEXITCODE`,
      { cwd: project, env: psEnv });
    expectOk(result, "direct Node ls via PowerShell failed");
    expect(Array.isArray(JSON.parse(result.stdout)), "direct PS ls output is not JSON");

    // Personal workspace selection stays independent from npm global scope.
    result = runCmd("direct-cmd-global-workspace", directCmd("setup -g --json"), { cwd: project, env: pairEnv });
    expectOk(result, "direct Node setup -g failed");
    const personal = JSON.parse(result.stdout);
    expect(samePath(personal.home, paths.home), `personal workspace home mismatch: ${personal.home}`);
    expect(existsSync(join(paths.home, ".herdr-bots", "config.local.jsonc")), "personal workspace not initialized");
  });

  step("runtime-shim", () => {
    const skill = copySkill("runtime skill");
    const skillEntry = join(skill, "scripts", "bots.mjs");
    const workspace = join(sandbox, `runtime workspace ${TRICKY}`);
    const target = join(sandbox, `runtime target ${TRICKY}`);
    mkdirSync(workspace, { recursive: true });
    mkdirSync(target, { recursive: true });
    expectOk(runNode("runtime-setup", [skillEntry, "setup", "--home", workspace, "--ignore-repos", "--json"], { cwd: sandbox }),
      "runtime workspace setup failed");
    expectOk(runNode("runtime-init", [skillEntry, "init", "helper", "--home", workspace], { cwd: workspace }),
      "runtime workspace init failed");
    const meta = join(workspace, ".herdr-bots");
    mkdirSync(join(meta, "adapters"), { recursive: true });
    const agentPath = join(meta, "runtime-agent.mjs");
    writeFileSync(agentPath, RUNTIME_AGENT, "utf8");
    writeFileSync(join(meta, "adapters", "smoke.mjs"), `export default {
  name: "smoke",
  binary: process.execPath,
  capabilities: [],
  build: ({ bot, cwd, context }) => ({ args: [${JSON.stringify(agentPath)}, bot.home, bot.name, cwd, context.promptFiles[0].path] }),
};
`, "utf8");
    writeFileSync(join(meta, "config.local.jsonc"),
      JSON.stringify({ bots: { helper: { launch: { cli: "smoke" } } } }), "utf8");
    const runtimeBin = join(meta, "runtime", "bin");
    const sessionBin = join(meta, "runtime", "bin-core");

    // Dry-run resolve stays strictly read-only.
    const resolve = runNode("runtime-resolve", [skillEntry, "resolve", "helper", "--home", workspace, "--cwd", target, "--json"], { cwd: sandbox });
    expectOk(resolve, "runtime resolve failed");
    expect(existsSync(runtimeBin) === false, "resolve must not materialize runtime/bin");
    expect(existsSync(sessionBin) === false, "resolve must not materialize runtime/bin-core");

    const agentOut = join(sandbox, "runtime-agent-out.json");
    const runResult = runNode("runtime-run", [skillEntry, "run", "helper", "--home", workspace, "--cwd", target, "--no-repo"], {
      cwd: sandbox,
      env: { ...childEnv, HB_AGENT_OUT: agentOut },
    });
    expectOk(runResult, "runtime shim trigger run failed");
    expect(existsSync(agentOut), "runtime fixture agent did not run");
    const agentData = JSON.parse(readFileSync(agentOut, "utf8"));
    expect(samePath(agentData.cwd, target), `runtime child cwd mismatch: ${agentData.cwd}`);
    expect(samePath(agentData.path[0], sessionBin), "plain child must use the isolated PATH");
    expect(!agentData.path.some(dir => samePath(dir, runtimeBin)), "plain child must exclude the shared bin");
    for (const name of ["bots", "bots.cmd", WINDOWS_HELPER]) {
      expect(existsSync(join(runtimeBin, name)), `runtime shim missing ${name}`);
      expect(readFileSync(join(sessionBin, name)).equals(readFileSync(join(runtimeBin, name))), `session shim mismatch for ${name}`);
    }
    expect(/^[\x00-\x7F]*$/.test(readFileSync(join(runtimeBin, "bots.cmd"), "utf8")), "runtime bots.cmd is not ASCII");
    expect(/^[\x00-\x7F]*$/.test(readFileSync(join(runtimeBin, WINDOWS_HELPER), "utf8")), "runtime helper is not ASCII");
    const shellBots = readFileSync(join(runtimeBin, "bots"), "utf8");
    expect(shellBots.includes("/" + (process.env.SystemDrive || "C:").slice(0, 1).toLowerCase() + "/") ||
      shellBots.includes("/c/") || !shellBots.includes("\\"), "runtime POSIX shim should use MSYS-friendly slashes");

    const explicitEnv = { ...childEnv, HB_BIN: runtimeBin };
    const pathEnv = withPath(childEnv, [sessionBin]);
    const pairExplicitEnv = { ...explicitEnv, pair: "PAIR_ENV_SHOULD_NOT_BE_EXPANDED" };
    const pairPathEnv = withPath(pairExplicitEnv, [runtimeBin]);
    let result = runCmd("runtime-cmd-explicit", cmdBatchCommand("%HB_BIN%", "--version"), { cwd: target, env: explicitEnv });
    expectOk(result, "runtime cmd explicit --version failed");
    expect(result.stdout.trim() === expectedVersion, `runtime cmd explicit version: ${result.stdout}`);
    result = runCmd("runtime-cmd-pair-path", "bots --version", { cwd: target, env: pairPathEnv });
    expectOk(result, "runtime cmd PATH (pair defined) --version failed");
    expect(result.stdout.trim() === expectedVersion, `runtime cmd pair PATH version: ${result.stdout}`);
    result = runPowerShell("runtime-ps-path", "& bots --version; exit $LASTEXITCODE", { cwd: target, env: pathEnv });
    expectOk(result, "runtime PowerShell PATH --version failed");
    expect(result.stdout.trim() === expectedVersion, `runtime PowerShell version: ${result.stdout}`);
    result = runPowerShell("runtime-ps-explicit",
      '& (Join-Path $env:HB_BIN "bots.cmd") --version; exit $LASTEXITCODE', { cwd: target, env: explicitEnv });
    expectOk(result, "runtime PowerShell explicit --version failed");

    // Replace the sandbox Skill entry with a fixture CLI to verify launcher arguments/cwd/exit fidelity.
    writeFileSync(skillEntry, FIXTURE_CLI, "utf8");
    const probeCwd = join(sandbox, `runtime probe cwd ${TRICKY}`);
    mkdirSync(probeCwd, { recursive: true });
    const probeEnv = { ...pairExplicitEnv, HERDR_BOTS_PROBE: "runtime-probe" };
    const probePathEnv = withPath(probeEnv, [runtimeBin]);
    const cmdArgs = EXPECTED_PROBE_ARGS.map(cmdQuote).join(" ");
    result = runCmd("runtime-cmd-explicit-probe", cmdBatchCommand("%HB_BIN%", cmdArgs), { cwd: probeCwd, env: probeEnv });
    expectProbe(result, "runtime cmd explicit probe", EXPECTED_PROBE_ARGS, probeCwd, probeEnv);
    result = runCmd("runtime-cmd-path-probe", `bots ${cmdArgs}`, { cwd: probeCwd, env: probePathEnv });
    expectProbe(result, "runtime cmd PATH probe", EXPECTED_PROBE_ARGS, probeCwd, probePathEnv);

    const psEnv = { ...probeEnv, pair: undefined, HERDR_BOTS_PROBE: "runtime-ps-probe" };
    delete psEnv.pair;
    const psPathEnv = withPath(psEnv, [runtimeBin]);
    const psArgs = EXPECTED_PROBE_ARGS.map(psQuote).join(" ");
    result = runPowerShell("runtime-ps-path-probe", `& bots ${psArgs}; exit $LASTEXITCODE`, { cwd: probeCwd, env: psPathEnv });
    const psData = parseProbe(result, "runtime PowerShell PATH probe");
    expect(JSON.stringify(psData.args) === JSON.stringify(EXPECTED_PROBE_ARGS),
      `runtime PS args mismatch: ${JSON.stringify(psData.args)}`);
    expect(samePath(psData.cwd, probeCwd), "runtime PS cwd mismatch");
    expect(psData.env.pair === undefined, `runtime PS pair should be undefined, got ${psData.env.pair}`);
    result = runPowerShell("runtime-ps-explicit-probe",
      `& (Join-Path $env:HB_BIN "bots.cmd") ${psArgs}; exit $LASTEXITCODE`, { cwd: probeCwd, env: { ...psEnv, HB_BIN: runtimeBin } });
    parseProbe(result, "runtime PowerShell explicit probe");

    // Literal percent values introduced via environment expansion must pass through unchanged.
    const percentEnv = {
      ...probeEnv,
      HB_PERCENT_ARG: "100% %pair%",
      HB_SINGLE_ARG: "literal%single",
    };
    result = runCmd("runtime-cmd-percent-args", 'bots probe "%HB_PERCENT_ARG%" "%HB_SINGLE_ARG%"',
      { cwd: probeCwd, env: withPath(percentEnv, [runtimeBin]) });
    const percentData = parseProbe(result, "runtime cmd percent args");
    expect(JSON.stringify(percentData.args) === JSON.stringify(["probe", "100% %pair%", "literal%single"]),
      `runtime percent args mismatch: ${JSON.stringify(percentData.args)}`);

    const gitEnv = { ...childEnv, HB_BOTS_POSIX: msysPath(join(runtimeBin, "bots")) };
    result = runCmd("runtime-cmd-fail", "bots fail 7", { cwd: probeCwd, env: probePathEnv });
    expectStatus(result, 7, "runtime cmd PATH failure exit code");
    result = runCmd("runtime-cmd-fail-explicit", cmdBatchCommand("%HB_BIN%", "fail 42"),
      { cwd: probeCwd, env: probeEnv });
    expectStatus(result, 42, "runtime cmd explicit failure exit code");
    result = runPowerShell("runtime-ps-fail", "& bots fail 7; exit $LASTEXITCODE", { cwd: probeCwd, env: psPathEnv });
    expectStatus(result, 7, "runtime PowerShell PATH failure exit code");
    result = runPowerShell("runtime-ps-fail-explicit",
      '& (Join-Path $env:HB_BIN "bots.cmd") fail 42; exit $LASTEXITCODE',
      { cwd: probeCwd, env: { ...psEnv, HB_BIN: runtimeBin } });
    expectStatus(result, 42, "runtime PowerShell explicit failure exit code");
    result = invoke("runtime-gitbash-fail", bashExe, ["-c", 'exec /bin/sh "$HB_BOTS_POSIX" fail 3'],
      { cwd: probeCwd, env: gitEnv });
    expectStatus(result, 3, "runtime Git Bash failure exit code");

    // Parent shells must continue after the launcher returns a real nonzero exit code.
    result = runCmd("runtime-cmd-parent-continue",
      "bots fail 7 & if errorlevel 7 (echo HB_AFTER_FAIL & exit /b 7) else exit /b 99",
      { cwd: probeCwd, env: probePathEnv });
    expectStatus(result, 7, "runtime cmd parent shell continuation exit code");
    expect(result.stdout.includes("HB_AFTER_FAIL"), `runtime cmd parent did not continue: ${result.stdout}`);
    result = runPowerShell("runtime-ps-parent-continue",
      '& bots fail 7; $code = $LASTEXITCODE; if ($code -eq 7) { Write-Output "PS_PARENT_OK" }; exit $code',
      { cwd: probeCwd, env: psPathEnv });
    expectStatus(result, 7, "runtime PowerShell parent shell continuation exit code");
    expect(result.stdout.includes("PS_PARENT_OK"), `runtime PowerShell parent did not continue: ${result.stdout}`);

    result = invoke("runtime-gitbash-version", bashExe, ["-c", 'exec /bin/sh "$HB_BOTS_POSIX" --version'],
      { cwd: probeCwd, env: gitEnv });
    expectOk(result, "runtime POSIX shim via Git Bash --version failed");
    expect(result.stdout.trim() === FIXTURE_VERSION, `runtime Git Bash version: ${result.stdout}`);

    const stateCommand = [
      "echo HB_BEGIN",
      "echo HB_CP1", "chcp", "echo HB_CP2",
      "echo HB_CWD1", "cd", "echo HB_CWD2",
      "echo HB_PAIR_BEFORE=%pair%",
      "echo HB_PROBE_BEFORE=%HERDR_BOTS_PROBE%",
      '"%HB_BIN%\\bots.cmd" --version',
      "echo HB_CP3", "chcp", "echo HB_CP4",
      "echo HB_CWD3", "cd", "echo HB_CWD4",
      "echo HB_PAIR_AFTER=%pair%",
      "echo HB_PROBE_AFTER=%HERDR_BOTS_PROBE%",
      "echo HB_END",
    ].join(" & ");
    result = runCmd("runtime-cmd-console-state", stateCommand, { cwd: probeCwd, env: probeEnv });
    expectOk(result, "runtime cmd console state check command failed");
    const outLines = result.stdout.split(/\r?\n/).map(line => line.trim());
    const indexOf = (marker) => {
      const index = outLines.indexOf(marker);
      expect(index >= 0, `missing marker ${marker} in cmd state output:\n${result.stdout}`);
      return index;
    };
    const cp1 = parseCodePage(outLines[indexOf("HB_CP1") + 1]);
    const cp3 = parseCodePage(outLines[indexOf("HB_CP3") + 1]);
    expect(cp1 === consoleCodePage && cp3 === consoleCodePage,
      `cmd code page changed: before=${cp1} after=${cp3} initial=${consoleCodePage}`);
    expect(outLines[indexOf("HB_CWD1") + 1] === outLines[indexOf("HB_CWD3") + 1], "cmd cwd changed");
    expect(outLines.includes(`HB_PAIR_BEFORE=${pairExplicitEnv.pair}`), "pair before marker missing");
    expect(outLines.includes(`HB_PAIR_AFTER=${pairExplicitEnv.pair}`), "pair env changed");
    expect(outLines.includes("HB_PROBE_BEFORE=runtime-probe"), "probe before marker missing");
    expect(outLines.includes("HB_PROBE_AFTER=runtime-probe"), "probe env changed");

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
    result = runPowerShell("runtime-ps-state", psState, { cwd: probeCwd, env: psPathEnv });
    expectOk(result, "runtime PowerShell console state check failed");
    expect(result.stdout.trim() === "STATE_OK", `runtime PS state marker: ${result.stdout}`);
  });

  step("npm-global-local-skill", () => {
    const npmHome = join(sandbox, `npm home ${TRICKY}`);
    const npmPrefix = join(sandbox, `npm prefix ${TRICKY}`);
    const npmCache = join(sandbox, `npm cache ${TRICKY}`);
    const npmTemp = join(sandbox, `npm temp ${TRICKY}`);
    for (const dir of [
      npmHome,
      npmPrefix,
      npmCache,
      npmTemp,
      join(npmHome, "AppData", "Local"),
      join(npmHome, "AppData", "Roaming"),
      join(npmHome, ".herdr-bots", "bots.local", "helper"),
    ]) mkdirSync(dir, { recursive: true });
    const personalConfig = "{ // personal config\n}\n";
    writeFileSync(join(npmHome, ".herdr-bots", "config.local.jsonc"), personalConfig, "utf8");
    writeFileSync(join(npmHome, ".herdr-bots", "bots.local", "helper", "AGENTS.local.md"), "private memory\n", "utf8");
    const baseNpmEnv = makeEnv(npmHome, npmTemp, [nodeDir]);
    const npmEnv = {
      ...baseNpmEnv,
      pair: "PAIR_ENV_SHOULD_NOT_BE_EXPANDED",
      npm_config_prefix: npmPrefix,
      npm_config_cache: npmCache,
      npm_config_userconfig: join(npmHome, ".npmrc"),
      npm_config_globalconfig: join(npmHome, "globalnpmrc"),
      npm_config_offline: "true",
      npm_config_audit: "false",
      npm_config_fund: "false",
      npm_config_update_notifier: "false",
      npm_config_registry: "http://127.0.0.1:9",
      npm_config_loglevel: "error",
    };
    const source = copySkill("npm source skill");
    let result = runNpm("npm-install-links", ["install", "-g", "--install-links", source], { cwd: sandbox, env: npmEnv });
    expectOk(result, "offline npm install -g --install-links failed");
    const globalPaths = npmGlobalPaths(npmPrefix);
    expect(existsSync(globalPaths.packageDir), "npm global package directory missing");
    expect(lstatSync(globalPaths.packageDir).isDirectory() && !lstatSync(globalPaths.packageDir).isSymbolicLink(),
      "npm --install-links did not copy the package");
    expect(existsSync(globalPaths.bin), "npm global bots.cmd shim missing");
    const npmPathEnv = withPath(npmEnv, [npmPrefix]);
    result = runCmd("npm-cmd-path-version", "bots.cmd --version", { cwd: sandbox, env: npmPathEnv });
    expectOk(result, "npm global bots.cmd via cmd PATH failed");
    expect(result.stdout.trim() === expectedVersion, `npm global cmd version: ${result.stdout}`);
    const npmPathNoPair = { ...npmPathEnv };
    delete npmPathNoPair.pair;
    result = runPowerShell("npm-ps-path-version", "& bots.cmd --version; exit $LASTEXITCODE", { cwd: sandbox, env: npmPathNoPair });
    expectOk(result, "npm global bots.cmd via PowerShell PATH failed");
    expect(result.stdout.trim() === expectedVersion, `npm global PS version: ${result.stdout}`);

    // Same-version reinstall refreshes copied files.
    const marker = "# NPM_UPDATE_MARKER\n";
    writeFileSync(join(source, "SKILL.md"), `${readFileSync(join(source, "SKILL.md"), "utf8")}\n${marker}`, "utf8");
    result = runNpm("npm-reinstall", ["install", "-g", "--install-links", source], { cwd: sandbox, env: npmEnv });
    expectOk(result, "npm reinstall failed");
    expect(readFileSync(join(globalPaths.packageDir, "SKILL.md"), "utf8").includes(marker),
      "npm reinstall did not refresh copied Skill files");
    expect(existsSync(join(npmPrefix, "bots.ps1")), "npm global bots.ps1 shim missing");

    // Source deletion after copy install must not break the global entry; uninstall cleans everything.
    rmSync(source, { recursive: true, force: true });
    result = runCmd("npm-cmd-after-source-delete", "bots.cmd --version", { cwd: sandbox, env: npmPathEnv });
    expectOk(result, "npm global entry failed after source deletion");
    result = runNpm("npm-uninstall", ["uninstall", "-g", "herdr-bots"], { cwd: sandbox, env: npmEnv });
    expectOk(result, "npm uninstall -g herdr-bots failed");
    expect(!existsSync(globalPaths.bin), "npm uninstall left bots.cmd");
    expect(!existsSync(globalPaths.shellBin), "npm uninstall left bots");
    expect(!existsSync(globalPaths.psBin), "npm uninstall left bots.ps1");
    expect(!existsSync(globalPaths.packageDir), "npm uninstall left package directory");
    expect(entries(npmPrefix).length === 0, `unexpected npm prefix residue: ${entries(npmPrefix).join(", ")}`);
    expect(readFileSync(join(npmHome, ".herdr-bots", "config.local.jsonc"), "utf8") === personalConfig,
      "npm uninstall changed personal config");
    expect(readFileSync(join(npmHome, ".herdr-bots", "bots.local", "helper", "AGENTS.local.md"), "utf8") === "private memory\n",
      "npm uninstall changed personal memory");
    result = runNpm("npm-uninstall-again", ["uninstall", "-g", "herdr-bots"], { cwd: sandbox, env: npmEnv });
    expectOk(result, "second npm uninstall was not idempotent");

    // Hand-written launcher protection: npm fails EEXIST and preserves the file.
    const sourceB = copySkill("npm conflict source");
    writeFileSync(globalPaths.bin, "@echo off\r\necho user-owned\r\n", "utf8");
    result = runNpm("npm-handwritten-conflict", ["install", "-g", "--install-links", sourceB], { cwd: sandbox, env: npmEnv });
    expect(result.status !== 0, "npm install should fail on a hand-written launcher");
    expect(`${result.stdout}\n${result.stderr}`.toLowerCase().includes("eexist"), "npm conflict did not report EEXIST");
    expect(readFileSync(globalPaths.bin, "utf8") === "@echo off\r\necho user-owned\r\n",
      "npm overwrote a hand-written launcher");
    expect(!existsSync(globalPaths.packageDir), "failed npm install left a package directory");
    rmSync(globalPaths.bin);

    // Partial Windows shim conflict: only bots.ps1 exists as a hand-written file; npm checks the shim set and aborts.
    writeFileSync(globalPaths.psBin, "# user-owned ps1\n", "utf8");
    result = runNpm("npm-partial-shim-conflict", ["install", "-g", "--install-links", sourceB], { cwd: sandbox, env: npmEnv });
    expect(result.status !== 0, "npm install should fail on a partial hand-written shim set");
    expect(`${result.stdout}\n${result.stderr}`.toLowerCase().includes("eexist"), "partial shim conflict did not report EEXIST");
    expect(readFileSync(globalPaths.psBin, "utf8") === "# user-owned ps1\n", "npm changed a hand-written bots.ps1");
    expect(!existsSync(globalPaths.bin), "failed partial shim install created bots.cmd");
    expect(!existsSync(globalPaths.shellBin), "failed partial shim install created bots");
    expect(!existsSync(globalPaths.packageDir), "failed partial shim install left a package directory");
    rmSync(globalPaths.psBin);

    // Combined conflict: hand-written bots.cmd plus a foreign package directory; both stay untouched on failure.
    mkdirSync(globalPaths.packageDir, { recursive: true });
    const foreignFile = join(globalPaths.packageDir, "keep.txt");
    writeFileSync(foreignFile, "user-owned\n", "utf8");
    writeFileSync(globalPaths.bin, "@echo off\r\necho user-owned\r\n", "utf8");
    result = runNpm("npm-combined-conflict", ["install", "-g", "--install-links", sourceB], { cwd: sandbox, env: npmEnv });
    expect(result.status !== 0, "npm install should fail on combined launcher/package conflicts");
    expect(`${result.stdout}\n${result.stderr}`.toLowerCase().includes("eexist"), "combined conflict did not report EEXIST");
    expect(readFileSync(globalPaths.bin, "utf8") === "@echo off\r\necho user-owned\r\n",
      "combined conflict changed the hand-written bots.cmd");
    const combinedPreserved = existsSync(foreignFile);
    observations.push({ id: "combined-launcher-package-conflict", preserved: combinedPreserved });
    expect(combinedPreserved, "combined conflict removed a file from the foreign package directory");
    rmSync(globalPaths.bin);
    rmSync(globalPaths.packageDir, { recursive: true, force: true });

    // Foreign package directory without a launcher conflict: record whether npm replaces it.
    mkdirSync(globalPaths.packageDir, { recursive: true });
    writeFileSync(foreignFile, "user-owned\n", "utf8");
    result = runNpm("npm-foreign-package-dir", ["install", "-g", "--install-links", sourceB], { cwd: sandbox, env: npmEnv });
    expectOk(result, "npm install over a foreign package directory failed");
    const preserved = existsSync(foreignFile);
    observations.push({ id: "foreign-package-directory", preserved });
    logLine(`OBSERVATION foreign-package-directory preserved=${preserved} (preflight backup guidance required)`);
    expect(JSON.parse(readFileSync(join(globalPaths.packageDir, "package.json"), "utf8")).name === "herdr-bots",
      "npm did not install herdr-bots over the foreign package directory");
    expectOk(runNpm("npm-cleanup-conflict", ["uninstall", "-g", "herdr-bots"], { cwd: sandbox, env: npmEnv }),
      "npm cleanup uninstall failed");
    expect(entries(npmPrefix).length === 0, `unexpected npm prefix residue after cleanup: ${entries(npmPrefix).join(", ")}`);

    // Partial update risk: with npm-owned package installed, replacing bots.cmd by hand and reinstalling may overwrite it.
    expectOk(runNpm("npm-partial-update-install", ["install", "-g", "--install-links", sourceB], { cwd: sandbox, env: npmEnv }),
      "npm install for partial update risk failed");
    writeFileSync(globalPaths.bin, "@echo off\r\necho user-edited\r\n", "utf8");
    result = runNpm("npm-partial-update-reinstall", ["install", "-g", "--install-links", sourceB], { cwd: sandbox, env: npmEnv });
    const overwritten = result.status === 0 && readFileSync(globalPaths.bin, "utf8") !== "@echo off\r\necho user-edited\r\n";
    observations.push({ id: "reinstall-modified-launcher", status: result.status, overwritten });
    logLine(`OBSERVATION reinstall-modified-launcher status=${result.status} overwritten=${overwritten}`);
    if (result.status === 0) {
      expectOk(runCmd("npm-partial-update-version", "bots.cmd --version", { cwd: sandbox, env: npmPathEnv }),
        "npm-installed entry failed after partial update");
    } else {
      expect(readFileSync(globalPaths.bin, "utf8") === "@echo off\r\necho user-edited\r\n",
        "failed partial update did not preserve the hand-written launcher");
    }
    result = runNpm("npm-partial-update-cleanup", ["uninstall", "-g", "herdr-bots"], { cwd: sandbox, env: npmEnv });
    expectOk(result, "npm partial-update cleanup uninstall failed");
    for (const leftover of [globalPaths.bin, globalPaths.shellBin, globalPaths.psBin]) {
      if (existsSync(leftover)) rmSync(leftover);
    }
    expect(entries(npmPrefix).length === 0, `unexpected npm prefix residue after partial update cleanup: ${entries(npmPrefix).join(", ")}`);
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
  const cleanup = cleanupSandbox({ sandboxBase, keepSandbox: options.keepSandbox });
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
    npm: npmVersion,
    gitBash: bashExe,
    cmdCodePage: consoleCodePage,
    repo,
    evidenceDir,
    evidenceMode,
    sandboxBase,
    keepSandbox: options.keepSandbox,
    observations,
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
