import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

function build({ bot, route, mode, planSinglePromptFile }: AdapterBuildInput): AdapterCommand {
  const args: string[] = ["--no-daemon"];
  const notes: string[] = [];

  if (route.model) {
    args.push("-m", route.model);
  }
  if (route.thinking) {
    args.push("-c", `model_reasoning_effort=${route.thinking}`);
  }

  const promptPlan = planSinglePromptFile();
  if (promptPlan.path) {
    args.push("-c", `model_instructions_file=${promptPlan.path}`);
  }

  if (!bot.inheritCwdContext) {
    args.push("--no-project-doc");
  }

  if (mode === "ro") {
    args.push("--sandbox", "read-only");
    notes.push("Codex read-only sandbox may block hc send; collect output via hc wait + hc read.");
  }

  return { args, composedPrompt: promptPlan.composed, notes };
}

export default {
  name: "codex",
  binary: "codex",
  capabilities: ["model", "thinking", "prompt-file", "read-only-sandbox"],
  build,
} satisfies AgentAdapter;
