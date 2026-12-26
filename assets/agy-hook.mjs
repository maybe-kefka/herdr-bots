#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";

const DEFAULT_REMIND_STEPS = 35;
const STATE_FILE_NAME = ".herdr-bots-hook-state.json";
const NATIVE_AGENT_TOOLS = new Set(["invoke_subagent", "define_subagent", "run_workflow", "swarm"]);
const COMPACTION_PATTERN = /<CONTEXT_SUMMARY>|<\/CONTEXT_SUMMARY>|<COMPACTED_HISTORY>|<\/COMPACTED_HISTORY>|"(?:type|event|kind|stepType|step_type)"\s*:\s*"(?:compaction|compacted|summary|context_summary|summary_updated)"|"(?:compaction|compacted_history|context_summary|summary_updated)"\s*:|\bCORTEX_STEP_TYPE_COMPACTION\b/i;

function emit(result) {
  process.stdout.write(JSON.stringify(result));
}

function parseContextArg(argv) {
  let contextPath = null;
  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--context" && argv[index + 1]) {
      contextPath = resolve(argv[index + 1]);
      index += 1;
    } else if (arg.startsWith("--context=")) {
      contextPath = resolve(arg.slice("--context=".length));
    }
  }
  return contextPath;
}

function readJsonFile(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readContext(contextPath) {
  const context = {};
  const fileContext = readJsonFile(contextPath ?? join(process.cwd(), "session-context.json"));
  if (fileContext) Object.assign(context, fileContext);
  const env = process.env;
  const envString = (key) => {
    const value = env[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  const bot = envString("BOTS_CURRENT_BOT");
  if (bot && (context.bot === undefined || context.bot === null || context.bot === "")) context.bot = bot;
  const team = envString("BOTS_CURRENT_TEAM");
  if (team && context.team === undefined) context.team = team;
  const role = envString("BOTS_CURRENT_ROLE");
  if (role && (context.role === undefined || context.role === null || context.role === "")) context.role = role;
  const mode = envString("BOTS_CURRENT_MODE");
  if (mode && (context.mode === undefined || context.mode === null || context.mode === "")) context.mode = mode;
  const home = envString("HERDR_BOTS_HOME");
  if (home && (context.home === undefined || context.home === null || context.home === "")) context.home = home;
  if (env.BOTS_TEAM_SPAWN !== undefined && context.spawn === undefined) {
    context.spawn = env.BOTS_TEAM_SPAWN.trim() ? "allowed" : "forbidden";
  }
  if (env.BOTS_BOARD_URL && context.boardEnabled === undefined) context.boardEnabled = true;
  return context;
}

function resolveStepInterval(context) {
  const raw = process.env.BOTS_AGY_REMIND_STEPS;
  if (raw !== undefined && String(raw).trim() !== "") {
    const envValue = Number(String(raw).trim());
    if (Number.isInteger(envValue) && envValue >= 0) return envValue;
  }
  const value = Number(context.stepInterval);
  if (Number.isInteger(value) && value >= 0) return value;
  return DEFAULT_REMIND_STEPS;
}

function resolveStateLocation(payload, contextPath) {
  const conversationId = typeof payload.conversationId === "string" && payload.conversationId
    ? payload.conversationId
    : "default";
  const artifactDirectory = typeof payload.artifactDirectoryPath === "string" && payload.artifactDirectoryPath.trim()
    ? resolve(payload.artifactDirectoryPath)
    : null;
  if (artifactDirectory) {
    return {
      conversationId,
      path: join(artifactDirectory, "scratch", STATE_FILE_NAME),
    };
  }
  const agentsDir = contextPath ? dirname(contextPath) : process.cwd();
  const hash = createHash("sha256").update(conversationId).digest("hex").slice(0, 12);
  return {
    conversationId,
    path: join(agentsDir, "hook-state-" + hash + ".json"),
  };
}

function loadState(file) {
  return readJsonFile(file) ?? {};
}

function publishStateTemp(temp, file) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(temp, file);
      return;
    } catch (error) {
      const code = error && error.code;
      if ((code === "EPERM" || code === "EBUSY" || code === "EACCES") && attempt < 4) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
}

function saveState(file, state) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temp, JSON.stringify(state), "utf8");
    publishStateTemp(temp, file);
  } catch {
    // Hook state is best-effort; never block or crash the agent loop.
  } finally {
    try {
      rmSync(temp, { force: true });
    } catch {
      // ignore cleanup failures
    }
  }
}

