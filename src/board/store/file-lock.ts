import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { isPidAlive } from "./discovery.js";
import { readJsonFile } from "./paths.js";

// Best-effort cross-process lock for board item answer/delivery mutations.
export function acquireFileLock(lockFile: string): (() => void) | null {
  mkdirSync(dirname(lockFile), { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockFile, JSON.stringify({
        pid: process.pid, at: Date.now(),
      }), { encoding: "utf8", flag: "wx", mode: 0o600 });
      return () => rmSync(lockFile, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") return null;
      const holder = readJsonFile<{ pid?: number; at?: number }>(lockFile);
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
        Date.now() - Number(holder.at ?? 0) > 5 * 60_000;
      if (!stale) return null;
      rmSync(lockFile, { force: true });
    }
  }
  return null;
}
