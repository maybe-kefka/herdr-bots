import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

function build({ bot, launch, mode, planSinglePromptFile }: AdapterBuildInput): AdapterCommand {
  const args: string[] = ["--no-daemon"];
  const notes: string[] = [];

  if (launch.model) {
    args.push("-m", launch.model);
  }
  if (launch.thinking) {
    args.push("-c", `model_reasoning_effort=${launch.thinking}`);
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
    notes.push("Codex read-only sandbox may block hc send. Inspect hc read on notification.");
  }

  return { args, composedPrompt: promptPlan.composed, notes };
}

export default {
  name: "codex",
  binary: "codex",
  capabilities: ["model", "thinking", "prompt-file", "read-only-sandbox"],
  build,
} satisfies AgentAdapter;
