import { formatFileBytes } from "../../shared/lib/file.js";
import type { FsTreeEntry } from "./types.js";


const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown"]);
export const FS_RELATIVE_PATH_MAX_LENGTH = 4096;

export function isValidFsRelativePath(path: string): boolean {
  if (typeof path !== "string" || !path || path.length > FS_RELATIVE_PATH_MAX_LENGTH) return false;
  if (path.includes("\0") || path.includes("\\") || path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false;
  const segments = path.split("/");
  return segments.every(segment => segment.length > 0 && segment !== "." && segment !== "..");
}

export function isMarkdownPath(path: string): boolean {
  const clean = path.split(/[?#]/)[0] ?? path;
  const dot = clean.lastIndexOf(".");
  const slash = clean.lastIndexOf("/");
  if (dot <= slash) return false;
  return MARKDOWN_EXTENSIONS.has(clean.slice(dot).toLowerCase());
}

export function fsEntrySummary(entry: FsTreeEntry): string {
  if (entry.kind === "dir") {
    const parts: string[] = [];
    if (entry.heavy) parts.push("重目录");
    if (entry.symlink) parts.push("链接");
    return parts.join(" · ") || "目录";
  }
  const parts = [formatFileBytes(entry.size)];
  if (entry.symlink) parts.push("链接");
  return parts.join(" · ");
}
