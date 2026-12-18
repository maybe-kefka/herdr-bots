import type { Command } from "commander";
import pc from "picocolors";
import { setupHome } from "../core/runner.js";
import { workspaceHomeOpts } from "./shared.js";

export function registerSetupCommand(program: Command): void {
  program
    .command("setup")
    .description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)")
    .option("--home <dir>", "Target workspace directory (defaults to current cwd)")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc")
    .option("--migrate", "Migrate legacy configuration and bot memory.local.md files with backups", false)
    .option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false)
    .option("--with-console", "Scaffold the user-facing console bot (mode=rw, spawn=allowed)", false)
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
      if (result.backupFile) console.log(`Backed up local settings: ${result.backupFile}`);
      for (const { from, to, backup } of result.migratedInstructions) {
        console.log(`Migrated ${from} -> ${to} (backup: ${backup})`);
      }
      const action = result.createdLocalConfig ? "Created" : result.backupFile ? "Migrated" : "Kept";
      console.log(`${action} local configuration: ${result.localConfigFile}`);
      if (result.createdConsole) {
        console.log(`Created console bot: ${result.botsDir}/console`);
      }
      if (result.createdCoordinator) {
        console.log(`Created root coordinator bot: ${result.botsDir}/coordinator`);
      }
      console.log(pc.dim("Run bots doctor to check configuration and CLI availability."));
    });
}
