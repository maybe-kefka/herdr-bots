// 看板终端视图的纯共享类型。

export type BoardTerminalGroup = "working" | "needs_attention" | "idle" | "finished";

export interface BoardTerminalView {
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
  cols: number | null;
  rows: number | null;
  labels: Record<string, string>;
  group: BoardTerminalGroup;
  workspaceMatch: boolean;
  workspace: string | null;
  kind: string | null;
}

export interface BoardTerminalSnapshot {
  available: boolean;
  terminals: BoardTerminalView[];
  hostHome: string;
  events: boolean;
  updatedAt: string;
}
