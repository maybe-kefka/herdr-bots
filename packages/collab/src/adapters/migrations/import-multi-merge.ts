import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { boardPaths } from "../paths.js";
import type { BoardImportConflict } from "./import-multi-types.js";
import { ARCHIVE_FILE_NAMES, addConflict, conflict } from "./import-multi-util.js";

export interface SourceFilePaths {
  readonly database: string | null;
  readonly wal: string | null;
}

interface MergedSourceFiles {
  readonly files: SourceFilePaths;
  readonly conflicts: BoardImportConflict[];
  readonly usedArchive: boolean;
}

function sameFileBytes(a: string, b: string): boolean {
  try {
    return lstatSync(a).isFile() && lstatSync(b).isFile() && readFileSync(a).equals(readFileSync(b));
  } catch { return false; }
}

// A crashed archive can leave board.db and its WAL split between the live source
// directory and the archive directory. Resolve each logical file independently so
// the fingerprint stays identical to the pre-archive marker and receipts.
export function resolveMergedSourceFiles(
  sourceId: string, home: string, archiveDir: string | null,
): MergedSourceFiles {
  const liveDir = boardPaths(home).dir;
  const conflicts: BoardImportConflict[] = [];
  const chosen = new Map<string, string>();
  let usedArchive = false;
  for (const name of ARCHIVE_FILE_NAMES) {
    const livePath = join(liveDir, name);
    const archivePath = archiveDir ? join(archiveDir, name) : null;
    const liveExists = existsSync(livePath);
    const archivedExists = archivePath !== null && existsSync(archivePath);
    if (liveExists && archivePath && archivedExists) {
      if (!sameFileBytes(livePath, archivePath)) {
        addConflict(conflicts, conflict(sourceId, "archive_conflict",
          `Live and archived ${name} differ for source ${home}`));
        chosen.set(name, livePath);
        continue;
      }
      chosen.set(name, livePath);
      continue;
    }
    if (liveExists) { chosen.set(name, livePath); continue; }
    if (archivePath && archivedExists) { chosen.set(name, archivePath); usedArchive = true; }
  }
  return {
    files: { database: chosen.get("board.db") ?? null, wal: chosen.get("board.db-wal") ?? null },
    conflicts, usedArchive,
  };
}
