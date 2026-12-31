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

export interface PreviewReader {
  task(id: string): unknown;
  context(terminalId: string): unknown;
}

export class TaskPreviewBusyError extends Error {}

function previewVersion(database: string) {
  function stamp(file: string) {
    const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
    return stat && { ino: stat.ino, size: stat.size, mtime: stat.mtimeNs };
  }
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

export function withTaskPreview<T>(home: string, inspect: (read: PreviewReader) => T): T {
  const { database } = boardPaths(home);
  if (!existsSync(database)) return inspect({
    task: id => readJsonFile(boardTaskFile(home, id)),
    context: terminalId => readJsonFile(contextPath(home, terminalId)),
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    let before: ReturnType<typeof previewVersion> | undefined;
    try {
      before = previewVersion(database);
      const value = inspectSnapshot(database, Boolean(before.wal?.size), inspect);
      if (isDeepStrictEqual(before, previewVersion(database))) return value;
    } catch (error) {
      // A last connection can remove the WAL, or a reset can leave a torn private copy.
      if (isRecord(error) && error.code === "ENOENT") continue;
      if (!before || isDeepStrictEqual(before, previewVersion(database))) throw error;
    }
  }
  throw new TaskPreviewBusyError("Board storage changed during launch preview. Retry the launch.");
}

function inspectSnapshot<T>(database: string, hasWal: boolean, inspect: (read: PreviewReader) => T): T {
  // immutable avoids creating sidecars but ignores outstanding WAL frames. Even
  // readOnly readers update shared read marks, so recover a live WAL in private.
  const wal = database + "-wal";
  const temp = hasWal ? mkdtempSync(join(tmpdir(), "board-preview-")) : null;
  try {
    const source = temp ? join(temp, "board.db") : pathToFileURL(database).href + "?immutable=1";
    if (temp) {
      copyFileSync(database, source, constants.COPYFILE_FICLONE);
      copyFileSync(wal, source + "-wal", constants.COPYFILE_FICLONE);
    }
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      return inspect({
        task: id => selectRecord(db, "tasks", id),
        context: terminalId => selectRecord(db, "active_task_contexts", contextKey(terminalId)),
      });
    } finally { db.close(); }
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}
