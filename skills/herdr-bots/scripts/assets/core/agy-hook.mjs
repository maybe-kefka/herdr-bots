#!/usr/bin/env node
import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const NATIVE_AGENT_TOOLS = new Set(["invoke_subagent", "define_subagent", "run_workflow", "swarm"]);
const NATIVE_ASK_TOOLS = new Set(["ask_question"]);
const NATIVE_SCHEDULE_TOOLS = new Set(["schedule"]);
const NATIVE_ARTIFACT_FILE_TOOLS = new Set(["write_file", "edit_file"]);
const NATIVE_SHELL_TOOLS = new Set(["run_command", "manage_task"]);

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

function toolArgs(toolCall) {
  return toolCall.args && typeof toolCall.args === "object" && !Array.isArray(toolCall.args) ? toolCall.args : {};
}

function hasArtifactMetadata(args) {
  return Object.prototype.hasOwnProperty.call(args, "ArtifactMetadata") &&
    args.ArtifactMetadata !== null && args.ArtifactMetadata !== undefined;
}

function handlePreToolUse(payload, contextPath, guidance) {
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
      reason: guidance.decision ?? "herdr-bots: native ask popups are blocked. Request a decision from your starter.",
    };
  }
  if (NATIVE_SCHEDULE_TOOLS.has(name)) {
    return {
      decision: "deny",
      reason: guidance.schedule ?? "herdr-bots: native scheduling is blocked. Use `bots exec -- <cmd>` for managed background work.",
    };
  }
  if (NATIVE_SHELL_TOOLS.has(name)) {
    return {
      decision: "deny",
      reason: guidance.shell?.(name) ??
        "herdr-bots: native `" + name + "` is blocked. Use the MCP tools `bots_exec`, `bots_exec_manage` or `herdr_cli` for managed commands, job control and orchestration instead.",
    };
  }
  if (NATIVE_ARTIFACT_FILE_TOOLS.has(name) && hasArtifactMetadata(args)) {
    return {
      decision: "deny",
      reason: guidance.write?.(name) ?? "herdr-bots: native metadata writes are blocked. Save an ordinary file in the workspace.",
    };
  }
  return {};
}

// Standalone hook, kept in sync with isUuidV4 in packages/bots/src/types/observability.ts.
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

export function runAgyHook(guidance = {}) {
  try {
    const payload = JSON.parse(readFileSync(0, "utf8"));
    if (payload?.hookEventName === "SessionStart" || payload?.hookEventName === "PreToolUse") {
      const contextPath = parseContextArg(process.argv);
      rememberConversation(payload, contextPath);
      if (payload.hookEventName === "PreToolUse") return handlePreToolUse(payload, contextPath, guidance);
    }
  } catch {
    // Invalid hook input fails open.
  }
  return {};
}

if (import.meta.main) process.stdout.write(JSON.stringify(runAgyHook()));
