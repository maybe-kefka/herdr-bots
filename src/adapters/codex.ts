import { realpathSync } from "node:fs";
import { launchMarker, observability } from "./codex/session.js";
import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

// `codex 0.179.0` replaces its native developer base instructions when
// `model_instructions_file` is set, while `developer_instructions` prepends to
// the developer message and preserves the native base, permissions and project
// instructions. The value travels on argv, so guard platform command-line limits.
const WINDOWS_INSTRUCTION_LIMIT = 30000;
const POSIX_INSTRUCTION_LIMIT = 120000;

function tomlMultilineString(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `"""${escaped}"""`;
}

function projectTrustOverride(cwd: string, value: "trusted" | "untrusted"): string {
  // Codex's `-c` key parser splits dotted keys without honoring quotes. An inline
  // table keeps canonical paths with dots intact and leaves ~/.codex/config.toml untouched.
  const canonical = realpathSync.native(cwd);
  return `projects={${JSON.stringify(canonical)}={trust_level="${value}"}}`;
}

function build({ bot, launch, launchId, mode, cwd, trust, planSinglePromptFile, renderComposedPrompt }: AdapterBuildInput): AdapterCommand {
  // Native multi-agent must stay disabled for every launch so delegation
  // always goes through herdr-bots and keeps workspace/board tracking.
  const args: string[] = ["--no-daemon", "--disable", "multi_agent"];
  const notes: string[] = [];

  if (launch.model) {
    args.push("-m", launch.model);
  }
  if (launch.thinking) {
    args.push("-c", `model_reasoning_effort=${launch.thinking}`);
  }

  const promptPlan = planSinglePromptFile({ always: true, includeSkills: true });
  if (promptPlan.composed) {
    const instructions = `${launchMarker(launchId)}\n${renderComposedPrompt(promptPlan.composed)}`;
    const instructionArg = `developer_instructions=${tomlMultilineString(instructions)}`;
    const bytes = Buffer.byteLength(instructionArg, "utf8");
    if (
      (process.platform === "win32" && instructionArg.length > WINDOWS_INSTRUCTION_LIMIT) ||
      bytes > POSIX_INSTRUCTION_LIMIT
    ) {
      throw new Error(
        `Codex developer_instructions exceeds the safe command-line limit (${instructionArg.length} characters, ${bytes} bytes). Shorten bot instructions or local memory so the composed prompt fits.`
      );
    }
    args.push("-c", instructionArg);
  }

  if (!bot.inheritCwdContext) {
    args.push("-c", "project_doc_max_bytes=0");
  }

  if (trust === "always") {
    args.push("-c", projectTrustOverride(cwd, "trusted"));
  } else if (trust === "never") {
    args.push("-c", projectTrustOverride(cwd, "untrusted"));
  }

  if (mode === "ro") {
    args.push("--sandbox", "read-only");
    notes.push("Codex read-only sandbox may block hc send. Inspect hc read on notification.");
  }

  return { args, composedPrompt: promptPlan.composed, notes, rulesDelivered: Boolean(promptPlan.composed) };
}

export default {
  name: "codex",
  binary: "codex",
  capabilities: ["model", "thinking", "prompt-file", "skill-index", "cwd-context-control", "read-only-sandbox", "project-trust", "session-observability"],
  observability,
  build,
} satisfies AgentAdapter;
