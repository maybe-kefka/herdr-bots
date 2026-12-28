import type { Command } from "commander";
import pc from "picocolors";
import { setupHome } from "../runner/index.js";
import { workspaceHomeOpts } from "../workspace/cli-helpers.js";

export function registerSetupCommand(program: Command): void {
  program
    .command("setup")
    .description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)")
    .option("--home <dir>", "Target workspace directory (defaults to current cwd)")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc")
    .option("--migrate", "Back up and rename bot memory.local.md files to AGENTS.local.md", false)
    .option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false)
    .option("--with-console", "Scaffold the user-facing console bot (mode=rw, spawn=allowed)", false)
    .option("--with-supervisor", "Scaffold the resident project supervisor handler (software-dev, code-review, release)", false)
    .option("--with-router", "Scaffold the per-task read-only routing handler (capabilities: routing)", false)
    .option("--with-coordinator", "Scaffold the project coordinator bot (mode=rw, spawn=allowed)", false)
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const homeOpts = workspaceHomeOpts(opts);
      const result = setupHome({
        homeDir: homeOpts.homeDir ?? process.cwd(),
        extendsConfig: opts.extends ?? null,
        migrate: Boolean(opts.migrate),
        ignoreRepos: Boolean(opts.ignoreRepos),
        withConsole: Boolean(opts.withConsole),
        withSupervisor: Boolean(opts.withSupervisor),
        withRouter: Boolean(opts.withRouter),
        withCoordinator: Boolean(opts.withCoordinator),
      });

      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      console.log(`${pc.green("Initialized")} .herdr-bots/ in: ${result.home}`);
      if (result.updatedGitignore) {
        console.log(`Updated ignore rules: ${result.gitignoreFile}`);
      }
      for (const { from, to, backup } of result.migratedInstructions) {
        console.log(`Migrated ${from} -> ${to} (backup: ${backup})`);
      }
      const action = result.createdLocalConfig ? "Created" : "Kept";
      console.log(`${action} local configuration: ${result.localConfigFile}`);
      if (result.createdConsole) {
        console.log(`Created console bot: ${result.botsDir}/console`);
      }
      if (result.createdSupervisor) {
        console.log(`Created supervisor handler: ${result.botsDir}/supervisor`);
      }
      if (result.createdRouter) {
        console.log(`Created router handler: ${result.botsDir}/router`);
      }
      if (result.createdCoordinator) {
        console.log(`Created root coordinator bot: ${result.botsDir}/coordinator`);
      }
      console.log(pc.dim("Run bots doctor to check configuration and CLI availability."));
    });
}
