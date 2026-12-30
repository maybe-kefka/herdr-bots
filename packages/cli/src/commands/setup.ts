import type { Command } from "commander";
import pc from "picocolors";
import { setupHome, type SetupOptions } from "@herdr-bots/bots/runner";
import { workspaceHomeOpts } from "../cli-helpers.js";

interface SetupCommand<Result extends ReturnType<typeof setupHome>> {
  addTemplates?(command: Command): void;
  setup(options: SetupOptions, flags: Record<string, unknown>): Result;
  print?(result: Result): void;
}

export function registerSetupCommand(program: Command): void {
  registerSetup(program, { setup: setupHome });
}

export function registerSetup<Result extends ReturnType<typeof setupHome>>(
  program: Command, runtime: SetupCommand<Result>,
): void {
  const setup = program
    .command("setup")
    .description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)")
    .option("--home <dir>", "Target workspace directory (defaults to current cwd)")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc")
    .option("--migrate", "Back up and rename bot memory.local.md files to AGENTS.local.md", false)
    .option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false);
  runtime.addTemplates?.(setup);
  setup
    .option("--with-coordinator", "Scaffold a bot to coordinate one assignment alone or as team leader (rw, spawn=self)", false)
    .option("--with-implementer", "Scaffold a bot to carry out and verify scoped work (rw, spawn=false)", false)
    .option("--with-inspector", "Scaffold a bot for independent review against supplied criteria (ro, spawn=false)", false)
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const homeOpts = workspaceHomeOpts(opts);
      const result = runtime.setup({
        homeDir: homeOpts.homeDir ?? process.cwd(),
        extendsConfig: opts.extends ?? null,
        migrate: Boolean(opts.migrate),
        ignoreRepos: Boolean(opts.ignoreRepos),
        withCoordinator: Boolean(opts.withCoordinator),
        withImplementer: Boolean(opts.withImplementer),
        withInspector: Boolean(opts.withInspector),
      }, opts);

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
      runtime.print?.(result);
      if (result.createdCoordinator) {
        console.log(`Created coordinator bot: ${result.botsDir}/coordinator`);
      }
      if (result.createdImplementer) {
        console.log(`Created implementer bot: ${result.botsDir}/implementer`);
      }
      if (result.createdInspector) {
        console.log(`Created inspector bot: ${result.botsDir}/inspector`);
      }
      console.log(pc.dim("Run bots doctor to check configuration and CLI availability."));
    });
}
