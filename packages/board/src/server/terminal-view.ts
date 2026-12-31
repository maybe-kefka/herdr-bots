import { isInsideDir } from "@herdr-bots/collab/paths";
import type { BoardTerminalGroup, BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import { isRecord } from "../store/index.js";

export function parseDimension(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : null;
}

export function parseBoundedQueryInt(raw: string | null, min: number, max: number, name: string): number | null {
  if (raw === null || raw.trim() === "") return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw Object.assign(new Error(`Invalid ${name}`), { statusCode: 400 });
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw Object.assign(new Error(`Invalid ${name}`), { statusCode: 400 });
  }
  return value;
}

export function terminalDimensions(raw: Record<string, unknown>, detail: Record<string, unknown> | null): { cols: number | null; rows: number | null } {
  return {
    cols: parseDimension(detail?.cols) ?? parseDimension(raw.cols),
    rows: parseDimension(detail?.rows) ?? parseDimension(raw.rows),
  };
}

export function normalizedStatus(raw: Record<string, unknown>, detail: Record<string, unknown> | null): string | null {
  if (typeof raw.status === "string") return raw.status;
  if (isRecord(raw.status) && typeof raw.status.state === "string") return raw.status.state;
  if (detail && isRecord(detail.status) && typeof detail.status.state === "string") return detail.status.state;
  if (detail && typeof detail.status === "string") return detail.status;
  return null;
}

export function classifyTerminal(
  terminal: Pick<BoardTerminalView, "address" | "name" | "state" | "status" | "labels" | "exitCode">,
  openTargets: Set<string>,
): BoardTerminalGroup {
  const status = terminal.status?.toLowerCase() ?? "";
  const blocked = status === "blocked" || status === "error";
  const deliveryBlocked = terminal.labels.delivery === "blocked";
  const linked = openTargets.has(terminal.address) || (terminal.name !== null && openTargets.has(terminal.name));
  if (linked || blocked || deliveryBlocked) return "needs_attention";
  if (terminal.state !== "live" || terminal.exitCode !== null) return "finished";
  if (status === "working") return "working";
  return "idle";
}

export function buildTerminalView(
  raw: Record<string, unknown>,
  detail: Record<string, unknown> | null,
  openTargets: Set<string>,
  hostHome: string,
  workspaceRoots: string[] = [hostHome],
): BoardTerminalView {
  const rawLabels = isRecord(raw.labels) ? raw.labels : {};
  const detailLabels = detail && isRecord(detail.labels) ? detail.labels : {};
  const labels: Record<string, string> = {};
  for (const [key, value] of [...Object.entries(rawLabels), ...Object.entries(detailLabels)]) {
    labels[key] = String(value);
  }
  const address = String(raw.address ?? "");
  const cwd = typeof raw.cwd === "string" ? raw.cwd : null;
  const foregroundName = isRecord(raw.foreground) && typeof raw.foreground.name === "string" ? raw.foreground.name : null;
  let workspace: string | null = null;
  if (cwd) {
    for (const root of workspaceRoots) {
      if (!root || !isInsideDir(cwd, root)) continue;
      if (!workspace || root.length > workspace.length) workspace = root;
    }
  }
  const dimensions = terminalDimensions(raw, detail);
  const base = {
    address,
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    agent: typeof raw.agent === "string" ? raw.agent : foregroundName,
    cwd,
    state: String(raw.state ?? "unknown"),
    status: normalizedStatus(raw, detail),
    turn: typeof raw.turn === "number" ? raw.turn : null,
    where: typeof raw.where === "string" ? raw.where : (typeof labels.where === "string" ? labels.where : null),
    parent: typeof raw.parent === "string" ? raw.parent : null,
    exitCode: typeof raw.exit_code === "number" ? raw.exit_code : (typeof raw.exitCode === "number" ? raw.exitCode : null),
    cols: dimensions.cols,
    rows: dimensions.rows,
    labels,
    workspaceMatch: workspace !== null,
    workspace,
    kind: labels.kind ?? null,
    group: "idle" as BoardTerminalGroup,
  };
  base.group = classifyTerminal(base, openTargets);
  return base;
}
