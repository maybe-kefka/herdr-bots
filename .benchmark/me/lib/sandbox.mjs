import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve, sep } from "node:path";
import { performance } from "node:perf_hooks";
import { parsePiOutput } from "./pi.mjs";
import { ME_DIR } from "./dataset.mjs";

const SYSTEM_DIRS = ["/usr", "/bin", "/lib", "/lib64", "/sbin", "/etc"];
const HARDENING_FLAGS = [
  "--no-extensions",
  "--no-mcp",
  "--no-prompt-templates",
  "--no-themes",
  "--offline",
];

function findExecutable(name) {
  const candidates = name.includes("/")
    ? [resolve(name)]
    : (process.env.PATH || "").split(delimiter).map(dir => join(dir, name));
  const file = candidates.find(candidate => statSync(candidate, { throwIfNoEntry: false })?.isFile());
  if (!file) throw new Error(`Executable not found: ${name}`);
  return realpathSync(file);
}

function stripJsonc(text) {
  let out = "";
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}

function readJsonc(file) {
  return JSON.parse(stripJsonc(readFileSync(file, "utf8")));
}

function extractLaunchEnv(plan) {
  const source = plan?.launch?.envSource;
  if (!source?.file || !Array.isArray(source.path) || source.path.length === 0) return {};
  if (!existsSync(source.file)) return {};
  let value = readJsonc(source.file);
  for (const key of source.path) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, key)) return {};
    value = value[key];
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const env = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === "string") env[key] = val;
  }
  return env;
}

export function createIsolatedHome({ botDir, configSource = null, launchOptions = {}, tmpRoot } = {}) {
  const home = mkdtempSync(join(tmpRoot ?? "/tmp", "me-home-"));
  const meta = join(home, ".herdr-bots");
  const isolatedBot = join(meta, "bots", "me");
  mkdirSync(join(meta, "runtime"), { recursive: true });
  cpSync(botDir, isolatedBot, {
    recursive: true,
    filter: src => {
      const rel = src.slice(resolve(botDir).length).split(sep).join("/");
      if (!rel) return true;
      if (rel.endsWith("AGENTS.local.md") || /\/?memory.*\.md$/i.test(rel)) return false;
      if (rel.includes(".local.")) return false;
      if (rel.split("/").includes(".git")) return false;
      return true;
    },
  });
  const configFile = join(meta, "config.local.jsonc");
  if (configSource) {
    writeFileSync(configFile, readFileSync(configSource, "utf8"), { mode: 0o600 });
  } else {
    const launch = { cli: launchOptions.cli || "pi" };
    for (const key of ["provider", "model", "thinking"]) {
      if (launchOptions[key]) launch[key] = launchOptions[key];
    }
    writeFileSync(configFile, JSON.stringify({ defaults: { launch } }, null, 2) + "\n", { mode: 0o600 });
  }
  return {
    home,
    configFile,
    botDir: isolatedBot,
    cleanup() {
      rmSync(home, { recursive: true, force: true });
    },
  };
}

