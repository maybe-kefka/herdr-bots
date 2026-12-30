export type Fields = Record<string, unknown>;

export function fields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function decode(line: string) {
  try {
    const record: unknown = JSON.parse(line);
    if (!fields(record) || typeof record.type !== "string" || !fields(record.payload)) return null;
    const timestamp = typeof record.timestamp === "string" ? record.timestamp : undefined;
    return { type: record.type, payload: record.payload, timestamp };
  } catch {
    return null;
  }
}
