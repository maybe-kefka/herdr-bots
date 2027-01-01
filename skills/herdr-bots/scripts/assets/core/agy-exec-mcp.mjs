#!/usr/bin/env node
// Zero-dependency stdio MCP server for AGY sessions (Plan B).
// Exposes three orthogonal tools that delegate to the session's own bots/hc/board
// binaries and session-context.json instead of duplicating their business logic.
import { spawn } from "node:child_process";
import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { isBareHcRunCli, segmentLaunchesBareCli } from "./bare-hc-run.mjs";

const SERVER_NAME = "herdr-bots-exec";
const SERVER_VERSION = "0.1.0";
const DEFAULT_PROTOCOL_VERSION = "2025-06-18";
const DEFAULT_CLI_TIMEOUT_SEC = 30;
const MAX_CLI_TIMEOUT_SEC = 60;
const OUTPUT_LIMIT = 200_000;
const JOB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const ACTIONS = ["ls", "log", "stop", "hint"];
const BARE_RUN_MESSAGE = "refusing bare `hc run <pi|agy|codex>` because it bypasses herdr-bots isolation; use `bots resolve`, `bots run` or `bots team run` instead.";

class InputError extends Error {}
class MethodNotFoundError extends Error {}

function isRecord(value) { return typeof value === "object" && value !== null && !Array.isArray(value); }

function parseContextPath(argv) {
  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--context" && argv[index + 1]) {
      index += 1;
      return resolve(argv[index]);
    }
    if (arg.startsWith("--context=")) return resolve(arg.slice("--context=".length));
  }
  return join(process.cwd(), "session-context.json");
}

function readContext(contextPath) {
  try { const parsed = JSON.parse(readFileSync(contextPath, "utf8")); return isRecord(parsed) ? parsed : {}; }
  catch { return {}; }
}

function isExecutable(file) {
  try { return statSync(file).isFile() && (accessSync(file, constants.X_OK), true); }
  catch { return false; }
}

function executableExtensions() { return process.platform === "win32" ? [".exe", ".cmd", ".bat", ".com"] : [""]; }

function findOnPath(name, pathValue = process.env.PATH ?? "") {
  for (const dir of pathValue.split(delimiter)) {
    if (!dir) continue;
    for (const ext of executableExtensions()) {
      const candidate = join(dir, name + ext);
      if (isExecutable(candidate)) return candidate;
    }
  }
  return null;
}

function boardAvailable(context) {
  return context.boardEnabled === true && findOnPath("board", process.env.PATH ?? "") !== null;
}

function childEnv(context) {
  const env = { ...process.env };
  if (typeof context.home === "string" && context.home && !env.HERDR_BOTS_HOME) env.HERDR_BOTS_HOME = context.home;
  if (typeof context.bot === "string" && context.bot && !env.BOTS_CURRENT_BOT) env.BOTS_CURRENT_BOT = context.bot;
  if (typeof context.team === "string" && context.team && !env.BOTS_CURRENT_TEAM) env.BOTS_CURRENT_TEAM = context.team;
  if (typeof context.role === "string" && context.role && !env.BOTS_CURRENT_ROLE) env.BOTS_CURRENT_ROLE = context.role;
  if (context.mode === "ro") env.BOTS_CURRENT_MODE = "ro";
  return env;
}

function capture() {
  let text = "";
  let truncated = false;
  return {
    push(chunk) {
      if (text.length >= OUTPUT_LIMIT) {
        truncated = true;
        return;
      }
      text += chunk;
      if (text.length > OUTPUT_LIMIT) {
        text = text.slice(0, OUTPUT_LIMIT);
        truncated = true;
      }
    },
    result() {
      return { text, truncated };
    },
  };
}

