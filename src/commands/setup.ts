import type { Command } from "commander";
import pc from "picocolors";
import { setupHome } from "../core/runner.js";

export function registerSetupCommand(program: Command): void {
  program
    .command("setup")
    .description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)")
    .option("--home <dir>", "Target workspace directory (defaults to current cwd)")
    .option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc")
    .option("--migrate", "Migrate legacy configuration and bot memory.local.md files with backups", false)
    .option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false)
    .option("--with-coordinator", "Scaffold the built-in root coordinator bot (mode=rw, spawn=allowed)", false)
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const result = setupHome({
        homeDir: opts.home ?? process.cwd(),
        extendsConfig: opts.extends ?? null,
        migrate: Boolean(opts.migrate),
        ignoreRepos: Boolean(opts.ignoreRepos),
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
      if (result.createdCoordinator) {
        console.log(`Created root coordinator bot: ${result.botsDir}/coordinator`);
      }
      console.log(pc.dim("Run bots doctor to check configuration and CLI availability."));
    });
}
