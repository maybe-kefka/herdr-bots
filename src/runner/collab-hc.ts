export * from "./collab-terminal.js";

export function isInfrastructureTerminal(detail: { kind?: string | null; labels?: Record<string, string> }): boolean {
  const kind = detail.kind ?? detail.labels?.kind ?? null;
  return kind === "board" || kind === "board-link";
}
