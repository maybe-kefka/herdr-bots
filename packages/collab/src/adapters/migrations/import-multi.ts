import {
  executeBoardImportRequest, previewBoardImportRequest, BoardImportBlockedError,
} from "./import-multi-execute.js";
import type { BoardImportReport } from "./import-multi-types.js";

export interface BoardImportRequest {
  readonly importFrom?: readonly string[];
  readonly manifest?: string;
  readonly fingerprint?: string;
}

export { BoardImportBlockedError };
export type { BoardImportReport };

export function previewBoardImport(targetHome: string, request: BoardImportRequest): BoardImportReport {
  return previewBoardImportRequest(targetHome, request);
}

export function executeBoardImport(targetHome: string, request: BoardImportRequest): BoardImportReport {
  return executeBoardImportRequest(targetHome, request);
}
