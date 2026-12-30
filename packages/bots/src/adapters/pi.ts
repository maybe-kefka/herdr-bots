import { resolve } from "node:path";
import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";
import { piObservability } from "./pi/session.js";
import { scanSkillPath } from "../workspace/skill-discovery.js";

function skillArgs(context: AdapterBuildInput["context"]): string[] {
  const entries = context.skillEntries ?? [];
  if (entries.length === 0) return context.skillPaths;
  const kept = new Set(entries.map((entry) => `${entry.name}\0${resolve(entry.root)}`));
  const result: string[] = [];
  for (const skillPath of context.skillPaths) {
    const candidates = scanSkillPath(skillPath, "bot");
    if (candidates.length === 0 || candidates.every((entry) => kept.has(`${entry.name}\0${resolve(entry.root)}`))) {
      result.push(skillPath);
      continue;
    }
    for (const entry of candidates) {
      const key = `${entry.name}\0${resolve(entry.root)}`;
      if (kept.has(key)) result.push(entry.root);
    }
  }
  return [...new Set(result)];
}

// Pi 1.11.0 ships without native subagent tools, while installed subagent
// extensions register their own tools. `--exclude-tools` accepts patterns and
// applies to extension tools too, so keep native-style subagent tools excluded.
const DEFAULT_EXCLUDED_TOOLS = ["*subagent*"];

function build({ bot, launch, context, mode, sessionsDir, launchId, continuingSession, ephemeral, trust, planToolIndex }: AdapterBuildInput): AdapterCommand {
  const args: string[] = [];
  const notes: string[] = [];

  if (trust === "always") args.push("--approve");
  if (trust === "never") args.push("--no-approve");

  if (launch.provider) {
    args.push("--provider", launch.provider);
  }
  if (launch.model) {
    args.push("--model", launch.model);
  }
  if (launch.thinking) {
    args.push("--thinking", launch.thinking);
  }

  for (const pf of context.promptFiles) {
    args.push("--append-system-prompt", pf.path);
  }
  const toolIndexPlan = planToolIndex();
  if (toolIndexPlan.path) args.push("--append-system-prompt", toolIndexPlan.path);

  args.push("--no-skills");
  for (const skillPath of skillArgs(context)) {
    args.push("--skill", skillPath);
  }

  if (ephemeral) {
    args.push("--no-session");
  } else {
    args.push("--session-dir", sessionsDir);
    if (!continuingSession) args.push("--session-id", launchId);
  }

  if (!bot.inheritCwdContext) {
    args.push("--no-context-files");
  }

  if (bot.tools && bot.tools.length > 0) {
    args.push("--tools", bot.tools.join(","));
  }

  const excluded = new Set([...DEFAULT_EXCLUDED_TOOLS, ...bot.excludeTools]);
  if (mode === "ro") {
    excluded.add("edit");
    excluded.add("write");
  }
  args.push("--exclude-tools", [...excluded].join(","));

  return {
    args,
    sessionsDir,
    notes,
    toolIndexFiles: toolIndexPlan.plan ? [toolIndexPlan.plan] : [],
  };
}

export default {
  name: "pi",
  binary: "pi",
  capabilities: ["provider", "model", "thinking", "prompt-files", "skills", "sessions", "ephemeral", "tool-exclusions", "project-trust", "cwd-context-control", "session-observability"],
  observability: piObservability,
  build,
} satisfies AgentAdapter;
