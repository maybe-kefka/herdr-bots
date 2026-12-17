import { readFileSync } from "node:fs";
import type { HomeOptions } from "../types.js";

export function makeHomeOpts(explicitHome?: string): HomeOptions {
  return { homeDir: explicitHome ?? null, callerCwd: process.cwd() };
}

export function readContentInput(explicitContent?: string): string {
  if (explicitContent !== undefined) return explicitContent;
  if (process.stdin.isTTY) {
    throw new Error("Missing content: pass --content <text> or pipe content via stdin.");
  }
  return readFileSync(0, "utf8");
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
