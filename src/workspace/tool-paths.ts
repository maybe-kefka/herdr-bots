import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";

function realOrNearest(targetPath: string): string {
  const missing: string[] = [];
  let current = resolve(targetPath);
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    missing.unshift(basename(current));
    current = parent;
  }
  let base = current;
  try {
    base = realpathSync(current);
  } catch {
    // Keep the resolved path when the nearest ancestor is unreadable.
  }
  return resolve(base, ...missing);
}

function isStrictlyInside(targetPath: string, baseDir: string): boolean {
  const rel = relative(baseDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

export function resolveControlledToolPath(baseDir: string, entry: string, label: string): string {
  if (typeof entry !== "string" || !entry.trim() || entry.includes("\0")) {
    throw new Error(`${label}: expected a non-empty relative path`);
  }
  if (isAbsolute(entry) || /^[A-Za-z]:[\\/]/.test(entry) || entry.startsWith("\\")) {
    throw new Error(`${label}: expected a relative path inside ${baseDir}, got "${entry}"`);
  }
  if (entry.split(/[\\/]/).some((segment) => segment === "..")) {
    throw new Error(`${label}: path escapes ${baseDir}: "${entry}"`);
  }
  const base = resolve(baseDir);
  const full = resolve(base, entry);
  if (!isStrictlyInside(full, base)) {
    throw new Error(`${label}: path escapes ${baseDir}: "${entry}"`);
  }
  const realBase = realOrNearest(base);
  const realFull = realOrNearest(full);
  if (!isStrictlyInside(realFull, realBase)) {
    throw new Error(`${label}: path escapes ${baseDir} via symlink: "${entry}"`);
  }
  return full;
}

export function assertControlledToolPath(baseDir: string, targetPath: string, label: string): string {
  const base = resolve(baseDir);
  const full = resolve(targetPath);
  if (!isStrictlyInside(full, base)) {
    throw new Error(`${label}: path escapes ${baseDir}: "${targetPath}"`);
  }
  if (!isStrictlyInside(realOrNearest(full), realOrNearest(base))) {
    throw new Error(`${label}: path escapes ${baseDir} via symlink: "${targetPath}"`);
  }
  return full;
}
