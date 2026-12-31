import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { boardPaths } from "@herdr-bots/collab/paths";
import { isPidAlive } from "./io.js";
import { isRecord } from "./types.js";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { legacyDeliveries } from "./legacy-deliveries.js";
import { parseArtifact, validState, type LegacyRecord, type Table } from "./records.js";
import { validItem } from "./command-response.js";

export function fingerprint(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function validPath(path: unknown): boolean {
  return typeof path === "string" && Boolean(path.trim()) && !path.includes("\0");
}

function validate(home: string, table: Table, raw: unknown, id: string): object {
  if (table === "tasks") {
    const task = validateTaskRecord(raw);
    if (task.id === id) return task;
  }
  if (table === "items" && validItem(raw) && raw.id === id) return raw;
  if (table === "artifacts" && isRecord(raw) && raw.id === id && parseArtifact(home, raw)) return raw;
  if (table === "active_task_contexts" && /^[a-f0-9]{64}$/.test(id) && validState(raw)) return raw;
  if (table === "workspaces" && isRecord(raw) && Array.isArray(raw.workspaces) && raw.workspaces.every(validPath)
    && [raw.defaultWorkspace, raw.configDefaultWorkspace].every(value => value == null || validPath(value))) return raw;
  throw new Error(`Invalid ${table} record or mismatched id: ${id}`);
}

export function scanLegacy(home: string, dryRun: boolean) {
  const { dir, database, tasksDir, itemsDir, artifactsDir, workspacesFile } = boardPaths(home);
  const report = {
    database, dryRun, counts: { tasks: 0, items: 0, artifacts: 0, workspaces: 0, active_task_contexts: 0, delivery_queue: 0 },
    imported: 0, archived: 0, backupDir: "", warnings: new Array<string>(), skipped: new Array<string>(),
  };
  const rows = new Map<string, LegacyRecord & { sources: Set<string> }>();
  const files = new Map<string, string>();
  function skip(source: string, error: unknown) {
    files.delete(source);
    if (!report.skipped.includes(source)) report.skipped.push(source);
    report.warnings.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
  }
  function add(row: LegacyRecord) {
    const key = `${row.table}:${row.id}`;
    const existing = rows.get(key);
    if (existing) {
      if (JSON.stringify(existing.data) !== JSON.stringify(row.data)) skip(row.source, `Conflicting duplicate ${key}`);
      else existing.sources.add(row.source);
      return;
    }
    rows.set(key, { ...row, sources: new Set([row.source]) });
    report.counts[row.table]++;
  }
  function read(path: string, consume: (raw: unknown, source: string) => void) {
    const source = relative(dir, path);
    try {
      if (!lstatSync(path).isFile()) throw new Error("Expected a regular file");
      const bytes = readFileSync(path);
      files.set(source, fingerprint(bytes));
      if (path.endsWith(".lock")) {
        let lock: unknown;
        try { lock = JSON.parse(bytes.toString()); } catch { /* stale empty lock */ }
        if (isRecord(lock) && typeof lock.pid === "number" && isPidAlive(lock.pid)) skip(source, "Lock owner is alive");
        return;
      }
      consume(JSON.parse(bytes.toString()), source);
    } catch (error) { skip(source, error); }
  }
  function entries(path: string) {
    if (!existsSync(path)) return [];
    try {
      if (!lstatSync(path).isDirectory()) throw new Error("Expected a directory");
      return readdirSync(path, { withFileTypes: true });
    } catch (error) { skip(relative(dir, path), error); return []; }
  }
  function scan(path: string, table: Table, taskId?: string) {
    for (const entry of entries(path)) {
      const file = join(path, entry.name);
      if (!entry.name.endsWith(".lock") && !(taskId ? entry.name === "task.json" : entry.name.endsWith(".json"))) continue;
      const id = taskId ?? basename(file, ".json");
      read(file, (raw, source) => add({ table, id, data: validate(home, table, raw, id), source }));
    }
  }
  for (const entry of entries(tasksDir)) {
    if (entry.isDirectory()) scan(join(tasksDir, entry.name), "tasks", entry.name);
  }
  scan(itemsDir, "items");
  scan(artifactsDir, "artifacts");
  scan(join(dir, "task-contexts"), "active_task_contexts");
  for (const entry of entries(dir)) {
    if (entry.name.endsWith(".lock")) read(join(dir, entry.name), () => {});
  }
  if (existsSync(workspacesFile)) read(workspacesFile, (raw, source) => {
    add({ table: "workspaces", id: "registry", data: validate(home, "workspaces", raw, "registry"), source });
  });
  const collection = join(dir, "artifacts.json");
  if (existsSync(collection)) read(collection, (raw, source) => {
    const list = isRecord(raw) && "artifacts" in raw ? raw.artifacts : raw;
    const pairs = Array.isArray(list) ? list.map(value => [undefined, value]) : isRecord(list) ? Object.entries(list) : null;
    if (!pairs) throw new Error("Expected an artifact collection");
    for (const [key, value] of pairs) {
      try {
        if (!isRecord(value) || typeof value.id !== "string" || (key !== undefined && key !== value.id)) {
          throw new Error("Invalid artifact identity");
        }
        add({ table: "artifacts", id: value.id, data: validate(home, "artifacts", value, value.id), source });
      } catch (error) { skip(source, error); }
    }
  });
  legacyDeliveries(dir, rows.values(), add, skip);
  return { report, rows, files, reportIssue: skip };
}