function isFile(path) {
  try {
    return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
  } catch {
    return false;
  }
}

function resolveTranscriptPath(payload) {
  const raw = typeof payload.transcriptPath === "string" ? payload.transcriptPath.trim() : "";
  if (!raw) return null;
  const primary = resolve(raw);
  if (isFile(primary)) return primary;
  const sibling = join(dirname(primary), "transcript.jsonl");
  if (isFile(sibling)) return sibling;
  return null;
}

function scanTranscriptNewCompaction(file, entry) {
  let size;
  try {
    const info = statSync(file);
    if (!info.isFile()) return false;
    size = info.size;
  } catch {
    return false;
  }
  let offset = Number.isInteger(entry.transcriptOffset) && entry.transcriptOffset >= 0 ? entry.transcriptOffset : 0;
  if (entry.transcriptFile !== file || offset > size) offset = 0;
  let found = false;
  let completed = true;
  if (size > offset) {
    completed = false;
    let fd;
    let position = offset;
    try {
      fd = openSync(file, "r");
      const decoder = new StringDecoder("utf8");
      const chunk = Buffer.alloc(64 * 1024);
      let carry = "";
      while (position < size) {
        const want = Math.min(chunk.length, size - position);
        const bytesRead = readSync(fd, chunk, 0, want, position);
        if (bytesRead <= 0) break;
        position += bytesRead;
        const text = carry + decoder.write(chunk.subarray(0, bytesRead));
        if (COMPACTION_PATTERN.test(text)) found = true;
        carry = text.slice(-128);
      }
      if (position >= size) {
        const tail = carry + decoder.end();
        if (COMPACTION_PATTERN.test(tail)) found = true;
        completed = true;
      }
    } catch {
      // Missing or unreadable transcripts retry from the previous offset next time.
    } finally {
      if (fd !== undefined) {
        try {
          closeSync(fd);
        } catch {
          // ignore close failure
        }
      }
    }
  }
  if (completed) {
    entry.transcriptOffset = size;
    entry.transcriptFile = file;
  }
  return found;
}

function buildReminder(context, trigger) {
  const bot = context.bot || "unknown";
  const role = context.role || "default";
  const team = context.team ? " team=" + context.team : "";
  const mode = context.mode || "unknown";
  const spawn = context.spawn || "unknown";
  const home = context.home || "-";
  const line1 = "[herdr-bots] bot=" + bot + " role=" + role + team + " mode=" + mode + " spawn=" + spawn + " home=" + home + " trigger=" + trigger + ".";
  const line2 = "Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` (with `--bg --async` for delegation), `bots ask` for board decisions, and `bots artifact` for previews.";
  const line3 = "Use `bots skills` / `bots tools`, `bots memory` / `bots repo`, and `bots --skill`; do not call native subagents directly.";
  return [line1, line2, line3].join("\n");
}

