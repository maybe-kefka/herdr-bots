import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { isInsideDir } from "@herdr-bots/collab/paths";
import {
  compareFsEntries, type FsDirEntry, type FsFileEntry, type FsTreeEntry,
} from "@herdr-bots/protocol/fs-tree";
import {
  assertPreviewFileLimit, classifyPreviewFile, type PreviewFileClassification,
} from "@herdr-bots/collab/asks";

// 受控工作区文件树与只读文件预览逻辑：注册根校验在路由层完成，这里只接受 canonical 工作区根路径。
export const FS_TREE_DEFAULT_LIMIT = 2000;
const HEAVY_DIR_NAMES = new Set([
  ".git", "node_modules", "dist", "target", "build", ".next", ".cache", "coverage", "vendor",
]);

export interface FsTreeListing {
  readonly path: string;
  readonly entries: FsTreeEntry[];
  readonly total: number;
  readonly truncated: boolean;
}

export interface FsWatchTarget {
  readonly relative: string;
  readonly dirReal: string;
  readonly heavy: boolean;
}

export function isHeavyFsRelativePath(relative: string): boolean {
  return relative.split("/").some(segment => HEAVY_DIR_NAMES.has(segment));
}

export interface FsFileContent {
  readonly home: string;
  readonly path: string;
  readonly kind: "text" | "image";
  readonly mime: string;
  readonly size: number;
  readonly mtimeMs: number;
  readonly content?: string;
  readonly rawUrl?: string;
}

function fsError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

export function normalizeFsRelativePath(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw === "") return "";
  if (typeof raw !== "string" || raw.includes("\0") || raw.includes("\\") ||
      isAbsolute(raw) || /^[A-Za-z]:/.test(raw)) {
    throw fsError("Invalid relative path", 400);
  }
  const segments = raw.split("/");
  if (segments.some(segment => segment === "..")) {
    throw fsError("Path traversal is not allowed", 403);
  }
  return segments.filter(segment => segment !== "" && segment !== ".").join("/");
}

function openWorkspaceRoot(registeredHome: string): string {
  let real: string;
  try {
    real = realpathSync(registeredHome);
  } catch {
    throw fsError("Workspace root not found", 404);
  }
  let info;
  try {
    info = statSync(real);
  } catch {
    throw fsError("Workspace root not found", 404);
  }
  if (!info.isDirectory()) throw fsError("Workspace root is not a directory", 404);
  return real;
}

function assertContainedCandidate(rootReal: string, candidate: string): void {
  if (!isInsideDir(candidate, rootReal)) throw fsError("Path escapes workspace root", 403);
  resolveContainedSegments(rootReal, candidate, 0);
}

// 逐段解析符号链接（含悬空目标）：越界一律 403，根内不存在的尾段留给 realpath 判定 404。
function resolveContainedSegments(rootReal: string, target: string, depth: number): string {
  if (depth > 40 || !isInsideDir(target, rootReal)) {
    throw fsError("Path escapes workspace root", 403);
  }
  const rel = relative(rootReal, target);
  if (!rel) return rootReal;
  let current = rootReal;
  const segments = rel.split(/[\\/]+/).filter(segment => segment && segment !== ".");
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (segment === "..") throw fsError("Path escapes workspace root", 403);
    const next = join(current, segment);
    let info;
    try {
      info = lstatSync(next);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "ENOENT" || code === "ENOTDIR") return join(current, ...segments.slice(index));
      return current;
    }
    if (info.isSymbolicLink()) {
      let linkTarget: string;
      try {
        linkTarget = readlinkSync(next);
      } catch {
        throw fsError("Path escapes workspace root", 403);
      }
      const resolved = resolve(current, linkTarget);
      if (!isInsideDir(resolved, rootReal)) throw fsError("Path escapes workspace root", 403);
      const remaining = segments.slice(index + 1);
      const combined = remaining.length > 0 ? join(resolved, ...remaining) : resolved;
      return resolveContainedSegments(rootReal, combined, depth + 1);
    }
    current = next;
  }
  return current;
}

function resolveContainedDirectory(rootReal: string, relative: string): string {
  const candidate = relative ? resolve(rootReal, ...relative.split("/")) : rootReal;
  assertContainedCandidate(rootReal, candidate);
  let real: string;
  try {
    real = realpathSync(candidate);
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw fsError(code === "ENOENT" ? "Directory not found" : "Directory not accessible", code === "ENOENT" ? 404 : 403);
  }
  if (!isInsideDir(real, rootReal)) throw fsError("Path escapes workspace root", 403);
  try {
    if (!statSync(real).isDirectory()) throw fsError("Path is not a directory", 400);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error;
    throw fsError("Directory not accessible", 403);
  }
  return real;
}

function resolveContainedFile(rootReal: string, relative: string): { file: string; size: number; mtimeMs: number } {
  if (!relative) throw fsError("File path is required", 400);
  const candidate = resolve(rootReal, ...relative.split("/"));
  assertContainedCandidate(rootReal, candidate);
  let real: string;
  try {
    real = realpathSync(candidate);
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw fsError(code === "ENOENT" ? "File not found" : "File not accessible", code === "ENOENT" ? 404 : 403);
  }
  if (!isInsideDir(real, rootReal)) throw fsError("Path escapes workspace root", 403);
  let info;
  try {
    info = statSync(real);
  } catch {
    throw fsError("File not found", 404);
  }
  if (!info.isFile()) throw fsError("Path is not a regular file", 400);
  return { file: real, size: info.size, mtimeMs: info.mtimeMs };
}

