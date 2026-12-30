import type { Command } from "commander";
import { registerToolsCommand as register } from "@herdr-bots/cli/commands/tools";

export function registerToolsCommand(program: Command): void {
  register(program, env => ({ boardUrl: env.BOTS_BOARD_URL ?? null }));
}
