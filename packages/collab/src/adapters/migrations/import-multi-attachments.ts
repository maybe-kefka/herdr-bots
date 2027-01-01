import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, rmdirSync, writeSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fingerprint } from "../fingerprint.js";
import { boardPaths, isInsideDir } from "../paths.js";
import type { PlanData } from "./import-multi-plan.js";

export interface AttachmentPrepResult {
  readonly prepared: number;
  readonly reused: number;
  readonly createdFiles: readonly string[];
  readonly createdDirs: readonly string[];
}

interface CreatedState {
  readonly files: string[];
  readonly dirs: string[];
}

function createdDirsFor(path: string): string[] {
  const missing: string[] = [];
  let current = path;
  while (!existsSync(current)) {
    missing.push(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return missing;
}

function ensureDir(path: string, created: CreatedState): void {
  const missing = createdDirsFor(path);
  if (!existsSync(path)) {
    mkdirSync(path, { recursive: true, mode: 0o700 });
    for (const dir of missing.reverse()) created.dirs.push(dir);
  }
  if (!lstatSync(path).isDirectory()) throw new Error(`Target attachment directory is not a directory: ${path}`);
  if (process.platform !== "win32") {
    try { chmodSync(path, 0o700); } catch { /* best effort */ }
  }
}

function cleanupCreated(created: CreatedState): void {
  for (const file of created.files.reverse()) rmSync(file, { force: true });
  for (const dir of created.dirs.reverse()) {
    try { rmdirSync(dir); } catch { /* not empty or already gone */ }
  }
}

function writeExclusiveFile(target: string, bytes: Buffer, token: string, created: CreatedState): void {
  const dir = dirname(target);
  const temp = join(dir, `.${basename(target)}.${token}.tmp`);
  const fd = openSync(temp, "wx", 0o600);
  created.files.push(temp);
  try {
    writeSync(fd, bytes);
  } finally { closeSync(fd); }
  if (process.platform !== "win32") {
    try { chmodSync(temp, 0o600); } catch { /* best effort */ }
  }
  if (existsSync(target)) {
    const current = lstatSync(target);
    if (current.isFile() && fingerprint(readFileSync(target)) === fingerprint(bytes)) {
      rmSync(temp, { force: true });
      created.files.pop();
      return;
    }
    throw new Error(`Target attachment appeared with different content: ${target}`);
  }
  renameSync(temp, target);
  created.files.pop();
  created.files.push(target);
}

export function prepareAttachments(targetHome: string, plan: PlanData, token: string): AttachmentPrepResult {
  const created: CreatedState = { files: [], dirs: [] };
  let prepared = 0;
  let reused = 0;
  const tasksDir = boardPaths(targetHome).tasksDir;
  try {
    for (const attachment of plan.attachments) {
      if (!isInsideDir(attachment.targetPath, tasksDir)) {
        throw new Error(`Target attachment path escapes task directory: ${attachment.targetPath}`);
      }
      if (attachment.action === "reuse") {
        const stat = lstatSync(attachment.targetPath, { throwIfNoEntry: false });
        if (!stat?.isFile() || fingerprint(readFileSync(attachment.targetPath)) !== attachment.hash) {
          throw new Error(`Reusable target attachment changed: ${attachment.targetPath}`);
        }
        reused += 1;
        continue;
      }
      const bytes = readFileSync(attachment.sourcePath);
      if (fingerprint(bytes) !== attachment.hash) {
        throw new Error(`Source attachment changed during import: ${attachment.sourcePath}`);
      }
      const existing = lstatSync(attachment.targetPath, { throwIfNoEntry: false });
      if (existing) {
        if (!existing.isFile() || fingerprint(readFileSync(attachment.targetPath)) !== attachment.hash) {
          throw new Error(`Target attachment conflict: ${attachment.targetPath}`);
        }
        reused += 1;
        continue;
      }
      ensureDir(dirname(attachment.targetPath), created);
      writeExclusiveFile(attachment.targetPath, bytes, token, created);
      prepared += 1;
    }
    return { prepared, reused, createdFiles: [...created.files], createdDirs: [...created.dirs] };
  } catch (error) {
    cleanupCreated(created);
    throw error;
  }
}

export function cleanupAttachmentPrep(result: AttachmentPrepResult): void {
  cleanupCreated({ files: [...result.createdFiles], dirs: [...result.createdDirs] });
}
