import {
  closeSync, existsSync, lstatSync, openSync, readdirSync, readSync, realpathSync, statSync,
} from "node:fs";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import type { ArtifactEntry, ArtifactKind } from "@herdr-bots/protocol/types";
import { ArtifactError } from "../model/errors.js";
import {
  ARTIFACT_ENTRIES_MAX, ARTIFACT_ENTRIES_MAX_DEPTH, ARTIFACT_MAX_FILE_BYTES, ARTIFACT_TEXT_LIMIT,
} from "../model/artifacts.js";
import type { BoardArtifact } from "../model/records.js";
import { isInsideDir } from "./paths.js";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);
const HTML_EXTENSIONS = new Set([".html", ".htm"]);
const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);

function artifactKindForFile(path: string): ArtifactKind {
  const ext = extname(path).toLowerCase();
  if (HTML_EXTENSIONS.has(ext)) return "html";
  if (IMAGE_EXTENSIONS.has(ext)) return "images";
  if (MARKDOWN_EXTENSIONS.has(ext)) return "markdown";
  return "file";
}

function normalizeRelative(value: string): string {
  if (typeof value !== "string" || value.includes("\0") || value.includes("\\") || isAbsolute(value)) {
    throw new ArtifactError("Invalid relative path", 400);
  }
  if (/^[A-Za-z]:/.test(value)) throw new ArtifactError("Invalid relative path", 400);
  const parts = value.split("/");
  if (parts.some(part => part === ".." || part === ".")) {
    throw new ArtifactError("Path traversal is not allowed", 403);
  }
  return parts.filter(Boolean).join("/");
}

function resolveEntryFile(root: string, entry: string): { file: string; relative: string; size: number } {
  const normalized = normalizeRelative(entry);
  if (!normalized) throw new ArtifactError("Invalid artifact entry", 400);
  const candidate = resolve(root, ...normalized.split("/"));
  if (!isInsideDir(candidate, root)) throw new ArtifactError("Entry escapes artifact directory", 403);
  let real: string;
  try {
    real = realpathSync(candidate);
  } catch {
    throw new ArtifactError("Artifact entry not found", 404);
  }
  if (!isInsideDir(real, root)) throw new ArtifactError("Entry escapes artifact directory", 403);
  const info = statSync(real);
  if (!info.isFile()) throw new ArtifactError("Artifact entry is not a regular file", 403);
  return { file: real, relative: normalized, size: info.size };
}

function scanDirectory(root: string, options: { maxEntries?: number; maxDepth?: number } = {}): ArtifactEntry[] {
  const maxEntries = options.maxEntries ?? ARTIFACT_ENTRIES_MAX;
  const maxDepth = options.maxDepth ?? ARTIFACT_ENTRIES_MAX_DEPTH;
  const entries: ArtifactEntry[] = [];
  const walk = (dir: string, rel: string, depth: number): void => {
    if (entries.length >= maxEntries || depth > maxDepth) return;
    let children;
    try {
      children = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return;
    }
    for (const child of children) {
      if (entries.length >= maxEntries) return;
      if (!child.name || child.name.startsWith(".") || child.name.includes("\0")) continue;
      const full = join(dir, child.name);
      const nextRel = rel ? `${rel}/${child.name}` : child.name;
      if (child.isSymbolicLink()) {
        let real: string;
        try { real = realpathSync(full); } catch { continue; }
        if (!isInsideDir(real, root)) continue;
        let info;
        try { info = statSync(real); } catch { continue; }
        if (!info.isFile()) continue;
        entries.push({ path: nextRel, size: info.size, image: IMAGE_EXTENSIONS.has(extname(child.name).toLowerCase()) });
        continue;
      }
      if (child.isDirectory()) {
        if (depth + 1 <= maxDepth) walk(full, nextRel, depth + 1);
        continue;
      }
      if (!child.isFile()) continue;
      let info;
      try { info = lstatSync(full); } catch { continue; }
      entries.push({ path: nextRel, size: info.size, image: IMAGE_EXTENSIONS.has(extname(child.name).toLowerCase()) });
    }
  };
  walk(root, "", 0);
  return entries;
}

