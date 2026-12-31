import { isRecord } from "@herdr-bots/protocol";

// Older services predate capability negotiation and always serve the Web UI.
export function boardWebEnabled(payload: unknown): boolean {
  return !isRecord(payload) || !Array.isArray(payload.capabilities) || payload.capabilities.includes("web");
}
