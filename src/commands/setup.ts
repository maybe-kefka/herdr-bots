import type { Command } from "commander";
import pc from "picocolors";
import { setupHome } from "../core/runner.js";

export function registerSetupCommand(program: Command): void {
  program
    .command("setup")
    .description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)")
    .option("--home <dir>", "Target workspace directory (defaults to current cwd)")
    .option("--extends <routingPath>", "Inherit routing.jsonc from another workspace")
    .option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false)
    .option("--with-coordinator", "Scaffold the built-in root coordinator bot (mode=rw, spawn=allowed)", false)
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const result = setupHome({
        homeDir: opts.home ?? process.cwd(),
        extendsRouting: opts.extends ?? null,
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
      if (result.createdCoordinator) {
        console.log(`Created root coordinator bot: ${result.botsDir}/coordinator`);
      }
      if (result.createdRouting) {
        console.log(`Created local routing: ${result.routingFile}`);
        console.log(pc.dim("Edit it (or use --extends) with your machine's CLIs/models, then run: bots doctor"));
      } else {
        console.log(`Kept existing routing: ${result.routingFile}`);
      }
    });
}
