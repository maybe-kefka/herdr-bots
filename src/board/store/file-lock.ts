import { randomUUID } from "node:crypto";
import { linkSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { isPidAlive } from "./discovery.js";
import { isRecord, readJsonFile } from "./paths.js";

const LOCK_CLAIM_ATTEMPTS = 2;

interface LockOwner { pid: number; token: string }

// Publish a fully written owner in one exclusive operation. A live process may be paused indefinitely.
export function acquireFileLock(lockFile: string): (() => void) | null {
  mkdirSync(dirname(lockFile), { recursive: true, mode: 0o700 });
  const token = randomUUID();
  const temp = `${lockFile}.${token}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify({ pid: process.pid, token }), { flag: "wx", mode: 0o600 });
    for (let attempt = 0; attempt < LOCK_CLAIM_ATTEMPTS; attempt++) {
      try {
        linkSync(temp, lockFile);
        return () => {
          if (readJsonFile<LockOwner>(lockFile)?.token === token) rmSync(lockFile, { force: true });
        };
      } catch (error) {
        if (!isRecord(error) || error.code !== "EEXIST") throw error;
        const holder = readJsonFile<LockOwner>(lockFile);
        if (holder && isPidAlive(holder.pid)) return null;
        rmSync(lockFile, { force: true });
      }
    }
    return null;
  } finally {
    rmSync(temp, { force: true });
  }
}
