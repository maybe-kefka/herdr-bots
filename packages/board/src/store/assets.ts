import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runtimeEntries } from "../config/runtime-entries.js";
import { isRecord } from "./types.js";

// Older services predate capability negotiation and always serve the Web UI.
export function boardWebEnabled(payload: unknown): boolean {
  return !isRecord(payload) || !Array.isArray(payload.capabilities) || payload.capabilities.includes("web");
}

export function boardAssetsDir(): string {
  return runtimeEntries().boardAssetsDir;
}

export function readBoardAsset(name: "index.html" | "app.js" | "styles.css"): string | null {
  const safe = new Set(["index.html", "app.js", "styles.css"]);
  if (!safe.has(name)) return null;
  try { return readFileSync(join(boardAssetsDir(), name), "utf8"); } catch { return null; }
}
