import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

function build({ bot, launch, context, mode, sessionsDir, ephemeral, trust, planToolIndex }: AdapterBuildInput): AdapterCommand {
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
  for (const skillPath of context.skillPaths) {
    args.push("--skill", skillPath);
  }

  if (ephemeral) {
    args.push("--no-session");
  } else {
    args.push("--session-dir", sessionsDir);
  }

  if (!bot.inheritCwdContext) {
    args.push("--no-context-files");
  }

  if (bot.tools && bot.tools.length > 0) {
    args.push("--tools", bot.tools.join(","));
  }

  const excluded = new Set(bot.excludeTools);
  if (mode === "ro") {
    excluded.add("edit");
    excluded.add("write");
  }
  if (excluded.size > 0) {
    args.push("--exclude-tools", [...excluded].join(","));
  }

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
  capabilities: ["provider", "model", "thinking", "prompt-files", "skills", "sessions", "ephemeral", "tool-exclusions", "project-trust", "cwd-context-control"],
  build,
} satisfies AgentAdapter;