function spawnSpec(bin, args, resolved) {
  if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(resolved)) {
    const quote = token => (/[\s"&|<>^]/.test(token) ? `"${token.replace(/"/g, '\\"')}"` : token);
    return {
      command: process.env.ComSpec ?? "cmd.exe",
      args: ["/d", "/s", "/c", `"${resolved}" ${args.map(quote).join(" ")}`],
      options: { windowsVerbatimArguments: true },
    };
  }
  return { command: resolved, args, options: {} };
}

function failedResult(message) {
  return { stdout: "", stderr: "", exitCode: null, signal: null, timedOut: false, spawnError: message, truncated: false };
}

function runCommand(bin, args, { env, cwd, timeoutMs } = {}) {
  return new Promise(resolvePromise => {
    const pathValue = env?.PATH ?? process.env.PATH ?? "";
    const resolved = /[\\/]/.test(bin) ? bin : findOnPath(bin, pathValue);
    if (!resolved) {
      resolvePromise(failedResult(`command not found on PATH: ${bin}`));
      return;
    }
    const spec = spawnSpec(bin, args, resolved);
    const stdout = capture();
    const stderr = capture();
    let child;
    try {
      child = spawn(spec.command, spec.args, {
        cwd, env, stdio: ["ignore", "pipe", "pipe"], shell: false, windowsHide: true, ...spec.options,
      });
    } catch (error) {
      resolvePromise(failedResult(error instanceof Error ? error.message : String(error)));
      return;
    }
    let settled = false;
    let timedOut = false;
    let timer = null;
    let fallback = null;
    const finish = (exitCode, signal, spawnError = null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (fallback) clearTimeout(fallback);
      const out = stdout.result();
      const err = stderr.result();
      resolvePromise({
        stdout: out.text, stderr: err.text, exitCode, signal, timedOut, spawnError,
        truncated: out.truncated || err.truncated,
      });
    };
    child.stdout.on("data", chunk => stdout.push(String(chunk)));
    child.stderr.on("data", chunk => stderr.push(String(chunk)));
    child.on("error", error => finish(null, null, error instanceof Error ? error.message : String(error)));
    child.on("close", (code, signal) => finish(code, signal));
    if (timeoutMs !== undefined) {
      timer = setTimeout(() => {
        timedOut = true;
        try { child.kill("SIGKILL"); } catch { /* already gone */ }
        fallback = setTimeout(() => finish(null, "SIGKILL"), 500);
        if (fallback.unref) fallback.unref();
      }, timeoutMs);
      if (timer.unref) timer.unref();
    }
  });
}

function resultText(text, isError) { return { content: [{ type: "text", text }], isError }; }

function commandResult(run, label, timeoutMs) {
  const body = [run.stdout, run.stderr].filter(Boolean).join("").trimEnd();
  const suffix = body ? `\n${body}` : "";
  const truncated = run.truncated ? "\n[output truncated]" : "";
  if (run.spawnError) return resultText(`${label}: ${run.spawnError}${suffix}${truncated}`, true);
  if (run.timedOut) {
    return resultText(`${label} timed out after ${timeoutMs / 1000}s and was terminated.${suffix}${truncated}`, true);
  }
  if (run.exitCode !== 0 || run.signal) {
    const status = run.signal ? `signal ${run.signal}` : `exit ${run.exitCode}`;
    return resultText(`${label} failed (${status}).${suffix}${truncated}`, true);
  }
  return resultText(body || "(no output)", false);
}

function assertKnown(args, allowed) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw new InputError(`Unknown argument "${key}".`);
  }
}

function optionalString(args, key) {
  if (args[key] === undefined) return undefined;
  if (typeof args[key] !== "string" || !args[key].trim() || args[key].includes("\0")) {
    throw new InputError(`Argument "${key}" must be a non-empty string.`);
  }
  return args[key];
}

function optionalBoolean(args, key) {
  if (args[key] === undefined) return undefined;
  if (typeof args[key] !== "boolean") throw new InputError(`Argument "${key}" must be a boolean.`);
  return args[key];
}

function optionalNumber(args, key, { minimum = 0, integer = false } = {}) {
  if (args[key] === undefined) return undefined;
  const value = args[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || (integer && !Number.isSafeInteger(value))) {
    const kind = integer ? "a non-negative integer" : "a non-negative finite number";
    throw new InputError(`Argument "${key}" must be ${kind}.`);
  }
  return value;
}

function stringArray(args, key) {
  const value = args[key];
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || item.includes("\0"))) {
    throw new InputError(`Argument "${key}" must be an array of strings without NUL bytes.`);
  }
  return [...value];
}

