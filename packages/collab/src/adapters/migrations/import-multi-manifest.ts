import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { isRecord } from "@herdr-bots/protocol/types";
import { canonicalImportHome, normalizeImportSourcePath } from "./import-multi-util.js";

export interface BoardImportManifest {
  readonly sources: readonly string[];
  readonly fingerprint?: string;
}

interface ResolvedImportInputs {
  readonly sources: readonly string[];
  readonly manifestFingerprint?: string;
}

export function readBoardImportManifest(file: string): BoardImportManifest {
  if (typeof file !== "string" || !file.trim() || file.includes("\0")) {
    throw new Error("Manifest path must be a non-empty path");
  }
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, "utf8")); }
  catch (error) {
    throw new Error(`Invalid import manifest ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isRecord(raw)) throw new Error("Import manifest must be a JSON object");
  const keys = Object.keys(raw);
  for (const key of keys) {
    if (key !== "sources" && key !== "fingerprint") {
      throw new Error(`Unknown import manifest property "${key}"`);
    }
  }
  if (!Array.isArray(raw.sources) || raw.sources.length === 0) {
    throw new Error("Import manifest requires a non-empty sources array");
  }
  const baseDir = dirname(resolve(file));
  const sources: string[] = [];
  for (const source of raw.sources) {
    if (typeof source !== "string" || !source.trim() || source.includes("\0")) {
      throw new Error("Import manifest sources must be non-empty path strings");
    }
    sources.push(normalizeImportSourcePath(source, baseDir));
  }
  if (raw.fingerprint !== undefined && (typeof raw.fingerprint !== "string" || !raw.fingerprint.trim())) {
    throw new Error("Import manifest fingerprint must be a non-empty string");
  }
  return {
    sources,
    ...(typeof raw.fingerprint === "string" ? { fingerprint: raw.fingerprint } : {}),
  };
}

export function resolveImportInputs(
  importFrom: readonly string[] | undefined, manifestFile: string | undefined,
): ResolvedImportInputs {
  const inputs: string[] = [];
  for (const source of importFrom ?? []) inputs.push(normalizeImportSourcePath(source));
  let manifestFingerprint: string | undefined;
  if (manifestFile !== undefined) {
    const manifest = readBoardImportManifest(manifestFile);
    inputs.push(...manifest.sources);
    manifestFingerprint = manifest.fingerprint;
  }
  const deduped = new Map<string, string>();
  for (const input of inputs) {
    const canonical = canonicalImportHome(input);
    if (!deduped.has(canonical)) deduped.set(canonical, input);
  }
  if (deduped.size === 0) {
    throw new Error("No import sources provided; pass --import-from <dir> or --manifest <file>");
  }
  return {
    sources: [...deduped.values()],
    ...(manifestFingerprint !== undefined ? { manifestFingerprint } : {}),
  };
}
