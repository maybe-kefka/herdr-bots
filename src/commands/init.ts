import type { Command } from "commander";
import pc from "picocolors";
import type { BotMode, SpawnPolicy } from "../types.js";
import { initBot } from "../runner/index.js";
import { workspaceHomeOpts } from "../workspace/cli-helpers.js";

export function registerInitCommand(program: Command): void {
  program
    .command("init <name>")
    .description("Scaffold a new bot under .herdr-bots/bots/ (or bots.local/ with --local)")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--local", "Create in ignored bots.local/ instead of tracked bots/", false)
    .option("--template <name>", "Initialize from a built-in template (console or coordinator)")
    .option("--mode <mode>", "Default permission mode (ro|rw)", "rw")
    .option("--spawn <policy>", "Subagent spawn policy (allowed|forbidden)", "forbidden")
    .option("--description <text>", "Short bot description")
    .action((name: string, opts) => {
      const created = initBot(name, {
        homeOpts: workspaceHomeOpts(opts),
        local: Boolean(opts.local),
        template: opts.template,
        mode: opts.mode as BotMode,
        spawn: opts.spawn as SpawnPolicy,
        description: opts.description,
        callerCwd: process.cwd(),
      });
      const tplNote = created.template ? ` from template "${created.template}"` : "";
      console.log(
        `${pc.green("Created")} ${created.local ? "local" : "shared"} bot "${created.name}"${tplNote} at ${created.dir}`
      );
    });
}