function jobIdOf(args) {
  const jobId = args.jobId;
  if (typeof jobId !== "string" || !JOB_ID_PATTERN.test(jobId) || jobId.includes("..")) {
    throw new InputError('Argument "jobId" must be a valid job id.');
  }
  return jobId;
}

function toolDefinitions(context) {
  const board = boardAvailable(context);
  const bins = board ? ["bots", "board", "hc"] : ["bots", "hc"];
  const herdrDescription = board
    ? "Run a bounded short-lived bots, board or hc orchestration command (default 30s, max 60s). Rejects hc wait, bare hc run coding CLIs and bots exec (use bots_exec/bots_exec_manage)."
    : "Run a bounded short-lived bots or hc orchestration command (default 30s, max 60s). Rejects hc wait, bare hc run coding CLIs and bots exec (use bots_exec/bots_exec_manage).";
  return [
    {
      name: "bots_exec",
      description: "Run a managed background command through `bots exec` (hc run --bg --rm) with logs, ownership and [JOB] delivery. Prefer argv; command wraps bash -lc/cmd /c. Rejects bare hc run pi|agy|codex.",
      inputSchema: {
        type: "object",
        properties: {
          argv: { type: "array", items: { type: "string" }, description: "Command argv (preferred, no shell)." },
          command: { type: "string", description: "Shell command line run through bash -lc or cmd /c inside bots exec." },
          name: { type: "string", description: "Human-readable job name." },
          cwd: { type: "string", description: "Working directory for the managed command." },
          scope: { type: "string", description: "Scope label recorded on job metadata and hc labels." },
          wait: { type: "boolean", description: "Wait for completion and return the exit code." },
          timeoutSec: { type: "number", minimum: 0, description: "With wait: seconds before bots exec returns 124 (0 waits indefinitely)." },
          hintIntervalSec: { type: "number", minimum: 0, description: "Seconds between [JOB_HINT] reminders (0 disables)." },
        },
        additionalProperties: false,
      },
    },
    {
      name: "bots_exec_manage",
      description: "Manage managed jobs: ls (list), log (tail logs), stop (terminate owned job) or hint (update reminder interval). Delegates to bots exec subcommands.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ACTIONS, description: "Management action." },
          jobId: { type: "string", description: "Job id for log, stop and hint." },
          tail: { type: "integer", minimum: 0, description: "With log: number of trailing lines." },
          interval: { type: "number", minimum: 0, description: "With hint: reminder interval in seconds (0 disables)." },
          all: { type: "boolean", description: "With ls: include every stored record." },
          json: { type: "boolean", description: "Request structured JSON output." },
        },
        required: ["action"],
        additionalProperties: false,
      },
    },
    {
      name: "herdr_cli",
      description: herdrDescription,
      inputSchema: {
        type: "object",
        properties: {
          bin: { type: "string", enum: bins, description: "Executable to run from the session PATH." },
          args: { type: "array", items: { type: "string" }, description: "Arguments passed directly without a shell." },
          timeoutSec: { type: "number", exclusiveMinimum: 0, maximum: MAX_CLI_TIMEOUT_SEC, description: "Timeout in seconds (default 30, capped at 60)." },
        },
        required: ["bin", "args"],
        additionalProperties: false,
      },
    },
  ];
}

