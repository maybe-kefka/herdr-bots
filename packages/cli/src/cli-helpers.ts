import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Command } from "commander";
import type { HomeOptions } from "@herdr-bots/bots/types";
import { HERDR_BOTS_DIR_NAME } from "@herdr-bots/bots/workspace";

export function makeHomeOpts(explicitHome?: string, global = false): HomeOptions {
  if (explicitHome !== undefined && global) {
    throw new Error("Choose either --home or --global.");
  }
  return {
    homeDir: global ? join(homedir(), HERDR_BOTS_DIR_NAME) : explicitHome ?? null,
    callerCwd: process.cwd(),
  };
}

export function workspaceHomeOpts(opts: { home?: string; global?: boolean }): HomeOptions {
  return makeHomeOpts(opts.home, Boolean(opts.global));
}

export function addWorkspaceOption(command: Command, description = "Explicit workspace directory"): Command {
  return command
    .option("--home <dir>", description)
    .option("-g, --global", "Use the personal workspace ~/.herdr-bots/");
}

export function parseFallbackOption(raw: boolean | string | undefined): number | null {
  if (raw === undefined || raw === false) return null;
  if (raw === true) return 0;
  const idx = Number(raw);
  if (!Number.isInteger(idx) || idx < 0) {
    throw new Error(`Invalid --fallback index "${raw}": expected a non-negative integer.`);
  }
  return idx;
}

export function readContentInput(explicitContent?: string): string {
  if (explicitContent !== undefined) return explicitContent;
  if (process.stdin.isTTY) {
    throw new Error("Missing content: pass --content <text> or pipe content via stdin.");
  }
  return readFileSync(0, "utf8");
}