function handlePreInvocation(payload, contextPath) {
  if (payload.invocationNum !== 0) return {};
  const context = readContext(contextPath);
  const location = resolveStateLocation(payload, contextPath);
  const state = loadState(location.path);
  const previous = Object.prototype.hasOwnProperty.call(state, location.conversationId)
    ? state[location.conversationId]
    : null;
  const entry = previous && typeof previous === "object" && !Array.isArray(previous) ? { ...previous } : {};
  const compacted = (() => {
    const transcript = resolveTranscriptPath(payload);
    return transcript ? scanTranscriptNewCompaction(transcript, entry) : false;
  })();
  const interval = resolveStepInterval(context);
  const initialSteps = Number(payload.initialNumSteps);
  let stepDue = false;
  if (interval > 0 && Number.isInteger(initialSteps) && initialSteps > 0) {
    const bucket = Math.floor(initialSteps / interval);
    const lastBucket = Number.isInteger(entry.stepBucket) ? entry.stepBucket : 0;
    if (bucket >= 1 && bucket > lastBucket) {
      stepDue = true;
      entry.stepBucket = bucket;
    }
  }
  if (!previous || JSON.stringify(previous) !== JSON.stringify(entry)) {
    state[location.conversationId] = entry;
    saveState(location.path, state);
  }
  if (!compacted && !stepDue) return {};
  const trigger = compacted && stepDue ? "context-reset+step" : compacted ? "context-reset" : "step-threshold";
  return {
    injectSteps: [{ systemMessage: { systemMessage: buildReminder(context, trigger) } }],
    terminationBehavior: "",
  };
}

function tokenBase(token) {
  const cleaned = String(token).trim().replace(/^["']|["']$/g, "");
  const parts = cleaned.split(/[\\/]/);
  const base = parts[parts.length - 1] || "";
  return base.toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/i, "");
}

function splitCommandSegments(command) {
  const segments = [];
  let tokens = [];
  let current = "";
  let quote = null;
  let hasToken = false;
  const pushToken = () => {
    if (hasToken) {
      tokens.push(current);
      current = "";
      hasToken = false;
    }
  };
  const pushSegment = () => {
    pushToken();
    if (tokens.length > 0) {
      segments.push(tokens);
      tokens = [];
    }
  };
  for (let index = 0; index < command.length; index += 1) {
    const ch = command[index];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === "\\" && quote === '"' && index + 1 < command.length && (command[index + 1] === '"' || command[index + 1] === "\\")) {
        current += command[index + 1];
        index += 1;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (ch === "\\" && index + 1 < command.length && /[\s"';&|]/.test(command[index + 1])) {
      current += command[index + 1];
      hasToken = true;
      index += 1;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      pushSegment();
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    if (ch === ";") {
      pushSegment();
      continue;
    }
    if (ch === "|" || ch === "&") {
      if (command[index + 1] === ch) index += 1;
      pushSegment();
      continue;
    }
    current += ch;
    hasToken = true;
  }
  pushSegment();
  return segments;
}

function stripCommandWrappers(tokens) {
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      index += 1;
      continue;
    }
    const base = tokenBase(token);
    if (base === "env") {
      index += 1;
      while (index < tokens.length && (tokens[index].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index]))) {
        index += 1;
      }
      continue;
    }
    if (base === "exec" || base === "nohup") {
      index += 1;
      continue;
    }
    break;
  }
  return tokens.slice(index);
}

function inlineShellCommand(tokens) {
  const argv = stripCommandWrappers(tokens);
  if (argv.length < 3) return null;
  const base = tokenBase(argv[0]);
  if (["sh", "bash", "zsh", "dash", "ksh"].includes(base)) {
    const flagIndex = argv.findIndex((token, index) => index > 0 && (token === "-c" || token === "--command" || /^-[A-Za-z]*c[A-Za-z]*$/.test(token)));
    if (flagIndex !== -1 && argv[flagIndex + 1]) return argv.slice(flagIndex + 1).join(" ");
  }
  if (base === "cmd") {
    const flagIndex = argv.findIndex((token, index) => index > 0 && ["/c", "/k"].includes(token.toLowerCase()));
    if (flagIndex !== -1 && argv[flagIndex + 1]) return argv.slice(flagIndex + 1).join(" ");
  }
  return null;
}

