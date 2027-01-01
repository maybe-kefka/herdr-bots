import { isRecord } from "@herdr-bots/protocol";
import {
  BOARD_CAPABILITY_SCOPED_ASSETS, BOARD_PROTOCOL_MAJOR,
} from "@herdr-bots/protocol/asset-scope";

// Older services predate capability negotiation and always serve the Web UI.
export function boardWebEnabled(payload: unknown): boolean {
  return !isRecord(payload) || !Array.isArray(payload.capabilities) || payload.capabilities.includes("web");
}

export function boardProtocolCompatible(payload: unknown): boolean {
  if (!isRecord(payload) || payload.protocolMajor !== BOARD_PROTOCOL_MAJOR) return false;
  return Array.isArray(payload.capabilities) && payload.capabilities.includes(BOARD_CAPABILITY_SCOPED_ASSETS);
}

export function boardProtocolError(payload: unknown): string {
  const version = isRecord(payload) && payload.protocolMajor !== undefined
    ? String(payload.protocolMajor)
    : "missing";
  const capabilities = isRecord(payload) && Array.isArray(payload.capabilities)
    ? payload.capabilities.map(value => String(value)).join(", ") || "(none)"
    : "(none)";
  return `Incompatible Board server: protocolMajor=${version}, capabilities=[${capabilities}]. ` +
    `This client requires protocolMajor=${BOARD_PROTOCOL_MAJOR} with capability "${BOARD_CAPABILITY_SCOPED_ASSETS}". ` +
    "Upgrade the Board and restart it (board stop, then board).";
}

export function assertBoardProtocol(payload: unknown): void {
  if (boardProtocolCompatible(payload)) return;
  throw new Error(boardProtocolError(payload));
}
