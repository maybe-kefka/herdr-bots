#!/usr/bin/env node
// Deterministic faux agent driver for system tests. Every reply comes from @earendil-works/pi-ai's
// in-memory faux provider/model (zero network, zero token cost) and is interpreted as either plain
// assistant text or a `bots_scenario` tool call whose actions run real `bots` CLI commands.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createModels } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";

const scenarioPath = process.argv[2];
if (!scenarioPath) {
  process.stderr.write("pi-faux-driver: scenario path required\n");
  process.exit(2);
}
const scenario = JSON.parse(readFileSync(scenarioPath, "utf8"));
const logFile = scenario.logFile ?? null;
const vars = Object.create(null);

// The trace scenario uses the Pi adapter's session identity with the offline provider.
const session = process.argv[4] === "--session-dir" && process.argv[6] === "--session-id"
  ? resolve(process.argv[5], `session_${process.argv[7]}.jsonl`) : null;
if (session) {
  mkdirSync(dirname(session), { recursive: true });
  writeFileSync(session, JSON.stringify({ type: "session", version: 3, id: process.argv[7], cwd: process.cwd() }) + "\n");
}

function sessionMessage(role, content) {
  if (session) appendFileSync(session, JSON.stringify({ type: "message", message: { role, content } }) + "\n");
}

