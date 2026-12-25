import type { Command } from "commander";
import type { HomeOptions } from "../types.js";
import { readBotMemory, resolveMemoryFile, writeBotMemory } from "../workspace/docs-store.js";
import { parseBotRef } from "../workspace/peers.js";
import { getBot } from "../workspace/registry.js";
import { readContentInput, workspaceHomeOpts } from "../workspace/cli-helpers.js";

function resolveRef(rawRef: string | undefined, homeOpts: HomeOptions) {
  const chosen = rawRef ?? process.env.BOTS_CURRENT_BOT;
  if (!chosen) {
    throw new Error("Missing <bot-ref> (or set $BOTS_CURRENT_BOT).");
  }
  return parseBotRef(chosen, {
    homeOpts,
    callerCwd: process.cwd(),
  });
}

export function registerMemoryCommand(program: Command): void {
  const memory = program
    .command("memory")
    .description("Manage bot machine-local memory (<bot>/AGENTS.local.md)");

  memory
    .command("path [bot-ref]")
    .description("Print the resolved bot local memory file path")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--file <relPath>", 'Relative "*.local.*" file inside bot dir')
    .action((botRef: string | undefined, opts) => {
      const ref = resolveRef(botRef, workspaceHomeOpts(opts));
      const bot = getBot(ref.botName, ref.targetHome);
      console.log(resolveMemoryFile(bot, opts.file));
    });

  memory
    .command("read [bot-ref]")
    .description("Read bot local memory")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--file <relPath>", 'Relative "*.local.*" file inside bot dir')
    .action((botRef: string | undefined, opts) => {
      const ref = resolveRef(botRef, workspaceHomeOpts(opts));
      const result = readBotMemory(ref.botName, { file: opts.file, homeOpts: ref.targetHome });
      process.stdout.write(result.content);
      if (!result.content.endsWith("\n")) process.stdout.write("\n");
    });

  memory
    .command("write [bot-ref]")
    .description("Write or append bot local memory")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--file <relPath>", 'Relative "*.local.*" file inside bot dir')
    .option("--content <text>", "Content to write (otherwise read from stdin)")
    .option("--append", "Append instead of overwriting", false)
    .action((botRef: string | undefined, opts) => {
      const ref = resolveRef(botRef, workspaceHomeOpts(opts));
      const content = readContentInput(opts.content);
      const result = writeBotMemory(ref.botName, {
        file: opts.file,
        content,
        append: Boolean(opts.append),
        homeOpts: ref.targetHome,
      });
      console.log(`${result.append ? "Appended" : "Wrote"} ${result.file}`);
    });
}
