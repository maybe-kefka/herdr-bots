import { closeSync, constants, copyFileSync, existsSync, mkdtempSync, openSync, readSync, rmSync, statSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isRecord } from "@herdr-bots/protocol/types";
import { boardPaths, boardTaskFile, contextKey, contextPath } from "../paths.js";
import { readJsonFile } from "../io.js";
import { selectRecord } from "./records.js";
import { selectTaskRaw } from "./task-rows.js";

export interface PreviewReader {
  task(id: string): unknown;
  context(terminalId: string): unknown;
}

export class TaskPreviewBusyError extends Error {}

function stamp(file: string) {
  const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
  return stat && { ino: stat.ino, size: stat.size, mtime: stat.mtimeNs };
}

function databaseStamp(database: string) {
  const main = stamp(database);
  const wal = stamp(database + "-wal");
  if (!wal?.size) return { main, wal };
  // RESTART can reuse the same file and length. The 32-byte WAL header includes both reset salts.
  const header = Buffer.alloc(32);
  const fd = openSync(database + "-wal", "r");
  try { readSync(fd, header); }
  finally { closeSync(fd); }
  return { main, wal, header };
}

// Copy the main database and any WAL into a private directory so the copy can be
// opened without touching the source directory or missing outstanding WAL frames.
function copyDatabaseSnapshot(database: string, tempDir: string): string {
  const source = join(tempDir, "board.db");
  copyFileSync(database, source, constants.COPYFILE_FICLONE);
  const wal = database + "-wal";
  if (existsSync(wal) && (stamp(wal)?.size ?? 0) > 0) {
    copyFileSync(wal, source + "-wal", constants.COPYFILE_FICLONE);
  }
  return source;
}

export function withStableSnapshotFile<T>(
  database: string, writableCopy: boolean, inspect: (source: string, readonly: boolean) => T,
): T {
  for (let attempt = 0; attempt < 3; attempt++) {
    let before: ReturnType<typeof databaseStamp> | undefined;
    try {
      before = databaseStamp(database);
      const value = inspectSnapshot(database, Boolean(before.wal?.size), writableCopy, inspect);
      if (isDeepStrictEqual(before, databaseStamp(database))) return value;
    } catch (error) {
      // A last connection can remove the WAL, or a reset can leave a torn private copy.
      if (isRecord(error) && error.code === "ENOENT") continue;
      if (!before || isDeepStrictEqual(before, databaseStamp(database))) throw error;
    }
  }
  throw new TaskPreviewBusyError("Board storage changed during launch preview. Retry the launch.");
}

function inspectSnapshot<T>(
  database: string, hasWal: boolean, writableCopy: boolean, inspect: (source: string, readonly: boolean) => T,
): T {
  // immutable avoids creating sidecars but ignores outstanding WAL frames. Even
  // readOnly readers update shared read marks, so recover a live WAL in private.
  const temp = hasWal || writableCopy ? mkdtempSync(join(tmpdir(), "board-preview-")) : null;
  try {
    const readonly = !temp;
    const source = temp ? copyDatabaseSnapshot(database, temp) : pathToFileURL(database).href + "?immutable=1";
    return inspect(source, readonly);
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

export function withTaskPreview<T>(home: string, inspect: (read: PreviewReader) => T): T {
  const { database } = boardPaths(home);
  if (!existsSync(database)) return inspect({
    task: id => readJsonFile(boardTaskFile(home, id)),
    context: terminalId => readJsonFile(contextPath(home, terminalId)),
  });
  return withStableSnapshotFile(database, false, source => {
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      return inspect({
        task: id => selectTaskRaw(db, id),
        context: terminalId => selectRecord(db, "active_task_contexts", contextKey(terminalId)),
      });
    } finally { db.close(); }
  });
}
