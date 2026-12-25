import type { Command } from "commander";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { findHomeDir, resolveBotsPaths } from "../workspace/paths.js";
import { workspaceHomeOpts } from "../workspace/cli-helpers.js";

export function registerAdaptersCommand(program: Command): void {
  program
    .command("adapters")
    .description("List available CLI adapters and their capabilities")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--json", "Output JSON", false)
    .action(async (opts) => {
      // Outside a workspace, show just the installed adapters.
      const workspace = findHomeDir(workspaceHomeOpts(opts));
      const registry = new AdapterRegistry(workspace ? resolveBotsPaths(workspace.home).metaDir : undefined);
      const rows = [];
      for (const name of registry.names) {
        try {
          const { adapter, source } = await registry.load(name);
          rows.push({ name, binary: adapter.binary, source, capabilities: adapter.capabilities });
        } catch (err) {
          rows.push({ name, error: err instanceof Error ? err.message : String(err) });
          process.exitCode = 1;
        }
      }
      if (opts.json) {
        console.log(JSON.stringify(rows, null, 2));
        return;
      }
      for (const row of rows) {
        if ("error" in row) console.error(`${row.name}: ${row.error}`);
        else console.log(`${row.name} (${row.source})  ${row.binary}  ${row.capabilities.join(", ")}`);
      }
    });
}
