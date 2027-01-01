import {
  BOARD_CAPABILITY_SCOPED_ASSETS, BOARD_PROTOCOL_MAJOR,
} from "@herdr-bots/protocol/asset-scope";
import { readBoardHandshake } from "./events.js";

export function boardProtocolCompatible(payload: unknown): boolean {
  const handshake = readBoardHandshake(payload);
  return handshake.protocolMajor === BOARD_PROTOCOL_MAJOR
    && Array.isArray(handshake.capabilities)
    && handshake.capabilities.includes(BOARD_CAPABILITY_SCOPED_ASSETS);
}

// Older services predate capability negotiation and are treated as serving the Web UI.
export function boardWebEnabled(payload: unknown): boolean {
  const handshake = readBoardHandshake(payload);
  return !Array.isArray(handshake.capabilities) || handshake.capabilities.includes("web");
}

export function boardProtocolIssue(payload: unknown): string | null {
  const handshake = readBoardHandshake(payload);
  const version = handshake.protocolMajor !== undefined ? String(handshake.protocolMajor) : "missing";
  const capabilities = Array.isArray(handshake.capabilities)
    ? handshake.capabilities.map(value => String(value)).join(", ") || "(none)"
    : "(none)";
  if (!boardProtocolCompatible(payload)) {
    return `当前 Board 服务端协议不兼容：protocolMajor=${version}，capabilities=[${capabilities}]。` +
      `Web UI 需要 protocolMajor=${BOARD_PROTOCOL_MAJOR} 且具备 "${BOARD_CAPABILITY_SCOPED_ASSETS}" 能力。` +
      "请升级 Board 并重启（先执行 board stop，再重新启动 board）。";
  }
  if (!boardWebEnabled(payload)) {
    return `当前 Board 服务端未启用 Web 能力：protocolMajor=${version}，capabilities=[${capabilities}]。` +
      "请在启用 Web UI 的模式下升级并重启 Board（先执行 board stop，再重新启动 board）。";
  }
  return null;
}

export function boardHealthIssue(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return `无法读取 Board 健康检查（/api/health）：${detail}。请确认 Board 正在运行且版本兼容；` +
    "如需升级请先执行 board stop，再重新启动 board。";
}
