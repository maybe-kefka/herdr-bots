export class TaskStoreError extends Error {
  readonly statusCode: number;
  readonly code: string | undefined;
  readonly details: Record<string, unknown> | undefined;
  constructor(message: string, statusCode = 400, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "TaskStoreError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface ArtifactReferences {
  readonly tasks: number;
  readonly asks: number;
  readonly total: number;
}

export class ArtifactError extends Error {
  statusCode: number;
  readonly code: string | undefined;
  readonly details: Record<string, unknown> | undefined;
  readonly references: ArtifactReferences | undefined;
  constructor(
    message: string, statusCode = 400, code?: string,
    details?: Record<string, unknown>, references?: ArtifactReferences,
  ) {
    super(message);
    this.name = "ArtifactError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.references = references;
  }
}

export class BoardFilePreviewError extends Error {
  statusCode: number;
  limit?: number;
  constructor(message: string, statusCode: number, limit?: number) {
    super(message);
    this.name = "BoardFilePreviewError";
    this.statusCode = statusCode;
    if (limit !== undefined) this.limit = limit;
  }
}
