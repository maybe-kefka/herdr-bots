import assert from "node:assert/strict";
import test from "node:test";
import { resolveTerminalModeView } from "@herdr-bots/board-ui/features/terminal-interactive/terminal-mode";

test("terminal mode view keeps interactive for live requests and observe for explicit read-only", () => {
  assert.deepEqual(resolveTerminalModeView({
    phase: "live", terminalLive: true, modePref: "interactive", interactiveActive: true, fallbackReason: null,
  }), { effectiveMode: "interactive", interactiveDisabled: false });
  assert.deepEqual(resolveTerminalModeView({
    phase: "live", terminalLive: true, modePref: "observe", interactiveActive: false, fallbackReason: null,
  }), { effectiveMode: "observe", interactiveDisabled: false });
  assert.deepEqual(resolveTerminalModeView({
    phase: "connecting", terminalLive: true, modePref: "interactive", interactiveActive: false, fallbackReason: null,
  }), { effectiveMode: "interactive", interactiveDisabled: false });
});

test("terminal mode view disables interactive only while the current request fell back or is snapshot/non-live", () => {
  assert.deepEqual(resolveTerminalModeView({
    phase: "live", terminalLive: true, modePref: "interactive", interactiveActive: false, fallbackReason: "hc connect failed",
  }), { effectiveMode: "observe", interactiveDisabled: true });
  // Starting a new connection, switching modes, refreshing or snapshot clears fallbackReason and re-enables switching.
  assert.deepEqual(resolveTerminalModeView({
    phase: "live", terminalLive: true, modePref: "interactive", interactiveActive: false, fallbackReason: null,
  }), { effectiveMode: "observe", interactiveDisabled: false });
  // Snapshot phase must never show interactive even if terminal props still report live.
  assert.deepEqual(resolveTerminalModeView({
    phase: "snapshot", terminalLive: true, modePref: "interactive", interactiveActive: false, fallbackReason: null,
  }), { effectiveMode: "observe", interactiveDisabled: true });
  assert.deepEqual(resolveTerminalModeView({
    phase: "snapshot", terminalLive: true, modePref: "interactive", interactiveActive: true, fallbackReason: null,
  }), { effectiveMode: "observe", interactiveDisabled: true });
  assert.deepEqual(resolveTerminalModeView({
    phase: "live", terminalLive: false, modePref: "interactive", interactiveActive: false, fallbackReason: null,
  }), { effectiveMode: "observe", interactiveDisabled: true });
});
