import type { Command } from "commander";
import { sessionProfileFromEnv } from "@herdr-bots/bots";
import { createProgram, type ProgramOptions } from "./cli.js";
import { renderManual } from "./skill-manual.js";

export { runBotsCli, runBotsEntry, type ProgramOptions } from "./cli.js";
export { renderManual, BOTS_SKILL_MANUAL } from "./skill-manual.js";

// Library callers can still use Command.parse() synchronously, including for --skill.
export function createBotsProgram(passthrough: string[] = [], options: ProgramOptions = {}): Command {
  const onSkill = () => {
    process.stdout.write(options.manual ? options.manual(false) : renderManual(sessionProfileFromEnv(process.env)));
  };
  return createProgram(passthrough, onSkill, options.registerCommands);
}
