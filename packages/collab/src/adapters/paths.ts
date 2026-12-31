import { createHash } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

export function boardPaths(home: string) {
  const dir = join(resolve(home), ".herdr-bots", "runtime", "board");
  return {
    dir,
    database: join(dir, "board.db"),
    itemsDir: join(dir, "items"),
    artifactsDir: join(dir, "artifacts"),
    tasksDir: join(dir, "tasks"),
    workspacesFile: join(dir, "workspaces.json"),
  };
}

export function contextKey(terminalId: string): string {
  return createHash("sha256").update(terminalId).digest("hex");
}

export function contextPath(home: string, terminalId: string): string {
  return join(boardPaths(home).dir, "task-contexts", `${contextKey(terminalId)}.json`);
}

export function boardItemFile(home: string, id: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error(`Invalid board item id "${id}"`);
  return join(boardPaths(home).itemsDir, `${id}.json`);
}

export function boardTaskDir(home: string, id: string): string {
  // Passive Board discovery loads this module without the Task runtime.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) throw new Error(`Invalid task id "${id}"`);
  return join(boardPaths(home).tasksDir, id);
}

export function boardTaskFile(home: string, id: string): string {
  return join(boardTaskDir(home, id), "task.json");
}

export function boardTaskFilesDir(home: string, id: string): string {
  return join(boardTaskDir(home, id), "files");
}

export function boardItemDeliveryLock(home: string, id: string): string {
  return join(boardPaths(home).itemsDir, `${id}.deliver.lock`);
}

export function canonicalizeFiles(files: unknown, cwd = process.cwd()): string[] {
  if (files === undefined) return [];
  if (!Array.isArray(files)) throw new Error("files must be an array of paths");
  const result: string[] = [];
  for (const item of files) {
    if (typeof item !== "string" || !item.trim() || item.includes("\0")) {
      throw new Error("file paths must be non-empty strings");
    }
    const abs = resolve(cwd, item);
    let real: string;
    try {
      real = realpathSync(abs);
    } catch {
      throw new Error(`File not found: ${item}`);
    }
    if (!statSync(real).isFile()) throw new Error(`Not a regular file: ${item}`);
    if (!result.includes(real)) result.push(real);
  }
  return result;
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function canonicalPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

export function sameBoardHome(a: string, b: string): boolean {
  return canonicalPath(a) === canonicalPath(b);
}

export function isInsideDir(target: string, baseDir: string): boolean {
  const rel = relative(canonicalPath(baseDir), canonicalPath(target));
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(`..${sep}`));
}
