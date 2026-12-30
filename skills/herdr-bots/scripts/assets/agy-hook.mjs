#!/usr/bin/env node
import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const NATIVE_AGENT_TOOLS = new Set(["invoke_subagent", "define_subagent", "run_workflow", "swarm"]);
const NATIVE_ASK_TOOLS = new Set(["ask_question"]);
const NATIVE_SCHEDULE_TOOLS = new Set(["schedule"]);
const NATIVE_ARTIFACT_FILE_TOOLS = new Set(["write_file", "edit_file"]);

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

function spawnDisabled(value) {
  if (value === undefined || value === null) return null;
  if (value === false || value === "false") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (value === true || value === "true" || value === "self" || value === "global" ||
      value === "allowlist") return false;
  return null;
}

function spawnForbidden(contextPath) {
  try {
    const context = JSON.parse(readFileSync(contextPath ?? join(process.cwd(), "session-context.json"), "utf8"));
    const disabled = spawnDisabled(context?.spawn);
    if (disabled !== null) return disabled;
  } catch {
    // A team launch also supplies the allowed roles through the environment.
  }
  if (process.env.BOTS_TEAM_SPAWN !== undefined) return process.env.BOTS_TEAM_SPAWN.trim() === "";
  if (process.env.BOTS_CURRENT_SPAWN) {
    try {
      const parsed = JSON.parse(process.env.BOTS_CURRENT_SPAWN);
      if (parsed?.portableExternal === true || parsed?.portableExternal === "global" ||
          Object.keys(parsed?.external ?? {}).length > 0) return false;
      const disabled = spawnDisabled(parsed?.current);
      if (disabled !== null) return disabled;
    } catch {
      const disabled = spawnDisabled(process.env.BOTS_CURRENT_SPAWN);
      if (disabled !== null) return disabled;
    }
  }
  return false;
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

function toolArgs(toolCall) {
  return toolCall.args && typeof toolCall.args === "object" && !Array.isArray(toolCall.args) ? toolCall.args : {};
}

function hasArtifactMetadata(args) {
  return Object.prototype.hasOwnProperty.call(args, "ArtifactMetadata") &&
    args.ArtifactMetadata !== null && args.ArtifactMetadata !== undefined;
}

function handlePreToolUse(payload, contextPath) {
  const toolCall = payload.toolCall;
  if (!toolCall || typeof toolCall !== "object") return {};
  const name = typeof toolCall.name === "string" ? toolCall.name.trim().toLowerCase() : "";
  const args = toolArgs(toolCall);
  if (NATIVE_AGENT_TOOLS.has(name)) {
    const reason = spawnForbidden(contextPath)
      ? "herdr-bots: native subagent/workflow tool \"" + name + "\" is blocked. Current bot/role has spawn=false, so dispatching subtasks or workflows is forbidden and cannot be bypassed. Handle the task directly or escalate [BLOCKED] to the owner."
      : "herdr-bots: native subagent/workflow tool \"" + name + "\" is blocked. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` (with `--bg --async` for delegation) to launch isolated Harness bots instead.";
    return { decision: "deny", reason };
  }
  if (NATIVE_ASK_TOOLS.has(name)) {
    return {
      decision: "deny",
      reason: "herdr-bots: native ask popups through `ask_question` are blocked. Use `bots ask` so the question is tracked on the board and answered through [BOARD_REPLY].",
    };
  }
  if (NATIVE_SCHEDULE_TOOLS.has(name)) {
    return {
      decision: "deny",
      reason: "herdr-bots: native `schedule` is blocked. Use `bots exec -- <cmd>` for managed background work or `bots ask` for user decisions and follow-ups instead of CLI-native scheduling.",
    };
  }
  if (name === "run_command") {
    if (args.IsDaemon === true) {
      return {
        decision: "deny",
        reason: "herdr-bots: daemonizing commands through `run_command` (IsDaemon: true) is blocked. Use `bots exec -- <cmd>` so background commands keep logs, ownership, [JOB] delivery and cleanup.",
      };
    }
    const commandLine = typeof args.CommandLine === "string" ? args.CommandLine : "";
    if (isBareHcRunCli(commandLine)) {
      return {
        decision: "deny",
        reason: "herdr-bots: launching a bare coding CLI directly through `hc run` is blocked. Use `bots resolve` / `bots run` or `bots team resolve` / `bots team run` (with `--bg --async` when delegating) so workspace isolation, Harness rules and board tracking apply.",
      };
    }
  }
  if (NATIVE_ARTIFACT_FILE_TOOLS.has(name) && hasArtifactMetadata(args)) {
    return {
      decision: "deny",
      reason: "herdr-bots: native artifact writes through `" + name + "` (`ArtifactMetadata`) are blocked. Use `bots artifact add <path-or-url>` to register local previews, reports or links for the board.",
    };
  }
  return {};
}

// Standalone hook, kept in sync with isUuidV4 in src/types/observability.ts.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function rememberConversation(payload, contextPath) {
  const { HERDR_BOTS_HOME: home, AGY_HOOK_LAUNCH_ID: launchId, BOTS_LAUNCH_ENV } = process.env;
  const { conversationId, parentConversationId, rootConversationId } = payload;
  if (!home || !contextPath || !UUID.test(launchId) || typeof conversationId !== "string" || !UUID.test(conversationId)) return;
  if (parentConversationId || (rootConversationId && rootConversationId !== conversationId)) return;
  if (payload.transcriptPath && (typeof payload.transcriptPath !== "string" ||
      !payload.transcriptPath.endsWith(sep + join(conversationId, ".system_generated", "logs", "transcript.jsonl")))) return;
  if (BOTS_LAUNCH_ENV?.toUpperCase().split(",").includes("AGY_HOOK_LAUNCH_ID")) return;
  try {
    const runtime = join(home, ".herdr-bots", "runtime");
    if (realpathSync(runtime) !== runtime || !contextPath.startsWith(join(runtime, "composed") + sep)) return;
    // Each leaf is an atomic, immutable claim. A second conversation makes the launch ambiguous.
    let dir = runtime;
    for (const part of ["agy-sessions", launchId, conversationId]) {
      dir = join(dir, part);
      try {
        mkdirSync(dir, { mode: 0o700 });
      } catch (error) {
        if (error.code !== "EEXIST") return;
      }
      if (realpathSync(dir) !== dir) return;
    }
  } catch {
    // Observability must never bypass a PreToolUse decision.
  }
}

function main() {
  try {
    const payload = JSON.parse(readFileSync(0, "utf8"));
    if (payload?.hookEventName === "SessionStart" || payload?.hookEventName === "PreToolUse") {
      const contextPath = parseContextArg(process.argv);
      rememberConversation(payload, contextPath);
      if (payload.hookEventName === "PreToolUse") return handlePreToolUse(payload, contextPath);
    }
  } catch {
    // Invalid hook input fails open.
  }
  return {};
}

process.stdout.write(JSON.stringify(main()));
