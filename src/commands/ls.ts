import type { Command } from "commander";
import pc from "picocolors";
import { loadPeers } from "../core/peers.js";
import { listBots } from "../core/registry.js";
import { resolveRoute } from "../core/routing.js";
import { makeHomeOpts } from "./shared.js";

export function registerListCommands(program: Command): void {
  program
    .command("ls")
    .alias("list")
    .description("List bots in .herdr-bots/bots/ and bots.local/")
    .option("--home <dir>", "Explicit workspace directory")
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const homeOpts = makeHomeOpts(opts.home);
      const bots = listBots(homeOpts);
      const rows = bots.map((bot) => {
        let routeSummary = "(unconfigured)";
        try {
          const route = resolveRoute({ botName: bot.name, taskType: bot.taskType, homeOpts });
          routeSummary = [route.cli, route.provider, route.model].filter(Boolean).join("/");
          if (route.thinking) routeSummary += ` (${route.thinking})`;
        } catch (err) {
          routeSummary = `error: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`;
        }
        return {
          name: bot.name,
          source: bot.source,
          taskType: bot.taskType,
          mode: bot.mode,
          spawn: bot.spawn,
          route: routeSummary,
          description: bot.description,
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

      const header = ["NAME", "SOURCE", "TASK-TYPE", "MODE", "ROUTE", "DESCRIPTION"];
      const table = [
        header,
        ...rows.map((r) => [r.name, r.source, r.taskType, r.mode, r.route, r.description]),
      ];
      const widths = header.map((_, col) => Math.max(...table.map((row) => row[col].length)));
      table.forEach((row, idx) => {
        const line = row.map((cell, col) => cell.padEnd(widths[col])).join("  ").trimEnd();
        console.log(idx === 0 ? pc.bold(line) : line);
      });
    });

  program
    .command("peers")
    .description("List peer workspace aliases from peers.jsonc / peers.local.jsonc")
    .option("--home <dir>", "Explicit workspace directory")
    .option("--json", "Output JSON", false)
    .action((opts) => {
      const peers = loadPeers(makeHomeOpts(opts.home));
      if (opts.json) {
        console.log(JSON.stringify(peers, null, 2));
        return;
      }
      const entries = Object.entries(peers);
      if (entries.length === 0) {
        console.log("No peer aliases configured in .herdr-bots/peers.jsonc or peers.local.jsonc.");
        return;
      }
      for (const [alias, target] of entries) {
        console.log(`${pc.cyan(alias)} -> ${target}`);
      }
    });
}
