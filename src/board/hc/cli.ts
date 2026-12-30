import { hcTerminalsByAnyLabel, type HcExecOptions } from "@herdr-bots/hc/cli";

export {
  hcAvailable, hcGetTerminal, hcGetTerminalAsync, hcLocalTerminals, hcProbeTerminal,
  hcRun, hcRunAsync, parseHcJson, type HcExecOptions, type HcProbeOptions,
} from "@herdr-bots/hc/cli";

// Keep CLI result parsing in the shared CLI chunk across entry points.
export { inferHcErrorKind, parseHcCliResult, type HcOutput } from "./hc-cli-result.js";

export interface BoardDiscoveryOptions extends HcExecOptions {
  host?: string;
  port?: number;
  publicUrl?: string | null;
}

export function hcBoardTerminals(options: HcExecOptions = {}) {
  return hcTerminalsByAnyLabel(["kind=board", "board_mode=foreground"], options);
}
