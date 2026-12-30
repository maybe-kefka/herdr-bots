import type { Command } from "commander";
import { registerInitCommand as register } from "@herdr-bots/cli/commands/init";
import { botTemplates, initBot } from "../runner/init.js";

export function registerInitCommand(program: Command): void {
  register(program, { botTemplates, initBot });
}
