import { homedir } from "node:os";
import { join } from "node:path";
import type { Command } from "commander";
import type { HomeOptions } from "@herdr-bots/bots/types";
import { HERDR_BOTS_DIR_NAME } from "@herdr-bots/bots/workspace";

export function workspaceHomeOpts({ home, global }: { home?: string; global?: boolean }): HomeOptions {
  if (home !== undefined && global) throw new Error("Choose either --home or --global.");
  return { homeDir: global ? join(homedir(), HERDR_BOTS_DIR_NAME) : home ?? null, callerCwd: process.cwd() };
}

export function addWorkspaceOption(command: Command): Command {
  return command
    .option("--home <dir>", "Explicit workspace directory")
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/");
}
