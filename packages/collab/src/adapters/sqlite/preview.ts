import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { boardPaths, boardTaskFile, contextKey, contextPath } from "../paths.js";
import { readJsonFile } from "../io.js";
import { selectRecord } from "./records.js";
import { selectTaskRaw } from "./task-rows.js";
import { withStableSnapshotFile } from "./snapshot.js";

export { TaskPreviewBusyError, withStableSnapshotFile } from "./snapshot.js";

export interface PreviewReader {
  task(id: string): unknown;
  context(terminalId: string): unknown;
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