function directoryHasImages(root: string): boolean {
  return scanDirectory(root, { maxEntries: 80, maxDepth: 4 }).some(entry => entry.image);
}

export function canonicalSource(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    throw new ArtifactError(`Artifact target not found: ${path}`, 400);
  }
}

function isDirectoryTarget(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function classifyLocalTarget(source: string, entryOption?: string | null): { kind: ArtifactKind; entry: string | null } {
  if (!isDirectoryTarget(source)) {
    if (entryOption !== undefined && entryOption !== null && String(entryOption).trim() !== "") {
      throw new ArtifactError("Artifact --entry is only valid for directory targets", 400);
    }
    return { kind: artifactKindForFile(source), entry: null };
  }
  if (entryOption !== undefined && entryOption !== null && String(entryOption).trim() !== "") {
    const chosen = normalizeRelative(String(entryOption));
    const resolved = resolveEntryFile(source, chosen);
    return { kind: "html", entry: resolved.relative };
  }
  const defaultEntry = join(source, "index.html");
  if (existsSync(defaultEntry)) {
    try {
      const real = realpathSync(defaultEntry);
      if (isInsideDir(real, source) && statSync(real).isFile()) return { kind: "html", entry: "index.html" };
    } catch { /* fall through to directory classification */ }
  }
  if (directoryHasImages(source)) return { kind: "images", entry: null };
  return { kind: "file", entry: null };
}

export function artifactIsDirectory(artifact: BoardArtifact): boolean {
  if (artifact.sourceType !== "local") return false;
  try { return statSync(artifact.source).isDirectory(); } catch { return false; }
}

export function artifactExists(artifact: BoardArtifact): boolean {
  if (artifact.sourceType === "url") return true;
  try { statSync(artifact.source); return true; } catch { return false; }
}

export function resolveArtifactFile(
  artifact: BoardArtifact,
  relPath = "",
  options: { maxBytes?: number } = {},
): { file: string; relative: string; size: number } {
  if (artifact.sourceType !== "local") throw new ArtifactError("Artifact is not a local file", 400);
  const source = canonicalSource(artifact.source);
  const maxBytes = options.maxBytes ?? ARTIFACT_MAX_FILE_BYTES;
  if (!isDirectoryTarget(source)) {
    const normalized = normalizeRelative(relPath);
    if (normalized && normalized !== basename(source)) throw new ArtifactError("Artifact file not found", 404);
    const info = statSync(source);
    if (!info.isFile()) throw new ArtifactError("Artifact target is not a regular file", 403);
    if (info.size > maxBytes) throw new ArtifactError("Artifact file too large", 413);
    return { file: source, relative: basename(source), size: info.size };
  }
  let normalized = normalizeRelative(relPath);
  if (!normalized) {
    if (!artifact.entry) throw new ArtifactError("Artifact directory has no entry file", 404);
    normalized = artifact.entry;
  }
  const resolved = resolveEntryFile(source, normalized);
  if (resolved.size > maxBytes) throw new ArtifactError("Artifact file too large", 413);
  return resolved;
}

export function readArtifactEntries(artifact: BoardArtifact): ArtifactEntry[] {
  if (artifact.sourceType !== "local" || !artifactIsDirectory(artifact)) {
    throw new ArtifactError("Artifact is not a local directory", 400);
  }
  if (!existsSync(artifact.source)) throw new ArtifactError("Artifact target not found", 404);
  const root = realpathSync(artifact.source);
  return scanDirectory(root);
}

export function readArtifactText(
  artifact: BoardArtifact,
  limit = ARTIFACT_TEXT_LIMIT,
): { path: string; content: string; size: number; truncated: boolean } {
  const resolved = resolveArtifactFile(artifact, artifactIsDirectory(artifact) ? (artifact.entry ?? "") : "");
  const length = Math.max(0, Math.min(resolved.size, limit));
  const buffer = Buffer.alloc(length);
  const fd = openSync(resolved.file, "r");
  try {
    if (length > 0) readSync(fd, buffer, 0, length, 0);
  } finally {
    closeSync(fd);
  }
  return {
    path: resolved.relative,
    content: buffer.toString("utf8"),
    size: resolved.size,
    truncated: resolved.size > length,
  };
}
