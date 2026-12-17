import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

function build({ route, context, mode, planSinglePromptFile }: AdapterBuildInput): AdapterCommand {
  const args: string[] = [];
  const notes: string[] = [];

  if (route.model) {
    args.push("--model", route.model);
  }

  const promptPlan = planSinglePromptFile();
  if (promptPlan.path) {
    args.push("--append-system-prompt-file", promptPlan.path);
  }

  if (mode === "ro") {
    args.push("--permission-mode", "plan");
  }

  if (context.skillPaths.length > 0) {
    notes.push(`Skills available at: ${context.skillPaths.join(", ")}`);
  }

  return { args, composedPrompt: promptPlan.composed, notes };
}

export default {
  name: "claude",
  binary: "claude",
  capabilities: ["model", "prompt-file", "plan-mode"],
  build,
} satisfies AgentAdapter;
