export type TerminalModePreference = "interactive" | "observe";
export type TerminalModePhase = "connecting" | "live" | "reconnecting" | "snapshot";

export interface TerminalModeViewInput {
  phase: TerminalModePhase;
  terminalLive: boolean;
  modePref: TerminalModePreference;
  interactiveActive: boolean;
  fallbackReason: string | null;
}

export interface TerminalModeView {
  effectiveMode: TerminalModePreference;
  interactiveDisabled: boolean;
}

export function resolveTerminalModeView(input: TerminalModeViewInput): TerminalModeView {
  const snapshotPhase = input.phase === "snapshot";
  const interactiveRequested = input.terminalLive &&
    input.modePref === "interactive" &&
    !input.fallbackReason &&
    !snapshotPhase;
  const effectiveMode: TerminalModePreference = snapshotPhase
    ? "observe"
    : input.interactiveActive || (interactiveRequested && input.phase !== "live")
      ? "interactive"
      : "observe";
  const interactiveDisabled = !input.terminalLive ||
    snapshotPhase ||
    (input.fallbackReason !== null && !input.interactiveActive);
  return { effectiveMode, interactiveDisabled };
}
