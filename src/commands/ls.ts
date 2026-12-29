import type { Command } from "commander";
import pc from "picocolors";
import { loadPeers } from "../workspace/peers.js";
import { listBots } from "../workspace/registry.js";
import { loadConfig, resolveEffectiveSpawnPolicy } from "../config/local-config.js";
import { formatEffectiveSpawnLabel, formatSpawnPolicy } from "../workspace/spawn-policy.js";
import { resolveLaunch } from "../config/launch.js";
import { addWorkspaceOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";

export function registerListCommands(program: Command): void {
  addWorkspaceOption(program
    .command("ls")
    .alias("list")
    .description("List bots in .herdr-bots/bots/ and bots.local/"))
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const homeOpts = workspaceHomeOpts(opts);
      const bots = listBots(homeOpts);
      const config = loadConfig(homeOpts);
      const rows = bots.map((bot) => {
        let spawnLabel = formatSpawnPolicy(bot.spawn);
        try {
          spawnLabel = formatEffectiveSpawnLabel(resolveEffectiveSpawnPolicy(config, bot, bot.name).policy);
        } catch {
          // Keep the portable bot.jsonc label when local spawn resolution fails.
        }
        let summary = "(unconfigured)";
        try {
          const launch = resolveLaunch(config, { botRef: bot.name });
          summary = [launch.cli, launch.provider, launch.model].filter(Boolean).join("/");
          if (launch.thinking) summary += ` (${launch.thinking})`;
        } catch (err) {
          summary = `error: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`;
        }
        return {
          name: bot.name,
          source: bot.source,
          mode: bot.mode,
          spawn: spawnLabel,
          launch: summary,
          description: bot.description,
          ...(bot.taskHandler ? { taskHandler: bot.taskHandler } : {}),
          dir: bot.dir,
        };
      });

      if (opts.json) {
        console.log(JSON.stringify(rows, null, 2));
        return;
      }

      if (rows.length === 0) {
        console.log("No bots found in .herdr-bots/bots/ or bots.local/. Create one with: bots init <name>");
        return;
      }

      const header = ["NAME", "SOURCE", "MODE", "LAUNCH", "DESCRIPTION"];
      const table = [
        header,
        ...rows.map((r) => [r.name, r.source, r.mode, r.launch, r.description]),
      ];
      const widths = header.map((_, col) => Math.max(...table.map((row) => row[col].length)));
      table.forEach((row, idx) => {
        const line = row.map((cell, col) => cell.padEnd(widths[col])).join("  ").trimEnd();
        console.log(idx === 0 ? pc.bold(line) : line);
      });
    });

  addWorkspaceOption(program
    .command("peers")
    .description("List peer workspace aliases from peers.jsonc and config.local.jsonc peers"))
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const peers = loadPeers(workspaceHomeOpts(opts));
      if (opts.json) {
        console.log(JSON.stringify(peers, null, 2));
        return;
      }
      const entries = Object.entries(peers);
      if (entries.length === 0) {
        console.log("No peer aliases configured in .herdr-bots/peers.jsonc or config.local.jsonc peers.");
        return;
      }
      for (const [alias, target] of entries) {
        console.log(`${pc.cyan(alias)} -> ${target}`);
      }
    });
}
