import { randomBytes } from "node:crypto";
import {
  chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { DEFAULT_BOARD_PORT } from "../config/board-address.js";

export function defaultBoardPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.BOTS_BOARD_PORT;
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_BOARD_PORT;
  const value = Number(raw.trim());
  return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : DEFAULT_BOARD_PORT;
}

export function boardPaths(home: string) {
  const dir = join(resolve(home), ".herdr-bots", "runtime", "board");
  return {
    dir,
    database: join(dir, "board.db"),
    itemsDir: join(dir, "items"),
    artifactsDir: join(dir, "artifacts"),
    tasksDir: join(dir, "tasks"),
    serverFile: join(dir, "server.json"),
    lockFile: join(dir, "start.lock"),
    workspacesFile: join(dir, "workspaces.json"),
  };
}

export function boardItemFile(home: string, id: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error(`Invalid board item id "${id}"`);
  return join(boardPaths(home).itemsDir, `${id}.json`);
}

export function boardArtifactFile(home: string, id: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error(`Invalid artifact id "${id}"`);
  return join(boardPaths(home).artifactsDir, `${id}.json`);
}

export function boardTaskDir(home: string, id: string): string {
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

export function boardItemAnswerLock(home: string, id: string): string {
  return join(boardPaths(home).itemsDir, `${id}.answer.lock`);
}

export function atomicWriteJson(file: string, value: unknown, mode = 0o600): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode });
    if (process.platform !== "win32") chmodSync(temp, mode);
    renameSync(temp, file);
    if (process.platform !== "win32") chmodSync(file, mode);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function readJsonFile<T>(file: string): T | null {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export { isRecord } from "./types.js";

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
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
