import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";

export function realPathOrNearest(targetPath: string): string {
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
  const realBase = realPathOrNearest(base);
  const realFull = realPathOrNearest(full);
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
  if (!isStrictlyInside(realPathOrNearest(full), realPathOrNearest(base))) {
    throw new Error(`${label}: path escapes ${baseDir} via symlink: "${targetPath}"`);
  }
  return full;
}

/** 校验主体目录真实路径等于父目录真实路径下的同名条目，拒绝主体目录自身指向其他主体的符号链接。 */
export function assertControlledSubjectEntry(baseDir: string, subjectDir: string, label: string): string {
  const full = assertControlledToolPath(baseDir, subjectDir, label);
  const expectedReal = resolve(realPathOrNearest(dirname(full)), basename(full));
  if (realPathOrNearest(full) !== expectedReal) {
    throw new Error(`${label}: path escapes ${baseDir} via symlink: "${subjectDir}"`);
  }
  return full;
}
