import type { Command } from "commander";
import type { BotMode, LaunchOverrides } from "@herdr-bots/bots/types";
import { buildLaunchPlan } from "../runner/plan.js";
import { executeLaunchPlan } from "../runner/exec.js";
import { addWorkspaceStoreOptions, requireExistingStoreHome, resolveCliHomes, type StoreHomeFlags } from "./store-home.js";
import { workspaceHomeOpts } from "./workspace.js";

interface LaunchFlags extends LaunchOverrides, StoreHomeFlags {
  taskId?: string;
  cwd?: string;
  mode?: BotMode;
  repo?: string | false;
  name?: string;
  scope?: string;
  brief?: string;
  task?: string;
  bg: boolean;
  async?: boolean;
  json?: boolean;
  preview?: boolean;
  team?: boolean;
}

// Only the server's quick launch can start a session without selecting a task.
export function registerLaunchCommand(command: Command, kind: "bot" | "team" | "quick"): void {
  if (kind === "quick") command.option("--team", "Start the team leader");
  else command
    .option("--repo <path>", "Choose the repository for context and skills")
    .option("--no-repo", "Disable repository context and skills")
    .option("--cli <name>", "Use an adapter (exclusive with --launch)")
    .option("--provider <name>", "Override the provider")
    .option("--model <id>", "Override the model")
    .option("--thinking <level>", "Override the thinking level");
  addWorkspaceStoreOptions(command)
    .option("--task-id <id>", "Select a task for this launch")
    .option("--cwd <dir>", "Working directory for the new session")
    .option("--mode <mode>", "Request ro or rw permissions")
    .option("--launch <name>", "Use a launch preset")
    .option("--name <name>", "Set the terminal name")
    .option("--scope <slug>", "Task scope label")
    .option("--bg", "Launch in a managed background terminal (default)", true)
    .option("--async", "Deliver a task or brief through a watcher")
    .option("--brief <file>", "Brief for the session")
    .option("--task <text>", "Task summary for the session")
    .option("--preview", "Print the launch plan without starting a terminal")
    .option("--json", "Output JSON")
    .action(async (target: string, flags: LaunchFlags) => {
      const homes = resolveCliHomes(flags);
      requireExistingStoreHome(homes);
      const team = kind === "team" || flags.team;
      const { cwd, mode, launch, cli, provider, model, thinking, repo, name, scope, brief, task, taskId } = flags;
      const plan = await buildLaunchPlan(team ? "" : target, {
        homeOpts: workspaceHomeOpts(flags), team: team ? target : undefined,
        board: command.parent?.opts().board === false ? false : undefined,
        repo: repo === false ? null : repo, noRepo: repo === false,
        cwd, mode, launch, cli, provider, model, thinking, name, scope, brief, task, taskId,
        bg: flags.bg, asyncDelivery: flags.async,
        ...(homes.explicitStoreHome ? { storeHome: homes.explicitStoreHome } : {}),
      });
      if (kind !== "quick" && !plan.taskId) throw new Error("Run board task use <id> or pass --task-id <id>.");
      if (flags.preview) {
        console.log(JSON.stringify(plan, null, 2));
        return;
      }
      process.exitCode = executeLaunchPlan(plan, Boolean(flags.json));
    });
}
