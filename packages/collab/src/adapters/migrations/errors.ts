export interface MigrationConflict {
  kind: string;
  source: string;
  id?: string;
  detail: string;
}

export class MigrationShapeError extends Error {}