function lookupVar(path) {
  let current = vars;
  for (const part of String(path).split(".")) {
    if (current === null || current === undefined || typeof current !== "object" || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

function interpolate(value) {
  return String(value).replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (match, path) => {
    const resolved = lookupVar(path);
    return resolved === undefined ? match : String(resolved);
  });
}

function log(entry) {
  if (!logFile) return;
  mkdirSync(dirname(logFile), { recursive: true });
  appendFileSync(logFile, `${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`);
}

function status(state) {
  process.stdout.write(`\x1b]7501;state=${state}:app=${session ? "pi" : "faux"}\x07`);
}

function sleep(ms) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function resolvePath(value) {
  return resolve(process.cwd(), value);
}

async function waitForFile(path, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  const full = resolvePath(path);
  while (Date.now() < deadline) {
    try {
      if (statSync(full).isFile() && statSync(full).size > 0) return true;
    } catch { /* not created yet */ }
    await sleep(25);
  }
  return false;
}

async function executeAction(action) {
  if (!action || typeof action !== "object") {
    log({ event: "actionError", error: "invalid action" });
    return;
  }
  if (typeof action.text === "string") {
    process.stdout.write(`${action.text}\n`);
    log({ event: "action", type: "text", text: action.text });
    return;
  }
  if (action.writeFile) {
    const { path, content = "" } = action.writeFile;
    const full = resolvePath(path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, String(content), "utf8");
    log({ event: "action", type: "writeFile", path: full });
    return;
  }
  if (action.waitFile) {
    const path = action.waitFile.path ?? action.waitFile;
    const ok = await waitForFile(path, action.waitFile.timeoutMs ?? 30000);
    log({ event: "action", type: "waitFile", path: resolvePath(path), ok });
    return;
  }
  if (action.sleep !== undefined) {
    const ms = typeof action.sleep === "number" ? action.sleep : Number(action.sleep.ms ?? 0);
    await sleep(ms);
    log({ event: "action", type: "sleep", ms });
    return;
  }
  if (action.bots) {
    const spec = Array.isArray(action.bots) ? { args: action.bots } : action.bots;
    const args = (spec.args ?? []).map(interpolate);
    const spawnOptions = {
      cwd: process.cwd(),
      env: { ...process.env, ...(spec.env ?? {}) },
      encoding: "utf8",
      timeout: spec.timeoutMs ?? 60000,
    };
    const botsEntry = process.env.FAUX_BOTS_ENTRY;
    let res;
    if (botsEntry) {
      // Direct Node execution of the packaged entry works on POSIX and Windows without a .cmd shell shim.
      res = spawnSync(process.execPath, [botsEntry, ...args], spawnOptions);
    } else if (process.platform === "win32") {
      const comspec = process.env.ComSpec || "cmd.exe";
      const quote = value => (/[\s"&|<>^]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);
      res = spawnSync(comspec, ["/d", "/s", "/c", ["bots.cmd", ...args.map(quote)].join(" ")], spawnOptions);
    } else {
      res = spawnSync("bots", args, spawnOptions);
    }
    if (typeof spec.save === "string" && spec.save && typeof res.stdout === "string" && res.stdout.trim()) {
      try {
        vars[spec.save] = JSON.parse(res.stdout);
      } catch {
        vars[spec.save] = res.stdout.trim();
      }
    }
    const ok = res.status === 0 || spec.allowFailure === true;
    log({
      event: "botsAction",
      args,
      allowFailure: Boolean(spec.allowFailure),
      status: res.status,
      ok,
      stdout: res.stdout ?? "",
      stderr: res.stderr ?? "",
    });
    if (!ok) process.stderr.write(`faux action failed (${args.join(" ")}): ${res.stderr || res.stdout}\n`);
    return;
  }
  if (action.exit !== undefined) {
    const code = typeof action.exit === "number" ? action.exit : Number(action.exit.code ?? 0);
    log({ event: "exit", code });
    process.exit(code);
  }
  log({ event: "actionError", error: `unknown action: ${JSON.stringify(action)}` });
}

const faux = fauxProvider({ models: [{ id: "faux-1", name: "Faux Agent" }] });
const models = createModels();
models.setProvider(faux.provider);
const model = faux.getModel();
const steps = Array.isArray(scenario.responses) ? scenario.responses : [];
faux.setResponses(steps.map(step => {
  if (typeof step.plain === "string") return fauxAssistantMessage(step.plain);
  if (Array.isArray(step.actions)) {
    return fauxAssistantMessage([fauxToolCall("bots_scenario", { actions: step.actions })], { stopReason: "toolUse" });
  }
  return fauxAssistantMessage(step.text ?? "");
}));

log({ event: "boot", scenario: scenario.name ?? null, pid: process.pid, terminal: process.env.HC_TERMINAL_ID ?? null });
if (scenario.exitBeforeReady !== undefined) {
  const code = typeof scenario.exitBeforeReady === "number" ? scenario.exitBeforeReady : (scenario.exitCode ?? 1);
  log({ event: "exitBeforeReady", code });
  process.stderr.write("faux driver: startup failure\n");
  process.exit(code);
}

status("idle");

if (scenario.exitAfterIdle !== undefined || scenario.exitAfterReadyMs !== undefined) {
  const code = scenario.exitCode ?? 1;
  const delay = scenario.exitAfterIdle === true ? 0 : Number(scenario.exitAfterReadyMs ?? 0);
  setTimeout(() => {
    log({ event: "exitAfterReady", code });
    process.exit(code);
  }, delay);
}

let buffer = "";
const queue = [];
let busy = false;

async function processMessage(text) {
  const received = text.trim();
  if (!received) return;
  sessionMessage("user", received);
  log({ event: "received", message: received });
  status("working");
  try {
    const response = await models.complete(model, {
      messages: [{ role: "user", content: received, timestamp: Date.now() }],
    });
    for (const block of response.content ?? []) {
      if (block.type === "text") {
        process.stdout.write(`${block.text}\n`);
        sessionMessage("assistant", block.text);
        log({ event: "assistantText", text: block.text });
      } else if (block.type === "toolCall" && block.name === "bots_scenario") {
        const actions = Array.isArray(block.arguments?.actions) ? block.arguments.actions : [];
        for (const action of actions) await executeAction(action);
      }
    }
    log({ event: "turnComplete", stopReason: response.stopReason ?? null });
  } catch (error) {
    log({ event: "fauxError", error: error instanceof Error ? error.message : String(error) });
  } finally {
    status("idle");
  }
}

async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (queue.length) await processMessage(queue.shift());
  } finally {
    busy = false;
  }
}

function enqueue(chunk) {
  buffer += chunk;
  // hc submits with Enter (CR). Keep embedded LF in a digest or batch in the same turn.
  const parts = buffer.split(process.stdin.isTTY ? /\r/ : /[\r\n]+/);
  buffer = parts.pop() ?? "";
  for (const part of parts) {
    if (part.trim()) queue.push(part);
  }
  if (queue.length) void pump();
}

// Canonical terminal input would translate the submit key to LF.
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
process.stdin.on("data", enqueue);
process.stdin.resume();
