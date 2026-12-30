import { randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { isRecordValue as isRecord } from "./client-parse.js";

function readOwner(file: string): LockOwner | null {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return !isRecord(error) || error.code !== "ESRCH"; }
}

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
          if (readOwner(lockFile)?.token === token) rmSync(lockFile, { force: true });
        };
      } catch (error) {
        if (!isRecord(error) || error.code !== "EEXIST") throw error;
        const holder = readOwner(lockFile);
        if (!holder) continue; // The previous owner released between link and read.
        if (isPidAlive(holder.pid)) return null;
        // Serialize reclamation separately so two observers of a dead owner cannot unlink its successor.
        const releaseReclaim = acquireFileLock(`${lockFile}.reclaim`);
        if (!releaseReclaim) return null;
        try {
          const current = readOwner(lockFile);
          if (current && current.pid === holder.pid && current.token === holder.token) {
            rmSync(lockFile, { force: true });
          }
        } finally {
          releaseReclaim();
        }
      }
    }
    return null;
  } finally {
    rmSync(temp, { force: true });
  }
}
