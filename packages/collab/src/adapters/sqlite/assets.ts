import type { BoardItem } from "@herdr-bots/protocol/types";
import type { BoardArtifact } from "../../model/records.js";
import { parseArtifact, validItem } from "../codecs.js";
import { boardItemFile } from "../paths.js";
import { boardTransaction, withDatabase } from "./connection.js";
import { readRecord, records, writeRecord } from "./records.js";

export { isCommandItem } from "../codecs.js";

export function listStoredItems(home: string): BoardItem[] {
  return records(home, "items").filter(validItem);
}

export function readStoredItem(home: string, id: string): BoardItem | null {
  const item = readRecord(home, "items", id);
  return validItem(item) && item.id === id ? item : null;
}

export function storeItem(home: string, item: BoardItem): void {
  boardItemFile(home, item.id);
  writeRecord(home, "items", item.id, item);
}

export function commitAnswer(home: string, id: string, answer: (item: BoardItem) => BoardItem): BoardItem {
  return boardTransaction(home, () => {
    boardItemFile(home, id);
    const item = readStoredItem(home, id);
    if (!item) throw new Error(`Board item not found: ${id}`);
    const next = answer(item);
    if (next.id !== id) throw new Error("Board item id changed during commit");
    storeItem(home, next);
    return next;
  });
}

export function readStoredArtifact(home: string, id: string): BoardArtifact | null {
  const artifact = parseArtifact(home, readRecord(home, "artifacts", id));
  return artifact?.id === id ? artifact : null;
}

export function listStoredArtifacts(home: string): BoardArtifact[] {
  const result: BoardArtifact[] = [];
  for (const raw of records(home, "artifacts")) {
    const artifact = parseArtifact(home, raw);
    if (artifact) result.push(artifact);
  }
  return result;
}

export function commitArtifact(home: string, name: string | null, change: (existing: BoardArtifact | null) => BoardArtifact) {
  return boardTransaction(home, () => {
    const existing = name ? readStoredArtifact(home, name) : null;
    const artifact = change(existing);
    writeRecord(home, "artifacts", artifact.id, artifact);
    return { artifact, created: !existing, updated: Boolean(existing) };
  });
}

export function deleteArtifact(home: string, resolveArtifact: () => BoardArtifact): BoardArtifact {
  return boardTransaction(home, () => {
    const artifact = resolveArtifact();
    withDatabase(home, db => db.prepare("DELETE FROM artifacts WHERE id=?").run(artifact.id));
    return artifact;
  });
}
