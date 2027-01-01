import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { createBoardItem } from "@herdr-bots/collab/asks";
import { addArtifact } from "@herdr-bots/collab/artifacts";
import { boardPaths, boardTaskFilesDir } from "@herdr-bots/collab/paths";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { withBoardDatabase } from "./board-database.ts";

export function initHome(home: string): void {
  mkdirSync(home, { recursive: true });
  migrateBoard(home);
}

export function seedBasicSource(home: string, options: { prefix?: string; attachment?: string } = {}) {
  const prefix = options.prefix ?? "src";
  initHome(home);
  const workspaceArtifact = addArtifact({ home, name: `${prefix}-doc`, target: `https://example.org/${prefix}-doc` }).artifact;
  const task = createTaskRecord({
    home, id: `task-${prefix}`, title: `Task ${prefix}`, workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
    files: ["att1-brief.txt"], artifacts: [workspaceArtifact.id],
  });
  const filesDir = boardTaskFilesDir(home, task.id);
  mkdirSync(filesDir, { recursive: true });
  writeFileSync(join(filesDir, "att1-brief.txt"), options.attachment ?? `${prefix} attachment bytes`);
  const taskArtifact = addArtifact({
    home, name: `${prefix}-task-doc`, title: `Task doc ${prefix}`, target: `https://example.org/${prefix}-task-doc`,
    assetScope: { kind: "task", taskId: task.id },
  }).artifact;
  const workspaceAsk = createBoardItem({
    home, title: `Workspace ask ${prefix}`, replyTo: "t1000", artifacts: [workspaceArtifact.id],
  });
  const taskAsk = createBoardItem({
    home, title: `Task ask ${prefix}`, taskId: task.id, replyTo: "t1000", askerRoleId: "owner-1", askedEpoch: 1,
    artifacts: [taskArtifact.id],
  });
  return { home, task, workspaceArtifact, taskArtifact, workspaceAsk, taskAsk };
}

export function put(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

export function workspaceIdAt(home: string, path: string): string {
  const db = new DatabaseSync(boardPaths(home).database, { readOnly: true });
  try {
    const row = db.prepare("SELECT id FROM workspaces WHERE canonical_path=?").get(path);
    const id = row && typeof row.id === "string" ? row.id : "";
    if (!id) throw new Error(`Missing workspace identity for ${path}`);
    return id;
  } finally { db.close(); }
}

export function withDb<T>(home: string, inspect: (db: DatabaseSync) => T, options: { foreignKeys?: boolean } = {}): T {
  // Import tests keep corrupt or legacy source databases intact for blocking assertions.
  return withBoardDatabase(home, inspect, { foreignKeys: options.foreignKeys, migrate: false });
}

export function writeFreezeLock(home: string, lock: {
  pid: number; token?: string; sourceId: string; fingerprint: string; archiveDir?: string;
}): void {
  put(join(boardPaths(home).dir, "import.lock"), {
    pid: lock.pid, token: lock.token ?? "old-import", sourceId: lock.sourceId, fingerprint: lock.fingerprint,
    startedAt: "2026-01-01T00:00:00.000Z", version: 1,
    ...(lock.archiveDir ? { archiveDir: lock.archiveDir } : {}),
  });
}

export function removeAttachment(home: string, taskId: string, name: string): void {
  rmSync(join(boardTaskFilesDir(home, taskId), name), { force: true });
}
