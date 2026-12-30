import type { Command } from "commander";
import { join } from "node:path";
import { botTemplates, initBot, setupHome, type BoardSetupOptions } from "../runner/setup.js";
import { addWorkspaceOption, workspaceHomeOpts } from "./workspace.js";

type SetupFlags = BoardSetupOptions & { home?: string; global?: boolean; extends?: string; json?: boolean };

export function registerInitCommand(program: Command): void {
  const templates = botTemplates();
  addWorkspaceOption(program.command("init <name>"))
    .description("Create a bot from a handler or assignment template")
    .requiredOption("--template <name>", `Built-in template (${templates.join("|")})`)
    .option("--local", "Create under ignored bots.local/ instead of tracked bots/")
    .action((name: string, flags: { template: string; local?: boolean; home?: string; global?: boolean }) => {
      if (!templates.includes(flags.template)) {
        throw new Error(`Unknown bot template "${flags.template}". Available templates: ${templates.join(", ")}`);
      }
      const created = initBot(name, {
        homeOpts: workspaceHomeOpts(flags), local: flags.local, template: flags.template, callerCwd: process.cwd(),
      });
      const kind = created.local ? "local" : "shared";
      console.log(`Created ${kind} bot "${name}" from template "${created.template}" at ${created.dir}`);
    });
}

export function registerSetupCommand(program: Command): void {
  addWorkspaceOption(program.command("setup"))
    .description("Initialize a workspace with task handlers and assignment bots")
    .option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc")
    .option("--migrate", "Back up and rename bot memory.local.md files to AGENTS.local.md")
    .option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore")
    .option("--with-supervisor", "Scaffold a resident handler for delivery, coordination and review (rw, spawn=self)")
    .option("--with-router", "Scaffold a per-task routing handler (ro, spawn=false)")
    .option("--with-coordinator", "Scaffold a bot to coordinate one assignment alone or as team leader (rw, spawn=self)")
    .option("--with-implementer", "Scaffold a bot to carry out and verify scoped work (rw, spawn=false)")
    .option("--with-inspector", "Scaffold a bot for independent review against supplied criteria (ro, spawn=false)")
    .option("--json", "Output JSON")
    .action((flags: SetupFlags) => {
      const { home, global, extends: extendsConfig, json, ...options } = flags;
      const result = setupHome({
        ...options, extendsConfig, homeDir: workspaceHomeOpts({ home, global }).homeDir ?? process.cwd(),
      });
      if (json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      console.log(`Initialized .herdr-bots/ in: ${result.home}`);
      if (result.updatedGitignore) console.log(`Updated ignore rules: ${result.gitignoreFile}`);
      for (const { from, to, backup } of result.migratedInstructions) {
        console.log(`Migrated ${from} -> ${to} (backup: ${backup})`);
      }
      console.log(`${result.createdLocalConfig ? "Created" : "Kept"} local configuration: ${result.localConfigFile}`);
      for (const [name, created, kind] of [
        ["supervisor", result.createdSupervisor, "handler"], ["router", result.createdRouter, "handler"],
        ["coordinator", result.createdCoordinator, "bot"], ["implementer", result.createdImplementer, "bot"],
        ["inspector", result.createdInspector, "bot"],
      ] as const) {
        if (created) console.log(`Created ${name} ${kind}: ${join(result.botsDir, name)}`);
      }
    });
}
