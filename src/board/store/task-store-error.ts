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