function validateBotsExec(args) {
  assertKnown(args, ["argv", "command", "name", "cwd", "scope", "wait", "timeoutSec", "hintIntervalSec"]);
  const hasArgv = args.argv !== undefined;
  const hasCommand = args.command !== undefined;
  if (hasArgv === hasCommand) throw new InputError('Provide exactly one of "argv" or "command".');
  let commandArgv;
  if (hasArgv) {
    commandArgv = stringArray(args, "argv");
    if (commandArgv.length === 0 || !commandArgv[0].trim()) throw new InputError('Argument "argv" must be a non-empty command.');
    if (segmentLaunchesBareCli(commandArgv)) return { reject: `bots_exec: ${BARE_RUN_MESSAGE}` };
  } else {
    if (typeof args.command !== "string" || !args.command.trim() || args.command.includes("\0")) {
      throw new InputError('Argument "command" must be a non-empty string without NUL bytes.');
    }
    if (isBareHcRunCli(args.command)) return { reject: `bots_exec: ${BARE_RUN_MESSAGE}` };
    commandArgv = process.platform === "win32" ? ["cmd", "/c", args.command] : ["bash", "-lc", args.command];
  }
  const name = optionalString(args, "name");
  const cwd = optionalString(args, "cwd");
  const scope = optionalString(args, "scope");
  const wait = optionalBoolean(args, "wait");
  const timeoutSec = optionalNumber(args, "timeoutSec");
  const hintIntervalSec = optionalNumber(args, "hintIntervalSec");
  const argv = ["exec"];
  if (name !== undefined) argv.push("--name", name);
  if (cwd !== undefined) argv.push("--cwd", cwd);
  if (scope !== undefined) argv.push("--scope", scope);
  if (wait === true) argv.push("--wait");
  if (timeoutSec !== undefined) argv.push("--timeout", String(timeoutSec));
  if (hintIntervalSec !== undefined) argv.push("--hint-interval", String(hintIntervalSec));
  argv.push("--", ...commandArgv);
  return { argv };
}

function validateManage(args) {
  assertKnown(args, ["action", "jobId", "tail", "interval", "all", "json"]);
  const action = args.action;
  if (typeof action !== "string" || !ACTIONS.includes(action)) {
    throw new InputError(`Argument "action" must be one of: ${ACTIONS.join(", ")}.`);
  }
  const perAction = { ls: ["all"], log: ["jobId", "tail"], stop: ["jobId"], hint: ["jobId", "interval"] }[action];
  for (const key of Object.keys(args)) {
    if (key !== "action" && key !== "json" && !perAction.includes(key)) {
      throw new InputError(`Argument "${key}" is not valid for action "${action}".`);
    }
  }
  const json = optionalBoolean(args, "json");
  if (action === "ls") {
    const argv = ["exec", "ls"];
    if (optionalBoolean(args, "all")) argv.push("--all");
    if (json) argv.push("--json");
    return { argv };
  }
  const jobId = jobIdOf(args);
  if (action === "log") {
    const argv = ["exec", "log", jobId];
    const tail = optionalNumber(args, "tail", { integer: true });
    if (tail !== undefined) argv.push("--tail", String(tail));
    if (json) argv.push("--json");
    return { argv };
  }
  if (action === "stop") {
    const argv = ["exec", "stop", jobId];
    if (json) argv.push("--json");
    return { argv };
  }
  const interval = optionalNumber(args, "interval");
  if (interval === undefined) throw new InputError('Action "hint" requires "interval".');
  const argv = ["exec", "hint", jobId, "--interval", String(interval)];
  if (json) argv.push("--json");
  return { argv };
}

function firstPositional(tokens) {
  for (const token of tokens) {
    if (token === "--") return null;
    if (!token.startsWith("-") || token === "-") return token;
  }
  return null;
}

function validateHerdrCli(args, context) {
  assertKnown(args, ["bin", "args", "timeoutSec"]);
  const bin = args.bin;
  const board = boardAvailable(context);
  if (bin === "board" && !board) {
    return { reject: 'herdr_cli: bin "board" is not available in this session (no Board permission).' };
  }
  const bins = board ? ["bots", "board", "hc"] : ["bots", "hc"];
  if (typeof bin !== "string" || !bins.includes(bin)) {
    throw new InputError(`Argument "bin" must be one of: ${bins.join(", ")}.`);
  }
  const cliArgs = stringArray(args, "args");
  let timeoutSec = optionalNumber(args, "timeoutSec");
  if (args.timeoutSec !== undefined && timeoutSec === 0) throw new InputError('Argument "timeoutSec" must be greater than 0.');
  if (timeoutSec === undefined) timeoutSec = DEFAULT_CLI_TIMEOUT_SEC;
  timeoutSec = Math.min(timeoutSec, MAX_CLI_TIMEOUT_SEC);
  if (bin === "hc") {
    if (firstPositional(cliArgs) === "wait") {
      return { reject: "herdr_cli: `hc wait` is blocked because it blocks the session; use bots_exec (with wait/timeoutSec) instead." };
    }
    if (segmentLaunchesBareCli(["hc", ...cliArgs])) {
      return { reject: `herdr_cli: ${BARE_RUN_MESSAGE}` };
    }
  }
  if (bin === "bots" && firstPositional(cliArgs) === "exec") {
    return { reject: "herdr_cli: `bots exec` is blocked here; use the bots_exec and bots_exec_manage tools instead." };
  }
  return { bin, cliArgs, timeoutMs: timeoutSec * 1000 };
}

