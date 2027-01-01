import { existsSync, readFileSync } from "node:fs";
import { boardPaths } from "../paths.js";
import { fingerprint } from "../fingerprint.js";
import { scanLegacy } from "./import-json.js";

export function legacyFingerprint(home: string): string {
  try {
    const scan = scanLegacy(home, true);
    const entries = [...scan.files.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([source, hash]) => `${source}:${hash}`);
    return fingerprint(entries.join("\n"));
  } catch (error) {
    return fingerprint(`error:${error instanceof Error ? error.message : String(error)}`);
  }
}

export function sourceFingerprint(home: string): string {
  const { database } = boardPaths(home);
  const parts = [`legacy:${legacyFingerprint(home)}`];
  if (existsSync(database)) {
    parts.push(`db:${fingerprint(readFileSync(database))}`);
    const wal = `${database}-wal`;
    if (existsSync(wal)) parts.push(`wal:${fingerprint(readFileSync(wal))}`);
  }
  return fingerprint(parts.join("\n"));
}
