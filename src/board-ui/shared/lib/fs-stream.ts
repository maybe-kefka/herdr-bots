import type { BoardFsEvent } from "../../../board/shared/fs-tree.js";

// 单一 SSE 连接到文件视图/清单订阅者的轻量事件总线；仅保存当前租约快照，不持久化任何文件内容。
export interface FsConnectionSnapshot {
  readonly clientId: string;
  readonly fsSeq: number;
}

export type FsStreamUpdate =
  | { readonly type: "connection"; readonly clientId: string; readonly fsSeq: number }
  | { readonly type: "disconnect" }
  | { readonly type: "event"; readonly event: BoardFsEvent };

let connection: FsConnectionSnapshot | null = null;
const listeners = new Set<(update: FsStreamUpdate) => void>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isBoardFsEvent(value: unknown): value is BoardFsEvent {
  if (!isRecord(value)) return false;
  const { kind, seq, home, catalogChanged, changedAt } = value;
  if (kind !== "dirs" && kind !== "overflow") return false;
  if (typeof seq !== "number" || !Number.isFinite(seq) || seq < 0) return false;
  if (typeof home !== "string" || !home) return false;
  if (typeof catalogChanged !== "boolean") return false;
  if (typeof changedAt !== "string" || !changedAt) return false;
  if (kind === "dirs") {
    return Array.isArray(value.dirs) && value.dirs.every(entry => typeof entry === "string");
  }
  return true;
}

function emit(update: FsStreamUpdate): void {
  for (const listener of [...listeners]) {
    try {
      listener(update);
    } catch {
      // 单个订阅者失败不影响其他视图。
    }
  }
}

export function currentFsConnection(): FsConnectionSnapshot | null {
  return connection;
}

export function publishFsConnection(clientId: string, fsSeq: number): void {
  if (!clientId) return;
  const safeSeq = Number.isFinite(fsSeq) && fsSeq >= 0 ? fsSeq : 0;
  connection = { clientId, fsSeq: safeSeq };
  emit({ type: "connection", clientId, fsSeq: safeSeq });
}

export function publishFsDisconnect(): void {
  if (!connection) return;
  connection = null;
  emit({ type: "disconnect" });
}

export function publishFsEvent(event: BoardFsEvent): void {
  if (!isBoardFsEvent(event)) return;
  emit({ type: "event", event });
}

export function subscribeFsStream(listener: (update: FsStreamUpdate) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function resetFsStream(): void {
  connection = null;
  listeners.clear();
}
