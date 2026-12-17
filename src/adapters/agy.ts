import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

function build({ bot, route, context, mode, repoContext, team, hasTaskEnvelope, sessionRules }: AdapterBuildInput): AdapterCommand {
  const args: string[] = [];
  const notes: string[] = [];

  if (route.model) {
    args.push("--model", route.model);
  }
  if (route.thinking) {
    args.push("--effort", route.thinking);
  }

  args.push("--add-dir", bot.dir);
  if (team) args.push("--add-dir", team.dir);
  if (repoContext?.exists) {
    args.push("--add-dir", repoContext.dir);
  }

  if (mode === "ro") {
    args.push("--mode", "plan");
  }

  if (!hasTaskEnvelope) {
    args.push("--prompt-interactive", `${sessionRules} Acknowledge these rules and await the user's task.`);
    notes.push("AGY starts an interactive turn to receive the session rules.");
  }

  for (const pf of context.promptFiles) {
    if (pf.layer === "session") continue;
    notes.push(`Reference ${pf.layer} instructions in first prompt: ${pf.path}`);
  }

  return { args, inlinePromptFiles: context.promptFiles, notes };
}

export default {
  name: "agy",
  binary: "agy",
  capabilities: ["model", "thinking", "inline-prompts", "add-dir", "plan-mode"],
  build,
} satisfies AgentAdapter;
