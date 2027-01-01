import { chmodSync, closeSync, constants, copyFileSync, existsSync, mkdtempSync, openSync, readSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

export class TaskPreviewBusyError extends Error {}

function stamp(file: string) {
  const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
  return stat && { ino: stat.ino, size: stat.size, mtime: stat.mtimeNs };
}

function databaseStamp(database: string, walPath: string | null) {
  const main = stamp(database);
  const wal = walPath ? stamp(walPath) : undefined;
  if (!wal?.size || !walPath) return { main, wal };
  // RESTART can reuse the same file and length. The 32-byte WAL header includes both reset salts.
  const header = Buffer.alloc(32);
  const fd = openSync(walPath, "r");
  try { readSync(fd, header); }
  finally { closeSync(fd); }
  return { main, wal, header };
}

function privateMode(path: string, mode: number): void {
  if (process.platform === "win32") return;
  try { chmodSync(path, mode); } catch { /* best effort */ }
}

// Copy the main database and any WAL into a private directory so the copy can be
// opened without touching the source directory or missing outstanding WAL frames.
function copyDatabaseSnapshot(files: SnapshotFiles, walPath: string | null, tempDir: string): string {
  const source = join(tempDir, "board.db");
  copyFileSync(files.database, source, constants.COPYFILE_FICLONE);
  privateMode(source, 0o600);
  if (walPath && existsSync(walPath) && (stamp(walPath)?.size ?? 0) > 0) {
    copyFileSync(walPath, source + "-wal", constants.COPYFILE_FICLONE);
    privateMode(source + "-wal", 0o600);
  }
  return source;
}

interface SnapshotFiles {
  readonly database: string;
  /** WAL path; omit to use the adjacent default, pass null when no WAL applies. */
  readonly wal?: string | null;
}

function inspectSnapshot<T>(
  files: SnapshotFiles, walPath: string | null, hasWal: boolean, writableCopy: boolean,
  inspect: (source: string, readonly: boolean) => T,
): T {
  // immutable avoids creating sidecars but ignores outstanding WAL frames. Even
  // readOnly readers update shared read marks, so recover a live WAL in private.
  const temp = hasWal || writableCopy ? mkdtempSync(join(tmpdir(), "board-preview-")) : null;
  try {
    if (temp) privateMode(temp, 0o700);
    const readonly = !temp;
    const source = temp
      ? copyDatabaseSnapshot(files, walPath, temp)
      : pathToFileURL(files.database).href + "?immutable=1";
    return inspect(source, readonly);
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

export function withSnapshotFiles<T>(
  files: SnapshotFiles, writableCopy: boolean, inspect: (source: string, readonly: boolean) => T,
): T {
  const walPath = files.wal === undefined ? `${files.database}-wal` : files.wal;
  for (let attempt = 0; attempt < 3; attempt++) {
    let before: ReturnType<typeof databaseStamp> | undefined;
    try {
      before = databaseStamp(files.database, walPath);
      const value = inspectSnapshot(files, walPath, Boolean(before.wal?.size), writableCopy, inspect);
      if (isDeepStrictEqual(before, databaseStamp(files.database, walPath))) return value;
    } catch (error) {
      // A last connection can remove the WAL, or a reset can leave a torn private copy.
      if (error instanceof Error && "code" in error && error.code === "ENOENT") continue;
      if (!before || isDeepStrictEqual(before, databaseStamp(files.database, walPath))) throw error;
    }
  }
  throw new TaskPreviewBusyError("Board storage changed during read or launch preview. Retry.");
}

export function withStableSnapshotFile<T>(
  database: string, writableCopy: boolean, inspect: (source: string, readonly: boolean) => T,
): T {
  return withSnapshotFiles({ database }, writableCopy, inspect);
}
