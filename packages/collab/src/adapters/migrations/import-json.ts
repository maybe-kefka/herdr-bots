import { fingerprint } from "../fingerprint.js";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { boardPaths } from "../paths.js";
import { isPidAlive } from "../io.js";
import { isRecord } from "@herdr-bots/protocol/types";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { legacyDeliveries } from "./import-deliveries.js";
import { normalizeBoardItem, parseArtifact, validState } from "../codecs.js";
import type { LegacyTable } from "../sqlite/schema.js";
import type { LegacyRecord, LegacyWorkspacesRegistry } from "./records.js";

interface ScanConflict {
  kind: string;
  source: string;
  id?: string;
  detail: string;
}

function validPath(path: unknown): boolean {
  return typeof path === "string" && Boolean(path.trim()) && !path.includes("\0");
}

function workspacesData(raw: Record<string, unknown>): LegacyWorkspacesRegistry | null {
  const { workspaces, defaultWorkspace, configDefaultWorkspace } = raw;
  if (!Array.isArray(workspaces) || !workspaces.every(validPath)) return null;
  if (![defaultWorkspace, configDefaultWorkspace].every(value => value == null || validPath(value))) return null;
  const paths: string[] = [];
  for (const path of workspaces) if (typeof path === "string") paths.push(path);
  return {
    workspaces: paths,
    ...(typeof defaultWorkspace === "string" ? { defaultWorkspace } : {}),
    ...(typeof configDefaultWorkspace === "string" ? { configDefaultWorkspace } : {}),
  };
}

function legacyRecord(home: string, table: LegacyTable, raw: unknown, id: string, source: string): LegacyRecord {
  if (table === "tasks") {
    const task = validateTaskRecord(raw);
    if (task.id === id) return { table, id, source, data: task };
  }
  if (table === "items") {
    const item = normalizeBoardItem(raw, home);
    if (item && item.id === id) return { table, id, source, data: item };
  }
  if (table === "artifacts") {
    const artifact = parseArtifact(home, raw);
    if (artifact && artifact.id === id) return { table, id, source, data: artifact };
  }
  if (table === "active_task_contexts" && /^[a-f0-9]{64}$/.test(id) && validState(raw)) {
    return { table, id, source, data: raw };
  }
  if (table === "workspaces" && isRecord(raw)) {
    const data = workspacesData(raw);
    if (data) return { table, id, source, data };
  }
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
  const conflicts: ScanConflict[] = [];
  function skip(source: string, error: unknown) {
    files.delete(source);
    if (!report.skipped.includes(source)) report.skipped.push(source);
    report.warnings.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
  }
  function add(row: LegacyRecord) {
    const key = `${row.table}:${row.id}`;
    const existing = rows.get(key);
    if (existing) {
      if (JSON.stringify(existing.data) !== JSON.stringify(row.data)) {
        conflicts.push({ kind: "duplicate_id", source: row.source, id: row.id, detail: `Conflicting duplicate ${key}` });
        skip(row.source, `Conflicting duplicate ${key}`);
      } else existing.sources.add(row.source);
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
  function scan(path: string, table: LegacyTable, taskId?: string) {
    for (const entry of entries(path)) {
      const file = join(path, entry.name);
      if (entry.name.endsWith(".owner.lock")) continue;
      if (!entry.name.endsWith(".lock") && !(taskId ? entry.name === "task.json" : entry.name.endsWith(".json"))) continue;
      const id = taskId ?? basename(file, ".json");
      read(file, (raw, source) => add(legacyRecord(home, table, raw, id, source)));
    }
  }
  for (const entry of entries(tasksDir)) {
    if (entry.isDirectory()) scan(join(tasksDir, entry.name), "tasks", entry.name);
  }
  scan(itemsDir, "items");
  scan(artifactsDir, "artifacts");
  scan(join(dir, "task-contexts"), "active_task_contexts");
  for (const entry of entries(dir)) {
    if (entry.name === "start.lock") continue;
    if (entry.name.endsWith(".lock")) read(join(dir, entry.name), () => {});
  }
  if (existsSync(workspacesFile)) read(workspacesFile, (raw, source) => {
    add(legacyRecord(home, "workspaces", raw, "registry", source));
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
        add(legacyRecord(home, "artifacts", value, value.id, source));
      } catch (error) { skip(source, error); }
    }
  });
  legacyDeliveries(dir, rows.values(), add, skip);
  return { report, rows, files, reportIssue: skip, conflicts };
}
