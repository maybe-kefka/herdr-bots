export type TerminalGroup = "working" | "needs_attention" | "idle" | "finished";

export interface TerminalView {
  address: string;
  name: string | null;
  agent: string | null;
  cwd: string | null;
  state: string;
  status: string | null;
  turn: number | null;
  where: string | null;
  parent: string | null;
  exitCode: number | null;
  cols?: number | null;
  rows?: number | null;
  labels: Record<string, string>;
  group: TerminalGroup;
  workspaceMatch: boolean;
  workspace: string | null;
  kind: string | null;
}

export const GROUP_LABELS: Record<TerminalGroup, string> = {
  working: "Working",
  needs_attention: "Needs Attention",
  idle: "Idle",
  finished: "Finished",
};

export const TERMINAL_GROUPS: Array<{ key: TerminalGroup; label: string; zh: string }> = [
  { key: "working", label: "Working", zh: "运行中" },
  { key: "needs_attention", label: "Needs Attention", zh: "需关注" },
  { key: "idle", label: "Idle", zh: "空闲" },
  { key: "finished", label: "Finished", zh: "已结束" },
];

export function terminalBadgeClass(group: TerminalGroup): string {
  if (group === "needs_attention") return "warn";
  if (group === "finished") return "neutral";
  if (group === "idle") return "neutral";
  return "neutral";
}
