import type { Command } from "commander";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { addWorkspaceOption, workspaceHomeOpts } from "../cli-helpers.js";

export { editLaunch, saveConfig, validateNewLaunch, launchOptions } from "../config/launch.js";

export function registerConfigCommand(program: Command) {
  addWorkspaceOption(program.command("config [bot-ref]")
    .description("Inspect the default, bot or team launch. Use --edit for interactive changes."))
    .option("--role <team/role>", "Select a team role")
    .option("--edit", "Create, edit or select a launch interactively with confirmation")
    .option("--json", "Show the effective launch and source without environment values")
    .action(async (bot, opts) => {
      if (bot && opts.role) throw new Error("Choose a bot or --role.");
      if (opts.edit && opts.json) throw new Error("Choose --edit or --json.");
      const paths = resolveBotsPaths(workspaceHomeOpts(opts));
      const { runConfig } = await import("../config/actions.js");
      await runConfig(paths, bot, opts);
    });
}