export function resolveFsWatchDirectory(
  registeredHome: string,
  rawPath: string | null | undefined,
): FsWatchTarget {
  const relative = normalizeFsRelativePath(rawPath);
  const rootReal = openWorkspaceRoot(registeredHome);
  const dirReal = resolveContainedDirectory(rootReal, relative);
  return { relative, dirReal, heavy: isHeavyFsRelativePath(relative) };
}

function entryFor(rootReal: string, relative: string, name: string): FsTreeEntry | null {
  const full = join(rootReal, name);
  let linkInfo;
  try {
    linkInfo = lstatSync(full);
  } catch {
    return null;
  }
  const symlink = linkInfo.isSymbolicLink();
  let kind: "dir" | "file";
  let size = linkInfo.size;
  if (symlink) {
    try {
      const target = statSync(full);
      kind = target.isDirectory() ? "dir" : "file";
      if (kind === "file") size = target.size;
    } catch {
      kind = "file";
    }
  } else if (linkInfo.isDirectory()) {
    kind = "dir";
  } else if (linkInfo.isFile()) {
    kind = "file";
  } else {
    return null;
  }
  const path = relative ? `${relative}/${name}` : name;
  const base = {
    name,
    path,
    mtimeMs: linkInfo.mtimeMs,
    hidden: name.startsWith("."),
    heavy: kind === "dir" && HEAVY_DIR_NAMES.has(name),
  };
  if (kind === "dir") {
    const entry: FsDirEntry = { ...base, kind: "dir", symlink };
    return entry;
  }
  const entry: FsFileEntry = { ...base, kind: "file", size, symlink };
  return entry;
}

export function listFsTree(
  registeredHome: string,
  rawPath: string | null | undefined,
  options: { limit?: number } = {},
): FsTreeListing & { readonly home: string } {
  const relative = normalizeFsRelativePath(rawPath);
  const limit = Math.max(1, Math.floor(options.limit ?? FS_TREE_DEFAULT_LIMIT));
  const rootReal = openWorkspaceRoot(registeredHome);
  const dirReal = resolveContainedDirectory(rootReal, relative);
  let dirents;
  try {
    dirents = readdirSync(dirReal, { withFileTypes: true });
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw fsError(code === "ENOENT" ? "Directory not found" : "Directory not accessible", code === "ENOENT" ? 404 : 403);
  }
  const collected: FsTreeEntry[] = [];
  for (const dirent of dirents) {
    const name = dirent.name;
    if (!name || name.includes("\0")) continue;
    const entry = entryFor(dirReal, relative, name);
    if (entry) collected.push(entry);
  }
  collected.sort(compareFsEntries);
  const total = collected.length;
  return {
    home: registeredHome,
    path: relative,
    entries: collected.slice(0, limit),
    total,
    truncated: total > limit,
  };
}

export function readFsFilePreview(
  registeredHome: string,
  rawPath: string | null | undefined,
): FsFileContent {
  const relative = normalizeFsRelativePath(rawPath);
  const rootReal = openWorkspaceRoot(registeredHome);
  const resolved = resolveContainedFile(rootReal, relative);
  const classification: PreviewFileClassification = classifyPreviewFile(resolved.file);
  assertPreviewFileLimit(resolved.size, classification);
  if (classification.kind === "image") {
    return {
      home: registeredHome,
      path: relative,
      kind: "image",
      mime: classification.mime,
      size: resolved.size,
      mtimeMs: resolved.mtimeMs,
      rawUrl: `/api/fs/file?home=${encodeURIComponent(registeredHome)}&path=${encodeURIComponent(relative)}&raw=1&v=${encodeURIComponent(String(resolved.mtimeMs))}`,
    };
  }
  let data: Buffer;
  try {
    data = readFileSync(resolved.file);
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw fsError(code === "ENOENT" ? "File not found" : "File not accessible", code === "ENOENT" ? 404 : 403);
  }
  assertPreviewFileLimit(data.length, classification);
  return {
    home: registeredHome,
    path: relative,
    kind: "text",
    mime: classification.mime,
    size: data.length,
    mtimeMs: resolved.mtimeMs,
    content: data.toString("utf8"),
  };
}

export function readFsFileRaw(
  registeredHome: string,
  rawPath: string | null | undefined,
): { mime: string; data: Buffer } {
  const relative = normalizeFsRelativePath(rawPath);
  const rootReal = openWorkspaceRoot(registeredHome);
  const resolved = resolveContainedFile(rootReal, relative);
  const classification = classifyPreviewFile(resolved.file);
  if (classification.kind !== "image") {
    throw fsError("Raw preview is only available for image files", 415);
  }
  assertPreviewFileLimit(resolved.size, classification);
  let data: Buffer;
  try {
    data = readFileSync(resolved.file);
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw fsError(code === "ENOENT" ? "File not found" : "File not accessible", code === "ENOENT" ? 404 : 403);
  }
  assertPreviewFileLimit(data.length, classification);
  return { mime: classification.mime, data };
}
