export type SseReason = "reset" | "update";

export function parseSseReason(value: unknown): SseReason {
  return value === "reset" ? "reset" : "update";
}

export function isResetSseFrame(value: unknown): boolean {
  return parseSseReason(value) === "reset";
}

export function parseSseData<T>(event: Event): T | null {
  try {
    return JSON.parse((event as MessageEvent).data) as T;
  } catch {
    return null;
  }
}