export function resolveMePlan({ home, cwd, launchOptions = {}, repoRoot = resolve(ME_DIR, "../..") }) {
  const cli = join(repoRoot, "skills/herdr-bots/scripts/bots.mjs");
  if (!existsSync(cli)) throw new Error(`bots.mjs not found at ${cli}`);
  const args = [
    cli, "resolve", "me",
    "--home", home,
    "--cwd", cwd,
    "--mode", "ro",
    "--no-repo",
    "--ephemeral",
    "--bg",
    "--task", "me-eval",
    "--json",
  ];
  for (const key of ["launch", "cli", "provider", "model", "thinking"]) {
    if (launchOptions[key]) args.push(`--${key}`, launchOptions[key]);
  }
  const env = {
    PATH: process.env.PATH || "/usr/bin:/bin",
    HOME: homedir(),
    LANG: "C.UTF-8",
    NO_COLOR: "1",
  };
  const result = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 20000, maxBuffer: 4 * 1024 * 1024, env });
  if (result.error) throw new Error(`resolve me failed: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`resolve me failed (${result.status}): ${(result.stderr || "").trim().slice(0, 500)}`);
  }
  const plan = JSON.parse(result.stdout);
  if (plan.bot?.name !== "me") throw new Error("Resolve plan did not target me");
  if (plan.mode !== "ro") throw new Error(`Resolve plan mode must be ro, got ${plan.mode}`);
  if (plan.launch?.cli !== "pi") throw new Error(`Time-travel evaluator currently supports Pi launch, got ${plan.launch?.cli}`);
  // `bots resolve` returns composed session prompt content in-memory without
  // writing it. Materialize rendered prompt files inside the isolated home only,
  // so the sandbox never fails on a missing prompt path or reads host state.
  const homePrefix = resolve(home) + sep;
  for (const promptFile of plan.cliCommand.context?.promptFiles || []) {
    if (typeof promptFile.rendered !== "string") continue;
    const target = resolve(promptFile.path);
    if (!target.startsWith(homePrefix)) continue;
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    writeFileSync(target, promptFile.rendered, { mode: 0o600 });
  }
  return plan;
}

export function prepareSanitizedPiConfig({ home, plan }) {
  const sourceFile = join(homedir(), ".pi/agent/models.json");
  if (!existsSync(sourceFile)) throw new Error("Local Pi models.json not found");
  const source = JSON.parse(readFileSync(sourceFile, "utf8"));
  const provider = plan.launch.provider;
  let providers = source.providers || {};
  if (provider) {
    if (!providers[provider]) throw new Error(`Pi provider not configured: ${provider}`);
    providers = { [provider]: providers[provider] };
  }
  const agentDir = join(home, ".pi", "agent");
  mkdirSync(agentDir, { recursive: true });
  const modelsFile = join(agentDir, "models.json");
  writeFileSync(modelsFile, JSON.stringify({ providers }, null, 2) + "\n", { mode: 0o600 });
  const settings = { enableInstallTelemetry: false };
  if (provider) settings.defaultProvider = provider;
  if (plan.launch.model) settings.defaultModel = plan.launch.model;
  if (plan.launch.thinking) settings.defaultThinkingLevel = plan.launch.thinking;
  writeFileSync(join(agentDir, "settings.json"), JSON.stringify(settings, null, 2) + "\n", { mode: 0o600 });
  return { agentDir, modelsFile };
}

function addReadOnlyMount(args, seen, path) {
  if (!path || !path.startsWith("/")) return;
  const real = existsSync(path) ? realpathSync(path) : path;
  const key = `${path}\0${real}`;
  if (seen.has(key)) return;
  seen.add(key);
  if (path !== real) args.push("--ro-bind", real, path);
  else args.push("--ro-bind", real, real);
}

function buildCommonSandbox({ home, cwd, exe, env, extraMounts = [], chdir }) {
  const node = realpathSync(process.execPath);
  const modulesIndex = exe.indexOf("/node_modules/");
  const modulesRoot = modulesIndex > 0 ? exe.slice(0, modulesIndex) + "/node_modules" : null;
  const args = [
    "--unshare-all", "--share-net", "--die-with-parent", "--new-session",
    ...SYSTEM_DIRS.flatMap(dir => ["--ro-bind-try", dir, dir]),
    "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
    "--ro-bind", node, node,
  ];
  if (modulesRoot) args.push("--ro-bind-try", modulesRoot, modulesRoot);
  args.push("--bind", home, home);
  const seen = new Set();
  for (const path of extraMounts) addReadOnlyMount(args, seen, path);
  args.push("--ro-bind", cwd, cwd, "--chdir", chdir ?? cwd, "--", exe);
  return { args, node };
}

export function runPiInSandbox({ home, plan, treeDir, prompt, timeout = 180, signal }) {
  const exe = findExecutable(plan.cliCommand.cmd);
  const promptFiles = (plan.cliCommand.context?.promptFiles || []).map(file => file.path);
  const skills = plan.cliCommand.context?.skillPaths || [];
  const extraMounts = [...promptFiles, ...skills];
  const launchEnv = extractLaunchEnv(plan);
  const node = realpathSync(process.execPath);
  const env = {
    PATH: `${dirname(node)}:/usr/bin:/bin`,
    HOME: home,
    TERM: "dumb",
    NO_COLOR: "1",
    LANG: "C.UTF-8",
    TMPDIR: "/tmp",
    ...launchEnv,
  };
  const cmdArgs = [...plan.cliCommand.args, ...HARDENING_FLAGS, "--mode", "json", "--print"];
  const built = buildCommonSandbox({ home, cwd: treeDir, exe, env, extraMounts, chdir: treeDir });
  return executeSandbox([...built.args, ...cmdArgs], env, prompt, timeout, signal);
}

export function runJudgeInSandbox({ home, plan, prompt, timeout = 180, signal, workDir, tmpRoot }) {
  const exe = findExecutable(plan.cliCommand.cmd);
  const launchEnv = extractLaunchEnv(plan);
  const node = realpathSync(process.execPath);
  const env = {
    PATH: `${dirname(node)}:/usr/bin:/bin`,
    HOME: home,
    TERM: "dumb",
    NO_COLOR: "1",
    LANG: "C.UTF-8",
    TMPDIR: "/tmp",
    ...launchEnv,
  };
  const judgeDir = workDir || mkdtempSync(join(tmpRoot || "/tmp", "me-judge-"));
  const args = [];
  if (plan.launch.provider) args.push("--provider", plan.launch.provider);
  if (plan.launch.model) args.push("--model", plan.launch.model);
  if (plan.launch.thinking) args.push("--thinking", plan.launch.thinking);
  args.push(
    "--no-session", "--no-skills", "--no-context-files", "--no-tools",
    ...HARDENING_FLAGS, "--mode", "json", "--print",
  );
  const built = buildCommonSandbox({ home, cwd: judgeDir, exe, env, chdir: judgeDir });
  return executeSandbox([...built.args, ...args], env, prompt, timeout, signal).finally(() => {
    if (!workDir) rmSync(judgeDir, { recursive: true, force: true });
  });
}

export function executeSandbox(args, env, stdin, timeout, signal) {
  return new Promise(resolvePromise => {
    const start = performance.now();
    const child = spawn("/usr/bin/bwrap", args, { detached: true, env, stdio: ["pipe", "pipe", "pipe"] });
    const chunks = [];
    let bytes = 0;
    let stderr = "";
    let status;
    function stop(reason) {
      status ??= reason;
      if (child.pid) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          // Already gone.
        }
      }
    }
    const abort = () => stop("interrupted");
    const timer = setTimeout(() => stop("timeout"), timeout * 1000);
    signal?.addEventListener("abort", abort);
    if (signal?.aborted) abort();
    child.on("error", error => {
      status ??= "error";
      stderr += error.message;
    });
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);
    child.stderr.on("data", chunk => {
      if (stderr.length < 4000) stderr += chunk.toString("utf8");
    });
    child.stdout.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > 16 * 1024 * 1024) stop("output-limit");
      else chunks.push(chunk);
    });
    child.on("close", code => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      const elapsedMs = Math.round(performance.now() - start);
      if (status || code !== 0) {
        return resolvePromise({
          status: status ?? "error",
          code,
          elapsedMs,
          stderr: stderr.slice(0, 1000),
        });
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      return resolvePromise({ ...parsePiOutput(raw), raw, elapsedMs, code });
    });
  });
}

export function createTempRoot(prefix = "me-run-") {
  return mkdtempSync(join(process.env.TMPDIR || "/tmp", prefix));
}
