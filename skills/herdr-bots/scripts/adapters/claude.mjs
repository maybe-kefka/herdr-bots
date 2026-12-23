// src/adapters/claude.ts
function build({ launch, context, mode, planSinglePromptFile }) {
  const args = [];
  const notes = [];
  if (launch.model) {
    args.push("--model", launch.model);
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
var claude_default = {
  name: "claude",
  binary: "claude",
  capabilities: ["model", "prompt-file", "plan-mode"],
  build
};
export {
  claude_default as default
};
