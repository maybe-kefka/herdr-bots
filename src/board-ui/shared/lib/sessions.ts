import { baseName } from "./path.js";
import type { BoardSession } from "./lifecycle.js";

export type SessionTerminalStatus = "local" | "live" | "exited" | "missing";

export interface SessionTerminalLike {
  address: string;
  name: string | null;
  state: string;
  group: string;
  workspace: string | null;
  workspaceMatch: boolean;
}

export interface SessionDisplay {
  bot: string;
  workspace: string;
  terminal: string | null;
  status: SessionTerminalStatus;
  statusLabel: string;
  jumpable: boolean;
}

export function sessionBotLabel(session: Pick<BoardSession, "bot">): string {
  const bot = session.bot?.trim();
  return bot || "默认 Bot";
}

export function findSessionTerminal(hcTerminal: string, terminals: SessionTerminalLike[]): SessionTerminalLike | null {
  return terminals.find(terminal => terminal.address === hcTerminal || terminal.name === hcTerminal) ?? null;
}

export function describeSession(session: BoardSession, terminals: SessionTerminalLike[]): SessionDisplay {
  const bot = sessionBotLabel(session);
  const workspace = baseName(session.home);
  if (!session.hcTerminal) {
    return { bot, workspace, terminal: null, status: "local", statusLabel: "本机进程", jumpable: false };
  }
  const terminal = findSessionTerminal(session.hcTerminal, terminals);
  if (!terminal) {
    return { bot, workspace, terminal: session.hcTerminal, status: "missing", statusLabel: "未找到", jumpable: true };
  }
  if (canOpenSessionDrawer(terminal)) {
    return { bot, workspace, terminal: session.hcTerminal, status: "live", statusLabel: "在线", jumpable: true };
  }
  return { bot, workspace, terminal: session.hcTerminal, status: "exited", statusLabel: "已退出", jumpable: true };
}

export function canOpenSessionDrawer(terminal: Pick<SessionTerminalLike, "state" | "group">): boolean {
  return terminal.state === "live" && terminal.group !== "finished";
}

export interface SessionJumpState {
  selectedWorkspace: string;
  scopeAll: boolean;
  finishedExpanded: boolean;
}

export interface SessionJumpTarget extends SessionJumpState {
  clearCollapsed: boolean;
}

export function planSessionJump(terminal: SessionTerminalLike, state: SessionJumpState): SessionJumpTarget {
  const scopeAll = state.scopeAll || !terminal.workspaceMatch;
  let selectedWorkspace = state.selectedWorkspace;
  if (selectedWorkspace !== "all" && selectedWorkspace !== terminal.workspace) {
    selectedWorkspace = terminal.workspace ?? "all";
  }
  const finished = terminal.state !== "live" || terminal.group === "finished";
  return {
    selectedWorkspace,
    scopeAll,
    finishedExpanded: state.finishedExpanded || finished,
    clearCollapsed: true,
  };
}
