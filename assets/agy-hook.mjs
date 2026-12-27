#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const NATIVE_AGENT_TOOLS = new Set(["invoke_subagent", "define_subagent", "run_workflow", "swarm"]);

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

function spawnForbidden(contextPath) {
  try {
    const context = JSON.parse(readFileSync(contextPath ?? join(process.cwd(), "session-context.json"), "utf8"));
    if (context?.spawn !== undefined) return context.spawn === "forbidden";
  } catch {
    // A team launch also supplies the allowed roles through the environment.
  }
  return process.env.BOTS_TEAM_SPAWN?.trim() === "";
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
    const reason = spawnForbidden(contextPath)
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
  try {
    const payload = JSON.parse(readFileSync(0, "utf8"));
    if (payload?.hookEventName === "PreToolUse") {
      return handlePreToolUse(payload, parseContextArg(process.argv));
    }
  } catch {
    // Invalid hook input fails open.
  }
  return {};
}

process.stdout.write(JSON.stringify(main()));