const HC_RUN_VALUE_OPTIONS = new Set(["--name", "--cwd", "--on", "--label", "--parent", "--timeout"]);

function hcRunTarget(runArgs) {
  let index = 0;
  while (index < runArgs.length) {
    const token = runArgs[index];
    if (token === "--") {
      index += 1;
      break;
    }
    if (token.startsWith("--")) {
      const flag = token.split("=", 1)[0];
      index += 1;
      if (!token.includes("=") && HC_RUN_VALUE_OPTIONS.has(flag)) index += 1;
      continue;
    }
    if (token.startsWith("-") && token.length > 1) {
      index += 1;
      continue;
    }
    break;
  }
  return runArgs.slice(index);
}

function segmentLaunchesBareCli(tokens, depth = 0) {
  if (depth < 3) {
    const nested = inlineShellCommand(tokens);
    if (nested && isBareHcRunCli(nested, depth + 1)) return true;
  }
  const argv = stripCommandWrappers(tokens);
  if (argv.length === 0 || tokenBase(argv[0]) !== "hc") return false;
  let index = 1;
  while (index < argv.length && argv[index].startsWith("-")) index += 1;
  if (index >= argv.length || argv[index].toLowerCase() !== "run") return false;
  const target = stripCommandWrappers(hcRunTarget(argv.slice(index + 1)));
  if (target.length === 0) return false;
  return ["pi", "agy", "codex"].includes(tokenBase(target[0]));
}

function isBareHcRunCli(command, depth = 0) {
  if (typeof command !== "string" || !command.trim()) return false;
  for (const segment of splitCommandSegments(command)) {
    if (segmentLaunchesBareCli(segment, depth)) return true;
  }
  return false;
}

function handlePreToolUse(payload, contextPath) {
  const toolCall = payload.toolCall;
  if (!toolCall || typeof toolCall !== "object") return {};
  const name = typeof toolCall.name === "string" ? toolCall.name.trim().toLowerCase() : "";
  if (NATIVE_AGENT_TOOLS.has(name)) {
    const context = readContext(contextPath);
    const forbidden = context.spawn === "forbidden";
    const reason = forbidden
      ? "herdr-bots: native subagent/workflow tool \"" + name + "\" is blocked. Current bot/role has spawn=forbidden, so dispatching subtasks or workflows is forbidden and cannot be bypassed. Handle the task directly or escalate [BLOCKED] to the owner."
      : "herdr-bots: native subagent/workflow tool \"" + name + "\" is blocked. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` (with `--bg --async` for delegation) to launch isolated Harness bots instead.";
    return { decision: "deny", reason };
  }
  if (name === "run_command") {
    const args = toolCall.args && typeof toolCall.args === "object" ? toolCall.args : {};
    const commandLine = typeof args.CommandLine === "string" ? args.CommandLine : "";
    if (isBareHcRunCli(commandLine)) {
      return {
        decision: "deny",
        reason: "herdr-bots: launching a bare coding CLI directly through `hc run` is blocked. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` (with `--bg --async` when delegating) so workspace isolation, Harness rules and board tracking apply.",
      };
    }
  }
  return {};
}

function main() {
  const contextPath = parseContextArg(process.argv);
  let raw = "";
  try {
    raw = readFileSync(0, "utf8");
  } catch {
    emit({});
    return;
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    emit({});
    return;
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    emit({});
    return;
  }
  try {
    const eventName = typeof payload.hookEventName === "string" ? payload.hookEventName : "";
    if (eventName === "PreInvocation" || (!eventName && ("invocationNum" in payload || "initialNumSteps" in payload))) {
      emit(handlePreInvocation(payload, contextPath));
    } else if (eventName === "PreToolUse" || (!eventName && payload.toolCall)) {
      emit(handlePreToolUse(payload, contextPath));
    } else {
      emit({});
    }
  } catch {
    emit({});
  }
}

main();
