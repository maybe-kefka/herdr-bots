import { baseName } from "../../shared/lib/path.js";
import { GROUP_LABELS, type TerminalView } from "./types.js";

export function terminalStateLabel(terminal: TerminalView): string {
  if (terminal.state === "live") return GROUP_LABELS[terminal.group] ?? terminal.group;
  return terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state;
}

export function terminalCardMeta(terminal: TerminalView): string[] {
  const teamRun = terminal.labels.team ? `${terminal.labels.team}${terminal.labels.run ? `/${terminal.labels.run}` : ""}` : null;
  const parts = [terminal.agent ?? "-", baseName(terminal.workspace ?? terminal.cwd)];
  if (teamRun) parts.push(teamRun);
  if (terminal.labels.owner) parts.push(`owner:${terminal.labels.owner}`);
  if (!terminal.workspaceMatch) parts.push("外部终端");
  if (terminal.state !== "live") parts.push(terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state);
  return parts;
}

export function terminalTreeMeta(terminal: TerminalView): string {
  const where = terminal.where ?? baseName(terminal.workspace ?? terminal.cwd);
  return [
    terminal.agent,
    where,
    terminal.turn !== null ? `turn ${terminal.turn}` : null,
    terminalStateLabel(terminal),
  ].filter(Boolean).join(" · ");
}

export function filterVisibleTerminals(
  terminals: TerminalView[],
  selectedWorkspace: string,
  scopeAll: boolean,
): TerminalView[] {
  return terminals.filter(terminal => {
    if (!scopeAll && !terminal.workspaceMatch) return false;
    if (selectedWorkspace !== "all") {
      if (terminal.workspace) return terminal.workspace === selectedWorkspace;
      return scopeAll;
    }
    return true;
  });
}
