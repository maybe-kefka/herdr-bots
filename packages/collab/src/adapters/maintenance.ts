export { keepBoardWalOpen } from "./sqlite/connection.js";
export { migrateBoard, type MigrationReport, type MigrationOrphan } from "./migrations/migrate.js";
export { v1Schema, v2Step } from "./migrations/legacy-schema.js";
export {
  previewBoardImport, executeBoardImport, BoardImportBlockedError,
  type BoardImportRequest, type BoardImportReport,
} from "./migrations/import-multi.js";
export {
  readBoardImportManifest, type BoardImportManifest,
} from "./migrations/import-multi-manifest.js";
export type {
  BoardImportConflict, BoardImportSourceReport, BoardImportScopeCounts, BoardImportImpactRow,
} from "./migrations/import-multi-types.js";
