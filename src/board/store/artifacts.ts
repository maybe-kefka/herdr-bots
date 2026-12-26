import { randomBytes } from "node:crypto";
import {
  chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, realpathSync, rmSync, statSync,
} from "node:fs";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import { atomicWriteJson, boardArtifactFile, boardPaths, isInsideDir, isRecord, readJsonFile } from "./paths.js";
import type {
  ArtifactEntry, ArtifactKind, ArtifactSourceType, BoardArtifact, BoardArtifactView,
} from "./types.js";

export const ARTIFACT_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const ARTIFACT_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
export const ARTIFACT_MAX_FILE_BYTES = 32 * 1024 * 1024;
export const ARTIFACT_TEXT_LIMIT = 256 * 1024;
export const ARTIFACT_ENTRIES_MAX = 500;
export const ARTIFACT_ENTRIES_MAX_DEPTH = 6;

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);
const HTML_EXTENSIONS = new Set([".html", ".htm"]);
const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);

export class ArtifactError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ArtifactError";
    this.statusCode = statusCode;
  }
}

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

function canonicalSource(path: string): string {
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

function existingEntryAlias(): string {
  return "index.html";
}

function classifyLocalTarget(source: string, entryOption?: string | null): { kind: ArtifactKind; entry: string | null } {
  if (!isDirectoryTarget(source)) {
    if (entryOption !== undefined && entryOption !== null && String(entryOption).trim() !== "") {
      throw new ArtifactError("Artifact --entry is only valid for directory targets", 400);
    }
    return { kind: artifactKindForFile(source), entry: null };
  }
  const htmlAlias = existingEntryAlias();
  if (entryOption !== undefined && entryOption !== null && String(entryOption).trim() !== "") {
    const chosen = normalizeRelative(String(entryOption));
    const resolved = resolveEntryFile(source, chosen);
    return { kind: "html", entry: resolved.relative };
  }
  const defaultEntry = join(source, htmlAlias);
  if (existsSync(defaultEntry)) {
    try {
      const real = realpathSync(defaultEntry);
      if (isInsideDir(real, source) && statSync(real).isFile()) return { kind: "html", entry: htmlAlias };
    } catch { /* fall through to directory classification */ }
  }
  if (directoryHasImages(source)) return { kind: "images", entry: null };
  return { kind: "file", entry: null };
}

function normalizeUrlTarget(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0")) throw new ArtifactError("Artifact target is required", 400);
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(trimmed);
  if (!scheme) return "";
  const protocol = scheme[1].toLowerCase();
  if (protocol !== "http" && protocol !== "https") {
    throw new ArtifactError(`Unsupported artifact URL scheme "${scheme[1]}": use http or https`, 400);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ArtifactError(`Invalid artifact URL: ${trimmed}`, 400);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ArtifactError(`Unsupported artifact URL scheme "${parsed.protocol.replace(/:$/, "")}": use http or https`, 400);
  }
  if (!parsed.hostname) throw new ArtifactError(`Invalid artifact URL: ${trimmed}`, 400);
  return parsed.toString();
}

export interface AddArtifactOptions {
  home: string;
  target: string;
  name?: string | null;
  title?: string | null;
  scope?: string | null;
  entry?: string | null;
  cwd?: string;
}

export interface AddArtifactResult {
  artifact: BoardArtifact;
  created: boolean;
  updated: boolean;
}

function newReadToken(): string {
  return randomBytes(24).toString("base64url");
}

function newArtifactId(): string {
  return `art-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
}

function writeArtifactRecord(home: string, artifact: BoardArtifact): void {
  const dir = boardPaths(home).artifactsDir;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") chmodSync(dir, 0o700);
  atomicWriteJson(boardArtifactFile(home, artifact.id), artifact, 0o600);
}

export function isValidArtifactName(name: unknown): name is string {
  return typeof name === "string" && ARTIFACT_NAME_PATTERN.test(name);
}

export function isValidArtifactId(id: unknown): id is string {
  return typeof id === "string" && ARTIFACT_ID_PATTERN.test(id);
}

export function readArtifactOrNull(home: string, id: string): BoardArtifact | null {
  if (!isValidArtifactId(id)) return null;
  const raw = readJsonFile<unknown>(boardArtifactFile(home, id));
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || raw.id !== id || typeof raw.title !== "string" ||
      typeof raw.source !== "string" || (raw.sourceType !== "local" && raw.sourceType !== "url") ||
      typeof raw.kind !== "string" || typeof raw.createdAt !== "string" || typeof raw.updatedAt !== "string") {
    return null;
  }
  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : null,
    title: raw.title,
    scope: typeof raw.scope === "string" ? raw.scope : null,
    kind: raw.kind as ArtifactKind,
    sourceType: raw.sourceType as ArtifactSourceType,
    source: raw.source,
    entry: typeof raw.entry === "string" ? raw.entry : null,
    readToken: typeof raw.readToken === "string" ? raw.readToken : null,
    home: typeof raw.home === "string" ? raw.home : home,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export function readArtifact(home: string, id: string): BoardArtifact {
  if (!isValidArtifactId(id)) throw new ArtifactError(`Artifact not found: ${id}`, 404);
  const artifact = readArtifactOrNull(home, id);
  if (!artifact) throw new ArtifactError(`Artifact not found: ${id}`, 404);
  return artifact;
}

export function addArtifact(options: AddArtifactOptions): AddArtifactResult {
  const home = resolve(options.home);
  const rawTarget = String(options.target ?? "").trim();
  if (!rawTarget || rawTarget.includes("\0")) throw new ArtifactError("Artifact target is required", 400);
  let name: string | null = null;
  if (options.name !== undefined && options.name !== null && String(options.name).trim() !== "") {
    const candidate = String(options.name).trim();
    if (!isValidArtifactName(candidate)) {
      throw new ArtifactError(`Invalid artifact --name "${candidate}": expected ${ARTIFACT_NAME_PATTERN.source}`, 400);
    }
    name = candidate;
  }
  const titleOpt = options.title !== undefined && options.title !== null ? String(options.title).trim() : "";
  const scopeProvided = options.scope !== undefined;
  const scopeOpt = options.scope !== undefined && options.scope !== null ? String(options.scope).trim() : "";

  let sourceType: ArtifactSourceType;
  let source: string;
  let kind: ArtifactKind;
  let entry: string | null = null;
  let urlText = null as string | null;
  const looksWindowsPath = /^[A-Za-z]:[\\/]/.test(rawTarget);
  urlText = looksWindowsPath ? "" : normalizeUrlTarget(rawTarget);
  if (urlText) {
    sourceType = "url";
    source = urlText;
    kind = "url";
  } else {
    sourceType = "local";
    source = canonicalSource(resolve(options.cwd ?? process.cwd(), rawTarget));
    const classified = classifyLocalTarget(source, options.entry);
    kind = classified.kind;
    entry = classified.entry;
  }
  const existing = name ? readArtifactOrNull(home, name) : null;
  if (existing && existing.sourceType === "local" && sourceType === "url") {
    // updating a local registration to an external URL drops its sandbox token
  }
  const now = new Date().toISOString();
  const id = name ?? newArtifactId();
  const defaultTitle = sourceType === "url"
    ? new URL(source).hostname + (new URL(source).pathname !== "/" ? new URL(source).pathname : "")
    : basename(source);
  const artifact: BoardArtifact = {
    id,
    name,
    title: titleOpt || existing?.title || defaultTitle,
    scope: scopeProvided ? (scopeOpt || null) : (existing?.scope ?? null),
    kind,
    sourceType,
    source,
    entry,
    readToken: sourceType === "local" ? (existing?.sourceType === "local" && existing.readToken ? existing.readToken : newReadToken()) : null,
    home,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  writeArtifactRecord(home, artifact);
  return { artifact, created: !existing, updated: Boolean(existing) };
}

export function listArtifacts(home: string): BoardArtifact[] {
  const dir = boardPaths(home).artifactsDir;
  if (!existsSync(dir)) return [];
  const result: BoardArtifact[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const id = entry.name.slice(0, -5);
    const artifact = readArtifactOrNull(home, id);
    if (artifact) result.push(artifact);
  }
  return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}

export function removeArtifact(home: string, id: string): BoardArtifact {
  const artifact = readArtifact(home, id);
  rmSync(boardArtifactFile(home, id), { force: true });
  return artifact;
}

export function artifactIsDirectory(artifact: BoardArtifact): boolean {
  if (artifact.sourceType !== "local") return false;
  try { return statSync(artifact.source).isDirectory(); } catch { return false; }
}

export function artifactExists(artifact: BoardArtifact): boolean {
  if (artifact.sourceType === "url") return true;
  try { statSync(artifact.source); return true; } catch { return false; }
}

export function artifactToView(artifact: BoardArtifact): BoardArtifactView {
  const isDirectory = artifactIsDirectory(artifact);
  const exists = artifactExists(artifact);
  let sandboxPath: string | null = null;
  if (artifact.sourceType === "local" && artifact.readToken) {
    sandboxPath = isDirectory
      ? `/a/${artifact.readToken}/`
      : `/a/${artifact.readToken}/${encodeURIComponent(basename(artifact.source))}`;
  }
  const { readToken: _readToken, ...rest } = artifact;
  return {
    ...rest,
    workspace: artifact.home,
    sandboxPath,
    isDirectory,
    exists,
  };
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

export function artifactDisplayName(artifact: BoardArtifact): string {
  return artifact.name ?? basename(artifact.source);
}

export function artifactRelativeKey(home: string, id: string): string {
  return `${resolve(home)}|${id}`;
}

export function artifactCanvasPath(artifact: BoardArtifact): string | null {
  if (artifact.sourceType !== "local" || !artifact.readToken) return null;
  if (artifactIsDirectory(artifact)) return `/a/${artifact.readToken}/`;
  return `/a/${artifact.readToken}/${encodeURIComponent(basename(artifact.source))}`;
}
