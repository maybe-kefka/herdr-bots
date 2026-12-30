import type { Command } from "commander";
import pc from "picocolors";
import type { BotMode, BotSpawnPolicy } from "@herdr-bots/bots/types";
import { parseBotSpawnPolicy } from "@herdr-bots/bots/workspace";
import { botTemplates, initBot } from "@herdr-bots/bots/runner";
import { workspaceHomeOpts } from "../cli-helpers.js";

function parseInitSpawn(raw: string): BotSpawnPolicy {
  const value = raw.trim();
  if (!value) throw new Error("--spawn expects false, true, self, global or a comma-separated allowlist");
  if (value === "allowed" || value === "forbidden") {
    throw new Error(`--spawn "${value}" is no longer supported; use false, true, self, global or a comma-separated allowlist (e.g. implementer,team:iteration)`);
  }
  if (value === "false") return false;
  if (value === "true") return true;
  if (value === "self" || value === "global") return value;
  const entries = value.split(",").map(entry => entry.trim());
  if (entries.some(entry => !entry)) throw new Error("--spawn allowlist contains an empty entry");
  return parseBotSpawnPolicy(entries, "Invalid --spawn");
}

export function registerInitCommand(program: Command, runtime = { botTemplates, initBot }): void {
  const templates = runtime.botTemplates();
  program
    .command("init <name>")
    .description("Scaffold a new bot under .herdr-bots/bots/ (or bots.local/ with --local)")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--local", "Create in ignored bots.local/ instead of tracked bots/", false)
    .option("--template <name>", `Initialize from a built-in template (${templates.join("|")})`)
    .option("--mode <mode>", "Default permission mode (ro|rw)", "rw")
    .option("--spawn <policy>", "Spawn policy: false|true|self|global or comma-separated allowlist (e.g. implementer,team:iteration)", "false")
    .option("--description <text>", "Short bot description")
    .action((name: string, opts) => {
      if (opts.template && !templates.includes(opts.template)) {
        throw new Error(`Unknown bot template "${opts.template}". Available templates: ${templates.join(", ")}`);
      }
      const created = runtime.initBot(name, {
        homeOpts: workspaceHomeOpts(opts),
        local: Boolean(opts.local),
        template: opts.template,
        mode: opts.mode as BotMode,
        spawn: parseInitSpawn(String(opts.spawn)),
        description: opts.description,
        callerCwd: process.cwd(),
      });
      const tplNote = created.template ? ` from template "${created.template}"` : "";
      console.log(
        `${pc.green("Created")} ${created.local ? "local" : "shared"} bot "${created.name}"${tplNote} at ${created.dir}`
      );
    });
}