function discoverResult() {
  return {
    protocolVersion: DEFAULT_PROTOCOL_VERSION,
    serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    capabilities: { tools: {} },
  };
}

function initializeResult(params) {
  const requested = isRecord(params) && typeof params.protocolVersion === "string" ? params.protocolVersion : "";
  return {
    protocolVersion: requested || DEFAULT_PROTOCOL_VERSION,
    capabilities: { tools: {} },
    serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
  };
}

async function callTool(params, contextPath) {
  if (!isRecord(params) || typeof params.name !== "string") throw new InputError("tools/call requires a tool name.");
  if (params.arguments !== undefined && !isRecord(params.arguments)) throw new InputError("tools/call arguments must be an object.");
  const args = params.arguments ?? {};
  const context = readContext(contextPath);
  if (params.name === "bots_exec") {
    const plan = validateBotsExec(args);
    if (plan.reject) return resultText(plan.reject, true);
    const run = await runCommand("bots", plan.argv, { env: childEnv(context), cwd: process.cwd() });
    return commandResult(run, "bots_exec");
  }
  if (params.name === "bots_exec_manage") {
    const plan = validateManage(args);
    const run = await runCommand("bots", plan.argv, { env: childEnv(context), cwd: process.cwd() });
    return commandResult(run, "bots_exec_manage");
  }
  if (params.name === "herdr_cli") {
    const plan = validateHerdrCli(args, context);
    if (plan.reject) return resultText(plan.reject, true);
    const run = await runCommand(plan.bin, plan.cliArgs, {
      env: childEnv(context), cwd: process.cwd(), timeoutMs: plan.timeoutMs,
    });
    return commandResult(run, `herdr_cli ${plan.bin}`, plan.timeoutMs);
  }
  throw new InputError(`Unknown tool: ${params.name}`);
}

async function dispatch(method, params, contextPath) {
  if (method === "server/discover") return discoverResult();
  if (method === "initialize") return initializeResult(params);
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: toolDefinitions(readContext(contextPath)) };
  if (method === "tools/call") return callTool(params, contextPath);
  throw new MethodNotFoundError(`Method not found: ${method}`);
}

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function writeError(id, code, message) {
  writeMessage({ jsonrpc: "2.0", id, error: { code, message } });
}

async function handleLine(line, contextPath) {
  if (!line.trim()) return null;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return { id: null, error: { code: -32700, message: "Parse error" } };
  }
  if (!isRecord(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string" || !message.method.trim()) {
    const id = isRecord(message) && (typeof message.id === "string" || typeof message.id === "number") ? message.id : null;
    return { id, error: { code: -32600, message: "Invalid Request" } };
  }
  const isNotification = !Object.prototype.hasOwnProperty.call(message, "id") || message.method.startsWith("notifications/");
  if (isNotification) return null;
  const id = message.id;
  try {
    const result = await dispatch(message.method, message.params, contextPath);
    return { result: { jsonrpc: "2.0", id, result } };
  } catch (error) {
    if (error instanceof InputError) return { id, error: { code: -32602, message: error.message } };
    if (error instanceof MethodNotFoundError) return { id, error: { code: -32601, message: error.message } };
    return { id, error: { code: -32603, message: error instanceof Error ? error.message : String(error) } };
  }
}

function startServer() {
  const contextPath = parseContextPath(process.argv);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let queue = Promise.resolve();
  lines.on("line", line => {
    queue = queue.then(async () => {
      const response = await handleLine(line, contextPath);
      if (!response) return;
      if (response.error) writeError(response.id, response.error.code, response.error.message);
      else writeMessage(response.result);
    }).catch(() => {});
  });
}

if (import.meta.main) startServer();
