// hc RPC 错误类型与描述辅助。
export function errorFromUnknown(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

export function describeRpcError(error: unknown): string {
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const data = record.data && typeof record.data === "object" ? record.data as Record<string, unknown> : null;
    const kind = data && typeof data.kind === "string" ? data.kind : null;
    const message = typeof record.message === "string" ? record.message : null;
    if (kind && message && kind !== message) return `${kind}: ${message}`;
    return kind ?? message ?? JSON.stringify(error);
  }
  return String(error);
}

export function positiveDimension(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

export class HcRpcError extends Error {
  readonly code: number | null;
  readonly kind: string | null;
  readonly data: unknown;

  constructor(message: string, options: { code?: number | null; kind?: string | null; data?: unknown } = {}) {
    super(message);
    this.name = "HcRpcError";
    this.code = options.code ?? null;
    this.kind = options.kind ?? null;
    this.data = options.data ?? null;
  }
}

export class HcUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HcUnsupportedError";
  }
}

export class HcRequestError extends Error {
  readonly delivery: "unsent" | "unknown";

  constructor(message: string, delivery: "unsent" | "unknown") {
    super(message);
    this.name = "HcRequestError";
    this.delivery = delivery;
  }
}
