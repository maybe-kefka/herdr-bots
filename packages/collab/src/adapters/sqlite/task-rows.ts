import type { DatabaseSync } from "node:sqlite";
import { isStoredTaskAttachmentName, inferTaskAttachmentMime } from "@herdr-bots/protocol/task-attachments";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";

interface TaskFileInput {
  storageName: string;
  kind: "upload" | "reference";
  eventId: string | null;
  displayName: string;
  mime: string | null;
  position: number;
}

export function taskDataForStorage(task: TaskRecord): string {
  const { files: _files, artifacts: _artifacts, revision: _revision, ...rest } = task;
  return JSON.stringify(rest);
}

export function taskArtifactsFor(task: TaskRecord): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of task.artifacts) {
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

export function taskFilesFor(task: TaskRecord): TaskFileInput[] {
  const rows: TaskFileInput[] = [];
  const seen = new Set<string>();
  let position = 0;
  for (const entry of task.files) {
    if (seen.has(entry)) continue;
    seen.add(entry);
    const upload = isStoredTaskAttachmentName(entry);
    rows.push({
      storageName: entry,
      kind: upload ? "upload" : "reference",
      eventId: null,
      displayName: entry,
      mime: upload ? inferTaskAttachmentMime(entry) : null,
      position: position++,
    });
  }
  for (const event of task.timeline) {
    if (event.kind !== "message" || !event.attachments) continue;
    for (const attachment of event.attachments) {
      if (seen.has(attachment.storageName)) continue;
      seen.add(attachment.storageName);
      rows.push({
        storageName: attachment.storageName,
        kind: "upload",
        eventId: event.id,
        displayName: attachment.name,
        mime: inferTaskAttachmentMime(attachment.storageName),
        position: position++,
      });
    }
  }
  return rows;
}

function parseData(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string") throw new Error("Invalid Board record");
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid Board task record");
  return parsed as Record<string, unknown>;
}

export function selectTaskRaw(db: DatabaseSync, id: string): unknown | null {
  const row = db.prepare("SELECT data, revision FROM tasks WHERE id=?").get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const data = parseData(row.data);
  const files = db.prepare("SELECT storage_name AS storageName FROM task_files WHERE task_id=? AND event_id IS NULL ORDER BY position, storage_name")
    .all(id).map(entry => String((entry as Record<string, unknown>).storageName));
  const artifacts = db.prepare("SELECT artifact_id AS artifactId FROM task_artifacts WHERE task_id=? ORDER BY rowid")
    .all(id).map(entry => String((entry as Record<string, unknown>).artifactId));
  return { ...data, revision: Number(row.revision), files, artifacts };
}

export function listTaskRaw(db: DatabaseSync): unknown[] {
  return db.prepare("SELECT id FROM tasks ORDER BY rowid").all()
    .map(row => selectTaskRaw(db, String((row as Record<string, unknown>).id)))
    .filter((value): value is unknown => value !== null);
}
