import type { Command } from "commander";
import { readBotDoc, writeBotDoc } from "../workspace/docs-store.js";
import { parseBotRef } from "../workspace/peers.js";
import { readContentInput, workspaceHomeOpts } from "../workspace/cli-helpers.js";

export function registerDocCommand(program: Command): void {
  const doc = program
    .command("doc")
    .description("Read or edit bot definition files (writing shared bots/ requires its repo cwd)");

  doc
    .command("read <bot-ref>")
    .description("Read a document inside a bot directory")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--file <relPath>", "Relative file inside bot directory", "AGENTS.md")
    .action((botRef: string, opts) => {
      const ref = parseBotRef(botRef, {
        homeOpts: workspaceHomeOpts(opts),
        callerCwd: process.cwd(),
      });
      const result = readBotDoc(ref.botName, { file: opts.file, homeOpts: ref.targetHome });
      process.stdout.write(result.content);
      if (!result.content.endsWith("\n")) process.stdout.write("\n");
    });

  doc
    .command("write <bot-ref>")
    .description("Write or append a file inside a bot directory (validates bot.jsonc)")
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/")
    .option("--file <relPath>", "Relative file inside bot directory", "AGENTS.md")
    .option("--content <text>", "Content to write (otherwise read from stdin)")
    .option("--append", "Append instead of overwriting", false)
    .action((botRef: string, opts) => {
      const ref = parseBotRef(botRef, {
        homeOpts: workspaceHomeOpts(opts),
        callerCwd: process.cwd(),
      });
      const content = readContentInput(opts.content);
      const result = writeBotDoc(ref.botName, {
        file: opts.file,
        content,
        append: Boolean(opts.append),
        callerCwd: process.cwd(),
        homeOpts: ref.targetHome,
      });
      console.log(`${result.append ? "Appended" : "Wrote"} ${result.file}`);
    });
}
